from __future__ import annotations

import os
import re
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from rapidfuzz import fuzz

from app.providers.gemini import GeminiError, gemini_client
from app.schemas import (
    DocumentFieldCheck,
    DocumentVerificationResult,
    NameMismatchResult,
    ProviderMeta,
)

# Lazily cached EasyOCR reader (only loaded if easyocr is actually installed)
_easyocr_reader = None
_easyocr_checked = False


def mask_pii(text: str) -> Tuple[str, int]:
    """
    Mask Aadhaar-like 12-digit numbers, PAN-like IDs, and long bank account numbers
    BEFORE returning to UI, logs, or external AI services.
    """
    masked = text or ""
    count = 0

    def _mask_aadhaar(m: re.Match) -> str:
        nonlocal count
        digits = re.sub(r"\D", "", m.group(0))
        if len(digits) == 12:
            count += 1
            return f"XXXX-XXXX-{digits[-4:]}"
        return m.group(0)

    # Aadhaar spaced/hyphenated or continuous 12 digits
    masked = re.sub(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b", _mask_aadhaar, masked)

    def _mask_pan(m: re.Match) -> str:
        nonlocal count
        count += 1
        val = m.group(0)
        return f"XXXXX{val[5:9]}X"

    masked = re.sub(r"\b[A-Z]{5}\d{4}[A-Z]\b", _mask_pan, masked)

    def _mask_acct(m: re.Match) -> str:
        nonlocal count
        val = m.group(0)
        count += 1
        return f"{'X' * (len(val) - 4)}{val[-4:]}"

    # Bank account style 13-18 consecutive digits (avoid already masked)
    masked = re.sub(r"\b\d{13,18}\b", _mask_acct, masked)
    # 10-digit mobile numbers -> partial mask
    def _mask_phone(m: re.Match) -> str:
        nonlocal count
        val = m.group(0)
        count += 1
        return f"XXXXXX{val[-4:]}"

    masked = re.sub(r"\b[6-9]\d{9}\b", _mask_phone, masked)
    return masked, count


def _get_easyocr_reader():
    global _easyocr_reader, _easyocr_checked
    if _easyocr_checked:
        return _easyocr_reader
    _easyocr_checked = True
    try:
        import easyocr  # type: ignore

        _easyocr_reader = easyocr.Reader(["en", "hi"], gpu=False, verbose=False)
    except Exception:
        _easyocr_reader = None
    return _easyocr_reader


def _run_local_easyocr(image_path: str) -> Tuple[Optional[str], float]:
    reader = _get_easyocr_reader()
    if reader is None:
        return None, 0.0
    try:
        results = reader.readtext(image_path, detail=1)
        if not results:
            return "", 0.0
        lines = [item[1] for item in results]
        confs = [float(item[2]) for item in results]
        return "\n".join(lines), round(sum(confs) / len(confs), 3)
    except Exception:
        return None, 0.0


def _detect_document_type(text: str, filename: str) -> str:
    low = f"{filename} {text}".lower()
    if any(k in low for k in ("aadhaar", "aadhar", "uidai", "unique identification", "आधार")):
        return "aadhaar"
    if any(k in low for k in ("income certificate", "annual income", "tehsildar", "aay praman", "आय प्रमाण")):
        return "income_certificate"
    if any(k in low for k in ("marksheet", "marks statement", "percentage", "board", "roll no", "अंकपत्र")):
        return "marksheet"
    if any(k in low for k in ("passbook", "ifsc", "account no", "branch", "bank")):
        return "bank_passbook"
    return "unknown"


def _extract_fields_regex(text_masked: str, doc_type: str) -> Dict[str, Optional[str]]:
    fields: Dict[str, Optional[str]] = {}

    name_match = re.search(
        r"(?:name|applicant|student|holder|नाम)\s*[:\-]\s*([A-Za-z\u0900-\u097F .]{2,50})",
        text_masked,
        flags=re.IGNORECASE,
    )
    if name_match:
        fields["name"] = name_match.group(1).strip().split("\n")[0].strip()

    dob_match = re.search(r"\b(\d{2}[/\-]\d{2}[/\-]\d{4})\b", text_masked)
    if dob_match:
        fields["dob_or_date"] = dob_match.group(1)

    if doc_type == "aadhaar":
        id_match = re.search(r"(XXXX-XXXX-\d{4})", text_masked)
        fields["aadhaar_masked"] = id_match.group(1) if id_match else None
        gender_match = re.search(r"\b(male|female|other|महिला|पुरुष)\b", text_masked, flags=re.IGNORECASE)
        fields["gender"] = gender_match.group(1).title() if gender_match else None
        fields.setdefault("name", None)
        fields.setdefault("dob_or_date", None)
    elif doc_type == "income_certificate":
        inc_match = re.search(
            r"(?:income|rs\.?|₹|inr)\s*[:\-]?\s*₹?\s*([\d,]{4,9})",
            text_masked,
            flags=re.IGNORECASE,
        )
        fields["annual_income_inr"] = inc_match.group(1).replace(",", "") if inc_match else None
        cert_match = re.search(r"(?:cert(?:ificate)?\s*(?:no|id)?)\s*[:\-]\s*([A-Z0-9\-/]{4,25})", text_masked, flags=re.IGNORECASE)
        fields["certificate_number"] = cert_match.group(1) if cert_match else None
        fields.setdefault("name", None)
        fields.setdefault("dob_or_date", None)
    elif doc_type == "marksheet":
        pct_match = re.search(r"(\d{2}(?:\.\d{1,2})?\s*%)", text_masked)
        fields["percentage"] = pct_match.group(1) if pct_match else None
        roll_match = re.search(r"(?:roll\s*(?:no|number)?)\s*[:\-]\s*([A-Z0-9\-]{3,20})", text_masked, flags=re.IGNORECASE)
        fields["roll_number"] = roll_match.group(1) if roll_match else None
        fields.setdefault("name", None)
    elif doc_type == "bank_passbook":
        ifsc_match = re.search(r"\b([A-Z]{4}0[A-Z0-9]{6})\b", text_masked)
        fields["ifsc"] = ifsc_match.group(1) if ifsc_match else None
        acct_match = re.search(r"(X{6,}\d{4})", text_masked)
        fields["account_masked"] = acct_match.group(1) if acct_match else None
        fields.setdefault("name", None)
    else:
        fields.setdefault("name", None)

    return fields


def _check_name_consistency(doc_name: Optional[str], reference_name: Optional[str]) -> NameMismatchResult:
    if not reference_name or not reference_name.strip():
        return NameMismatchResult(
            compared_with="(not provided)",
            document_name=doc_name,
            similarity_score=0.0,
            status="not_applicable",
            note="Provide a reference applicant name to run cross-document fuzzy name matching.",
        )
    if not doc_name:
        return NameMismatchResult(
            compared_with=reference_name,
            document_name=None,
            similarity_score=0.0,
            status="mismatch",
            note="Name could not be extracted from this document for comparison.",
        )
    score = round(float(fuzz.token_sort_ratio(doc_name.lower(), reference_name.lower())) / 100.0, 2)
    if score >= 0.85:
        status = "match"
        note = f"Name strongly matches reference ({int(score * 100)}% similarity)."
    elif score >= 0.65:
        status = "possible_mismatch"
        note = (
            f"Partial name difference detected ({int(score * 100)}% similarity): "
            f"'{doc_name}' vs '{reference_name}'. Citizen review recommended."
        )
    else:
        status = "mismatch"
        note = (
            f"Name mismatch detected ({int(score * 100)}% similarity): "
            f"'{doc_name}' vs '{reference_name}'. Please verify spelling/initials."
        )
    return NameMismatchResult(
        compared_with=reference_name,
        document_name=doc_name,
        similarity_score=score,
        status=status,
        note=note,
    )


def verify_document_bytes(
    file_bytes: bytes,
    filename: str,
    mime_type: str = "image/png",
    reference_name: Optional[str] = None,
    scheme_required_docs: Optional[List[str]] = None,
    allow_external_ocr: bool = False,
) -> DocumentVerificationResult:
    """
    Module 5: Privacy-first Hybrid Document Verification.
      1. Temporary file handling with guaranteed cleanup (no raw document retention).
      2. Local EasyOCR attempted first when installed.
      3. PII masked BEFORE any text is ever passed to Gemini for field parsing.
      4. External Vision OCR (Gemini Vision) ONLY runs when allow_external_ocr=True
         (explicit citizen consent) and disclosure is returned.
    """
    t0 = time.perf_counter()
    raw_text = ""
    ocr_confidence = 0.0
    provider_used = "none"
    is_fallback = False
    fallback_reason = None
    external_used = False
    demo_label = None

    suffix = Path(filename or "doc.png").suffix.lower() or ".png"
    temp_path: Optional[str] = None

    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tf:
            tf.write(file_bytes)
            temp_path = tf.name

        # Step 1: Plain-text demo/test upload support (.txt) without external calls
        if suffix == ".txt":
            raw_text = file_bytes.decode("utf-8", errors="ignore")
            ocr_confidence = 0.99
            provider_used = "direct-text-input"
        else:
            # Step 2: Local EasyOCR first (keeps document image completely local!)
            local_text, local_conf = _run_local_easyocr(temp_path)
            if local_text is not None and local_text.strip():
                raw_text = local_text
                ocr_confidence = local_conf
                provider_used = "easyocr-local"
            elif allow_external_ocr and gemini_client.is_configured:
                # Step 3: Opt-in Gemini Vision OCR ONLY with explicit user consent
                external_used = True
                prompt = (
                    "Read this synthetic/sample Indian government document and extract raw text ONLY. "
                    "Mask any 12-digit Aadhaar-like number as XXXX-XXXX-<last4>, PAN as XXXXX<4digits>X, "
                    "and phone numbers as XXXXXX<last4>. Return JSON: {\"text\": \"...\", \"doc_type\": \"aadhaar|income_certificate|marksheet|bank_passbook|unknown\"}."
                )
                try:
                    data = gemini_client.extract_document_fields_vision(file_bytes, mime_type, prompt)
                    raw_text = str(data.get("text") or "")
                    ocr_confidence = 0.85
                    provider_used = "gemini-vision-ocr-consented"
                except GeminiError as exc:
                    fallback_reason = str(exc)
                    provider_used = "ocr-unavailable"
                    is_fallback = True
                    demo_label = "OCR UNAVAILABLE — NO RAW TEXT EXTRACTED"
            else:
                provider_used = "ocr-unavailable"
                is_fallback = True
                if not allow_external_ocr:
                    fallback_reason = (
                        "Local EasyOCR is not installed, and external Gemini Vision OCR was not opted in. "
                        "Install easyocr for fully offline OCR OR enable external OCR consent checkbox."
                    )
                else:
                    fallback_reason = "Local EasyOCR not installed and GEMINI_API_KEY not configured."
                demo_label = "OCR ENGINE NOT AVAILABLE"

        # Step 4: ALWAYS mask PII locally before logging, parsing with LLM, or displaying!
        masked_text, pii_count = mask_pii(raw_text)
        # Also count identifiers already masked by Vision OCR prompt so UI count is accurate
        already_masked_count = len(re.findall(r"XXXX-XXXX-\d{4}|XXXXX\d{4}X|X{6,}\d{4}", masked_text))
        pii_count = max(pii_count, already_masked_count)
        doc_type = _detect_document_type(masked_text, filename)
        extracted_fields = _extract_fields_regex(masked_text, doc_type)

        # Optional structured field parsing on ALREADY-MASKED text via Gemini
        if masked_text.strip() and gemini_client.is_configured and allow_external_ocr:
            try:
                external_used = True
                parse_prompt = (
                    "Extract structured fields from this ALREADY PII-MASKED document text. "
                    "Return JSON with keys: name, dob_or_date, aadhaar_masked, annual_income_inr, "
                    "certificate_number, percentage, roll_number, gender, ifsc, account_masked (use null if absent)."
                )
                llm_fields = gemini_client.generate_json(parse_prompt, masked_text)
                for k, v in llm_fields.items():
                    if v is not None and not extracted_fields.get(k):
                        # Defense-in-depth: re-mask any value returned
                        val_masked, extra_cnt = mask_pii(str(v))
                        pii_count += extra_cnt
                        extracted_fields[k] = val_masked
            except GeminiError:
                pass

        # Build field checks & missing fields list
        field_checks: List[DocumentFieldCheck] = []
        missing_fields: List[str] = []
        for fname, fval in extracted_fields.items():
            if fval:
                is_masked_field = "masked" in fname or "XXXX" in str(fval)
                field_checks.append(
                    DocumentFieldCheck(
                        field_name=fname,
                        extracted_value=str(fval),
                        status="masked" if is_masked_field else "present",
                        confidence=ocr_confidence or 0.75,
                    )
                )
            else:
                missing_fields.append(fname)
                field_checks.append(
                    DocumentFieldCheck(
                        field_name=fname,
                        extracted_value=None,
                        status="missing",
                        confidence=0.0,
                    )
                )

        name_check = _check_name_consistency(extracted_fields.get("name"), reference_name)

        # Scheme checklist match
        scheme_validation = None
        if scheme_required_docs:
            doc_kw_map = {
                "aadhaar": "aadhaar",
                "income_certificate": "income",
                "marksheet": "marksheet",
                "bank_passbook": "bank",
            }
            kw = doc_kw_map.get(doc_type, "")
            matched_req = (
                [d for d in scheme_required_docs if kw and kw in d.lower()]
                if kw
                else []
            )
            scheme_validation = {
                "matches_required_document": bool(matched_req),
                "matched_requirements": matched_req,
                "total_scheme_documents": len(scheme_required_docs),
            }

        if not masked_text.strip():
            consistency = "incomplete"
        elif missing_fields or name_check.status in ("possible_mismatch", "mismatch"):
            consistency = "needs_review"
        else:
            consistency = "consistent"

        disclosure = (
            "External AI service (Gemini) processed this request under your explicit opt-in consent. "
            "No raw uploaded file is retained on disk."
            if external_used
            else "Processed locally with zero external AI upload. Temporary file deleted immediately after inspection."
        )

        return DocumentVerificationResult(
            filename=filename,
            document_type=doc_type,
            masked_ocr_excerpt=masked_text[:400],
            extracted_fields_masked=extracted_fields,
            field_checks=field_checks,
            missing_fields=missing_fields,
            name_check=name_check,
            scheme_doc_validation=scheme_validation,
            consistency_status=consistency,
            pii_masked_count=pii_count,
            external_processing_used=external_used,
            external_processing_disclosure=disclosure,
            meta=ProviderMeta(
                provider=provider_used,
                is_fallback=is_fallback,
                fallback_reason=fallback_reason,
                demo_label=demo_label,
                latency_ms=round((time.perf_counter() - t0) * 1000, 1),
            ),
        )
    finally:
        # Guaranteed temporary file deletion for privacy
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass
