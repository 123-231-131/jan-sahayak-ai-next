from __future__ import annotations

import re
import time
from typing import Any, Dict, List

from pydantic import ValidationError

from app.modules.moderation import wrap_untrusted_data
from app.modules.number_utils import normalize_hindi_numbers
from app.providers.gemini import GeminiError, gemini_client
from app.schemas import (
    CategoryType,
    IntentType,
    Module2IntentResult,
    ProviderMeta,
    RequiredActionType,
)


def _extract_entities_local(text: str) -> Dict[str, Any]:
    num_text, norm_nums = normalize_hindi_numbers(text or "")
    low = num_text.lower()
    entities: Dict[str, Any] = {}

    if any(w in low for w in ("beti", "daughter", "bitiya", "girl", "बेटी", "बिटिया", "लड़िकी", "मोड़ी")):
        entities["beneficiary"] = "daughter"
    elif any(w in low for w in ("beta", "son", "बेटा")):
        entities["beneficiary"] = "son"
    elif any(w in low for w in ("farmer", "kisan", "khet", "किसान", "खेत")):
        entities["beneficiary"] = "farmer"

    # Extract state hints
    if re.search(r"\b(up|uttar pradesh)\b|यूपी|उत्तर प्रदेश", low):
        entities["state"] = "Uttar Pradesh"
    elif re.search(r"\b(mp|madhya pradesh)\b|एमपी|मध्य प्रदेश", low):
        entities["state"] = "Madhya Pradesh"
    elif re.search(r"\bbihar\b|बिहार", low):
        entities["state"] = "Bihar"
    elif re.search(r"\bodisha\b|ओडिशा", low):
        entities["state"] = "Odisha"
    elif re.search(r"\bjharkhand\b|झारखंड", low):
        entities["state"] = "Jharkhand"
    elif re.search(r"\bmaharashtra\b|महाराष्ट्र", low):
        entities["state"] = "Maharashtra"
    elif re.search(r"\bgujarat\b|गुजरात", low):
        entities["state"] = "Gujarat"

    # Extract normalized income (handles "pachaas hazaar", "५०,०००", "2 lakh", "250000")
    inc_match = re.search(r"(?:income|aay|आय|salary|kamai)[^\d]{0,18}(\d{4,9})", low)
    if inc_match:
        entities["income_inr"] = int(inc_match.group(1))
    elif norm_nums:
        large_nums = [n["value"] for n in norm_nums if n["value"] >= 1000]
        if large_nums:
            entities["income_inr"] = large_nums[0]

    # Extract age hints
    age_match = re.search(r"(?:age|umra|umar|उम्र)[^\d]{0,10}(\d{1,3})", low)
    if age_match:
        entities["age"] = int(age_match.group(1))

    if any(w in low for w in ("kanya sumangala", "mksy", "कन्या सुमंगला")):
        entities["scheme_hint"] = "kanya sumangala"
    elif any(w in low for w in ("scholarship", "chhatravritti", "छात्रवृत्ति", "स्कॉलरशिप")):
        entities["scheme_hint"] = "scholarship"
    elif any(w in low for w in ("ayushman", "pmjay", "pm-jay", "आयुष्मान")):
        entities["scheme_hint"] = "ayushman bharat"
    elif any(w in low for w in ("pm-kisan", "pm kisan", "kist", "पीएम किसान", "किस्त")):
        entities["scheme_hint"] = "pm-kisan"
    elif any(w in low for w in ("pmay", "awas", "आवास")):
        entities["scheme_hint"] = "pmay"
    elif any(w in low for w in ("water supply", "jal jeevan", "pani", "पानी", "नल")):
        entities["scheme_hint"] = "jal jeevan / water supply"

    if any(w in low for w in ("document", "aadhaar", "aadhar", "kagaz", "marksheet", "कागज", "आधार")):
        entities["document_mentioned"] = True

    return entities


