from __future__ import annotations

import json
import re
import time
from typing import Dict, List

from app.config import DATA_DIR
from app.modules.docs_m5 import mask_pii
from app.modules.number_utils import normalize_hindi_numbers
from app.modules.voice_m1 import ENGLISH_STOPWORDS, ROMAN_HINDI_STOPWORDS
from app.providers.gemini import GeminiError, gemini_client
from app.schemas import CodeMixedToken, Module3Result, ProviderMeta

DIALECT_PHRASES_PATH = DATA_DIR / "dialects" / "dialect_phrases.json"


def _load_replacements() -> Dict[str, Dict[str, str]]:
    data = json.loads(DIALECT_PHRASES_PATH.read_text(encoding="utf-8"))
    out: Dict[str, Dict[str, str]] = {}
    for dialect, cfg in data.get("markers", {}).items():
        if cfg.get("replacements"):
            out[dialect] = cfg["replacements"]
    return out


def tag_code_mixed_tokens(text: str, replacements: Dict[str, Dict[str, str]]) -> tuple[List[CodeMixedToken], List[Dict[str, str]]]:
    regional_lookup: Dict[str, tuple[str, str]] = {}
    for dialect, mapping in replacements.items():
        for src, norm in mapping.items():
            regional_lookup[src.lower()] = (dialect, norm)

    tokens_out: List[CodeMixedToken] = []
    markers_found: List[Dict[str, str]] = []

    raw_tokens = re.findall(r"[\u0900-\u097FA-Za-z0-9']+|[.,!?]", text or "")
    for tok in raw_tokens:
        low = tok.lower()
        if tok.isdigit():
            tokens_out.append(CodeMixedToken(token=tok, tag="num"))
        elif low in regional_lookup:
            d_name, norm = regional_lookup[low]
            tokens_out.append(CodeMixedToken(token=tok, tag="regional", normalized=norm))
            markers_found.append({"token": tok, "dialect": d_name, "normalized": norm})
        elif re.search(r"[\u0900-\u097F]", tok):
            tokens_out.append(CodeMixedToken(token=tok, tag="hi"))
        elif re.match(r"^[A-Za-z']+$", tok):
            if low in ROMAN_HINDI_STOPWORDS:
                tokens_out.append(CodeMixedToken(token=tok, tag="hi"))
            elif low in ENGLISH_STOPWORDS or len(low) >= 3:
                tokens_out.append(CodeMixedToken(token=tok, tag="en"))
            else:
                tokens_out.append(CodeMixedToken(token=tok, tag="other"))
        else:
            tokens_out.append(CodeMixedToken(token=tok, tag="other"))

    return tokens_out, markers_found


def _local_normalize(text: str, replacements: Dict[str, Dict[str, str]], dialect_context: str) -> tuple[str, str]:
    normalized = text
    # Prioritize detected dialect markers first, then others
    order = [dialect_context] + [d for d in replacements if d != dialect_context]
    for d in order:
        mapping = replacements.get(d, {})
        for src, dst in mapping.items():
            if re.search(r"[\u0900-\u097F]", src):
                normalized = re.sub(rf"(?<!\S){re.escape(src)}(?!\S)", dst, normalized)
            else:
                normalized = re.sub(rf"\b{re.escape(src)}\b", dst, normalized, flags=re.IGNORECASE)

    # Very light English gloss when purely English or clearly mapped
    en_gloss = normalized
    quick_glossary = {
        "छात्रवृत्ति": "scholarship",
        "बेटी": "daughter",
        "बिटिया": "daughter",
        "मुझे": "I need",
        "चाहिए": "needed",
        "आवेदन": "application",
        "किस्त": "installment",
        "आयुष्मान": "Ayushman",
        "पानी": "water",
        "अस्पताल": "hospital",
        "इलाज": "treatment",
        "घर": "house",
        "मकान": "house",
        "beti": "daughter",
        "chhatravritti": "scholarship",
        "mujhe": "I need",
        "chahiye": "needed",
        "kist": "installment",
        "ghar": "house",
        "pani": "water",
        "nahi aa rahi": "is not coming",
        "kagaz": "documents",
    }
    for k, v in quick_glossary.items():
        if re.search(r"[\u0900-\u097F]", k):
            en_gloss = en_gloss.replace(k, v)
        else:
            en_gloss = re.sub(rf"\b{re.escape(k)}\b", v, en_gloss, flags=re.IGNORECASE)
    return normalized.strip(), en_gloss.strip()


def understand_code_mixed(
    text: str,
    detected_language: str,
    dialect_context: str,
) -> Module3Result:
    """
    Module 3: Code-Mixed NLP & Regional Dialect Understanding.
    Preserves original utterance & intended meaning without confusing regional
    vocabulary for a separate unrelated language.
    """
    original = (text or "").strip()
    # Mask Aadhaar/PAN/phone/bank numbers BEFORE sending text to Gemini
    original, _ = mask_pii(original)
    num_normalized_text, norm_numbers = normalize_hindi_numbers(original)
    replacements = _load_replacements()
    tokens, markers = tag_code_mixed_tokens(original, replacements)
    preferred_lang = "English" if detected_language == "English" else "Hindi"

    if gemini_client.is_configured and original:
        t0 = time.perf_counter()
        system_prompt = (
            "You are an Indic NLP normalization assistant for Indian citizen services. "
            "Normalize regional Hindi-belt dialects (Bhojpuri, Awadhi, Braj), Devanagari Hindi, "
            "Roman Hindi, and Hindi-English code-mixed sentences WITHOUT losing or altering the "
            "citizen's original intent. Do NOT do literal word-by-word translations that distort meaning. "
            "Return STRICT JSON with keys: normalized_hindi (string), normalized_english (string), "
            "preferred_response_language ('Hindi' or 'English'), meaning_preserved_note (string)."
        )
        user_prompt = (
            f"Original utterance: {original}\n"
            f"Detected language: {detected_language}\n"
            f"Dialect context: {dialect_context}"
        )
        try:
            data = gemini_client.generate_json(system_prompt, user_prompt)
            return Module3Result(
                original_utterance=original,
                normalized_hindi=str(data.get("normalized_hindi") or original),
                normalized_english=str(data.get("normalized_english") or original),
                preferred_response_language=str(data.get("preferred_response_language") or preferred_lang),
                detected_dialect_context=dialect_context,
                code_mixed_tokens=tokens,
                regional_markers_found=markers,
                normalized_numbers=norm_numbers,
                meaning_preserved_note=str(
                    data.get("meaning_preserved_note")
                    or "Normalized contextually while preserving citizen meaning."
                ),
                meta=ProviderMeta(
                    provider="gemini-nlp-m3",
                    is_fallback=False,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                ),
            )
        except GeminiError as exc:
            fallback_reason = str(exc)
    else:
        fallback_reason = "GEMINI_API_KEY not configured."

    norm_hi, norm_en = _local_normalize(num_normalized_text, replacements, dialect_context)
    return Module3Result(
        original_utterance=original,
        normalized_hindi=norm_hi,
        normalized_english=norm_en,
        preferred_response_language=preferred_lang,
        detected_dialect_context=dialect_context,
        code_mixed_tokens=tokens,
        regional_markers_found=markers,
        normalized_numbers=norm_numbers,
        meaning_preserved_note=(
            "Normalized via local regional lexicon rules (contextual fallback). "
            "Original utterance preserved verbatim."
        ),
        meta=ProviderMeta(
            provider="local-indic-lexicon-m3",
            is_fallback=True,
            fallback_reason=fallback_reason,
            demo_label="LOCAL RULE FALLBACK (NO GEMINI KEY)" if not gemini_client.is_configured else "FALLBACK",
        ),
    )