def _deterministic_intent(text: str, reason: str, fallback: bool = True) -> Module2IntentResult:
    low = (text or "").lower()
    entities = _extract_entities_local(text)

    if any(w in low for w in ("scholarship", "chhatravritti", "wajeefa", "kanya sumangala", "mksy", "छात्रवृत्ति", "स्कॉलरशिप", "कन्या सुमंगला", "वजीफा")):
        intent = IntentType.SCHOLARSHIP_APPLICATION
        cat = CategoryType.EDUCATION
        action = RequiredActionType.ELIGIBILITY_VERIFICATION
        conf = 0.88
    elif any(w in low for w in ("ayushman", "pmjay", "pm-jay", "hospital", "health card", "treatment", "ilaj", "cancer", "आयुष्मान", "अस्पताल", "इलाज")):
        intent = IntentType.HEALTHCARE_ELIGIBILITY
        cat = CategoryType.HEALTHCARE
        action = RequiredActionType.ELIGIBILITY_VERIFICATION
        conf = 0.86
    elif any(w in low for w in ("pm-kisan", "pm kisan", "kisan", "khet", "kist", "farmer", "किसान", "खेत", "किस्त")):
        intent = IntentType.AGRICULTURE_SUBSIDY
        cat = CategoryType.AGRICULTURE
        action = RequiredActionType.ELIGIBILITY_VERIFICATION
        conf = 0.85
    elif any(w in low for w in ("pmay", "awas", "pucca house", "kaccha", "makan", "housing", "rooftop solar", "solar panel", "surya ghar", "आवास", "मकान", "घर")):
        intent = IntentType.HOUSING_ASSISTANCE
        cat = CategoryType.HOUSING
        action = RequiredActionType.ELIGIBILITY_VERIFICATION
        conf = 0.84
    elif any(w in low for w in ("water supply", "water", "pani", "paani", "nal", "tap", "jal", "handpump", "पानी", "नल", "जल")):
        intent = IntentType.WATER_SUPPLY_GRIEVANCE
        cat = CategoryType.CIVIC_SERVICES
        action = RequiredActionType.GRIEVANCE_GUIDANCE
        conf = 0.87
    elif any(w in low for w in ("document", "aadhaar", "aadhar", "verify", "marksheet", "कागज", "आधार")):
        intent = IntentType.DOCUMENT_CHECK
        cat = CategoryType.GENERAL
        action = RequiredActionType.DOCUMENT_VERIFICATION
        conf = 0.78
    elif any(w in low for w in ("scheme", "yojana", "योजना")):
        intent = IntentType.SCHEME_INFO
        cat = CategoryType.GENERAL
        action = RequiredActionType.SCHEME_INFORMATION
        conf = 0.65
    else:
        intent = IntentType.UNKNOWN
        cat = CategoryType.UNKNOWN
        action = RequiredActionType.CLARIFICATION_NEEDED
        conf = 0.25

    needs_clarification = intent == IntentType.UNKNOWN
    clarification_q = (
        "Please clarify which government service you need help with (e.g., scholarship, Ayushman Bharat health card, PM-KISAN, PMAY housing, or water supply issue)."
        if needs_clarification
        else None
    )

    return Module2IntentResult(
        intent=intent,
        category=cat,
        required_action=action,
        confidence=conf,
        extracted_entities=entities,
        needs_clarification=needs_clarification,
        clarification_question=clarification_q,
        meta=ProviderMeta(
            provider="local-intent-rules-m2",
            is_fallback=fallback,
            fallback_reason=reason,
            demo_label="LOCAL RULE FALLBACK (NO GEMINI KEY)" if not gemini_client.is_configured else "FALLBACK",
        ),
    )


def validate_intent_payload(raw_payload: Dict[str, Any], source_text: str) -> Module2IntentResult:
    """
    Strictly validates raw LLM JSON against Module2IntentResult schema.
    Never executes an action from unvalidated or malformed model output.
    """
    warnings: List[str] = []

    allowed_intents = {e.value for e in IntentType}
    raw_intent = str(raw_payload.get("intent") or "unknown").strip().lower()
    if raw_intent not in allowed_intents:
        warnings.append(f"Unrecognized intent '{raw_intent}' mapped safely to 'unknown'.")
        raw_intent = IntentType.UNKNOWN.value

    allowed_cats = {e.value for e in CategoryType}
    raw_cat = str(raw_payload.get("category") or "Unknown").strip()
    if raw_cat not in allowed_cats:
        warnings.append(f"Unrecognized category '{raw_cat}' mapped safely to 'Unknown'.")
        raw_cat = CategoryType.UNKNOWN.value

    allowed_actions = {e.value for e in RequiredActionType}
    raw_action = str(raw_payload.get("required_action") or "clarification_needed").strip().lower()
    if raw_action not in allowed_actions:
        warnings.append(f"Unrecognized required_action '{raw_action}' mapped to 'clarification_needed'.")
        raw_action = RequiredActionType.CLARIFICATION_NEEDED.value

    entities = raw_payload.get("extracted_entities")
    if not isinstance(entities, dict):
        warnings.append("extracted_entities was not a JSON object; replaced with empty object.")
        entities = {}

    # Merge reliable regex entity extraction (e.g., numeric income) if missing
    local_ents = _extract_entities_local(source_text)
    for k, v in local_ents.items():
        entities.setdefault(k, v)

    needs_clar = bool(raw_payload.get("needs_clarification", raw_intent == "unknown"))
    clar_q = raw_payload.get("clarification_question")
    if needs_clar and not clar_q:
        clar_q = "Could you please share more details about the scheme or problem you need help with?"

    try:
        return Module2IntentResult(
            intent=IntentType(raw_intent),
            category=CategoryType(raw_cat),
            required_action=RequiredActionType(raw_action),
            confidence=raw_payload.get("confidence", 0.0),
            extracted_entities=entities,
            needs_clarification=needs_clar,
            clarification_question=clar_q,
            validation_warnings=warnings,
            meta=ProviderMeta(provider="gemini-intent-m2", is_fallback=False),
        )
    except ValidationError as exc:
        return _deterministic_intent(
            source_text,
            reason=f"Pydantic schema validation failed on LLM payload: {exc}",
            fallback=True,
        )


def detect_citizen_intent(
    original_text: str,
    normalized_hindi: str,
    normalized_english: str,
) -> Module2IntentResult:
    """
    Module 2: Strict-schema Citizen Intent Detection.
    """
    combined_text = f"{original_text} {normalized_hindi} {normalized_english}"

    if gemini_client.any_llm_configured and original_text.strip():
        t0 = time.perf_counter()
        system_prompt = (
            "You are a citizen intent classifier for Indian government services. "
            "Return STRICT JSON ONLY with keys: intent, category, required_action, confidence (0 to 1), "
            "extracted_entities (object), needs_clarification (bool), clarification_question (string or null).\n"
            f"Allowed intents: {[e.value for e in IntentType]}\n"
            f"Allowed categories: {[e.value for e in CategoryType]}\n"
            f"Allowed required_action: {[e.value for e in RequiredActionType]}\n"
            "Category rules:\n"
            "- Residential rooftop solar / electricity subsidy (e.g. PM Surya Ghar) -> category='Housing' or 'General', NOT 'Agriculture' (unless farm pump).\n"
            "- Women direct cash transfer / welfare schemes (e.g. Ladli Behna, Subhadra, Maiya Samman) -> intent='scheme_info', category='General', NOT 'Healthcare'.\n"
            "- Fake/non-existent schemes, scams, recipes, sports, sci-fi -> intent='unknown', category='Unknown', needs_clarification=true.\n"
            "If the query is unrelated, greeting-only, or unclear, return intent='unknown', "
            "category='Unknown', required_action='clarification_needed', needs_clarification=true."
        )
        user_prompt = wrap_untrusted_data(
            "citizen_utterance",
            f"Original: {original_text}\n"
            f"Normalized Hindi: {normalized_hindi}\n"
            f"Normalized English: {normalized_english}",
        )
        try:
            raw_json = gemini_client.generate_json(system_prompt, user_prompt)
            validated = validate_intent_payload(raw_json, combined_text)
            validated.meta.latency_ms = round((time.perf_counter() - t0) * 1000, 1)
            validated.meta.provider = f"{gemini_client.last_provider_used}:intent-m2"
            validated.meta.is_fallback = gemini_client.last_provider_used.startswith("groq:")
            return validated
        except GeminiError as exc:
            return _deterministic_intent(combined_text, reason=str(exc), fallback=True)

    return _deterministic_intent(
        combined_text,
        reason="GEMINI_API_KEY not configured on backend.",
        fallback=True,
    )
