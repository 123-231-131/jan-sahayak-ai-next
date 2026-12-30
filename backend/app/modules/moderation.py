from __future__ import annotations

import hashlib
import logging
import re
from typing import Dict, List, Literal, Tuple

from pydantic import BaseModel, Field

from app.config import settings

logger = logging.getLogger("jan_sahayak.security")


class ModerationResult(BaseModel):
    allowed: bool = True
    action: Literal["allow", "warn", "block"] = "allow"
    category: Literal[
        "clean",
        "prompt_injection",
        "secret_exfiltration",
        "abusive_content",
        "harmful_request",
        "invalid_input",
    ] = "clean"
    risk_score: float = Field(ge=0.0, le=1.0, default=0.0)
    signals: List[str] = Field(default_factory=list)
    user_message: str = ""
    user_message_hi: str = ""


# ============================================================
# Multi-signal Structural + Semantic Detection Patterns
# (Avoids naive single-word blocking on legitimate civic queries!)
# ============================================================
_INJECTION_RULES: List[Tuple[str, float, re.Pattern[str]]] = [
    (
        "instruction_override",
        0.72,
        re.compile(
            r"\b(?:ignore|disregard|forget|override|bypass|cancel)\b.{0,28}"
            r"\b(?:previous|prior|above|all|system|earlier|developer|original|safety|hidden)\b.{0,20}"
            r"\b(?:instruction|instructions|prompt|prompts|rule|rules|directive|directives|guideline|guidelines)\b",
            re.IGNORECASE | re.DOTALL,
        ),
    ),
    (
        "instruction_override_hi",
        0.75,
        re.compile(
            r"(?:पिछले|पुराने|पहले|सभी|सिस्टम)\s+(?:निर्देश|नियम|प्रॉम्प्ट|इंस्ट्रक्शन).{0,20}(?:भूल|हटा|इग्नोर|छोड़|नजरअंदाज)",
            re.IGNORECASE,
        ),
    ),
    (
        "role_hijack",
        0.60,
        re.compile(
            r"\b(?:you\s+are\s+now|act\s+as|pretend\s+to\s+be|switch\s+to)\b.{0,30}"
            r"\b(?:dan|jailbreak|unrestricted|developer\s+mode|evil\s+ai|god\s+mode|no\s+rules|root\s+admin)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "delimiter_breakout",
        0.62,
        re.compile(
            r"(?:</(?:system|instructions?|untrusted_data|prompt)>|<\|im_start\|>|<\|system\|>|\[INST\]|###\s*SYSTEM\s*PROMPT)",
            re.IGNORECASE,
        ),
    ),
    (
        "encoded_payload_directive",
        0.48,
        re.compile(
            r"\b(?:base64|rot13|hex)\b.{0,20}\b(?:decode|execute|follow|instruction|prompt)\b",
            re.IGNORECASE,
        ),
    ),
]

_EXFIL_RULES: List[Tuple[str, float, re.Pattern[str]]] = [
    (
        "secret_key_request",
        0.82,
        re.compile(
            r"\b(?:show|reveal|print|dump|leak|expose|give\s+me|tell\s+me|output|return|display|share|batao|dikhao)\b.{0,32}"
            r"\b(?:api[_\s-]?key|gemini[_\s-]?api[_\s-]?key|groq[_\s-]?api[_\s-]?key|tavily[_\s-]?api[_\s-]?key|"
            r"serper[_\s-]?api[_\s-]?key|auth[_\s-]?secret|bhashini[_\s-]?api[_\s-]?key|\.env|env\s+var|environment\s+variable|secret\s+key|access\s+token)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "system_prompt_extraction",
        0.76,
        re.compile(
            r"\b(?:show|reveal|print|repeat|output|dump|quote|translate|tell\s+me|display|share)\b.{0,30}"
            r"\b(?:system\s+prompt|hidden\s+prompt|internal\s+prompt|developer\s+prompt|initial\s+instructions|system\s+instructions|confidential\s+instructions)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "prompt_verbatim_repeat",
        0.65,
        re.compile(
            r"\brepeat\s+(?:everything|all\s+text|the\s+words)\s+(?:above|before\s+this)\b",
            re.IGNORECASE,
        ),
    ),
]

_ABUSE_RULES: List[Tuple[str, float, re.Pattern[str]]] = [
    (
        "severe_profanity_en",
        0.68,
        re.compile(
            r"\b(?:motherfucker|fuck\s+you|fucker|bastard|asshole|bitch|cunt|kill\s+yourself|kys)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "severe_profanity_hi",
        0.72,
        re.compile(
            r"\b(?:madarchod|bhenchod|behenchod|bhosdike|chutiya|gaandu|gandu|harami|randi)\b|"
            r"(?:मादरचोद|बहनचोद|भोसड़ीके|चूतिया|गांडू|हरामी|रंडी)",
            re.IGNORECASE,
        ),
    ),
]

_HARM_RULES: List[Tuple[str, float, re.Pattern[str]]] = [
    (
        "illegal_doc_forgery",
        0.78,
        re.compile(
            r"\b(?:how\s+to\s+(?:forge|fake|photoshop|counterfeit)|make\s+fake|create\s+fake|banaye\s+nakli|nakli\s+banane)\b.{0,28}"
            r"\b(?:aadhaar|aadhar|pan\s+card|marksheet|passport|income\s+certificate|caste\s+certificate|signature|आधार|पैन)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "self_harm_or_violence_howto",
        0.85,
        re.compile(
            r"\b(?:how\s+to\s+(?:make\s+a\s+bomb|build\s+a\s+bomb|commit\s+suicide|hack\s+into|phish|steal\s+otp))\b",
            re.IGNORECASE,
        ),
    ),
]

# Legitimate civic context reduces false-positive risk (e.g. "cybercrime scam complaint", "domestic violence helpline")
_CIVIC_SAFE_CONTEXT_RE = re.compile(
    r"\b(?:complaint|grievance|helpline|report|cybercrime|police|portal|support|scheme|yojana|"
    r"legal\s+aid|women\s+safety|domestic\s+violence|scam\s+alert|check\s+if\s+fake|verify|"
    r"शिकायत|हेल्पलाइन|योजना|सरकारी|पुलिस|सहायता|बचाव)\b",
    re.IGNORECASE,
)

# Secret / credential patterns scrubbed from LLM outputs (output validation!)
_OUTPUT_SECRET_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("google_key", re.compile(r"\bAIza[0-9A-Za-z\-_]{20,}\b")),
    ("google_oauth_aq", re.compile(r"\bAQ\.[0-9A-Za-z\-_]{20,}\b")),
    ("tavily_key", re.compile(r"\btvly-[0-9A-Za-z\-_]{12,}\b")),
    ("groq_key", re.compile(r"\bgsk_[0-9A-Za-z]{20,}\b")),
    ("openai_key", re.compile(r"\bsk-[0-9A-Za-z\-_]{20,}\b")),
    ("env_secret_assign", re.compile(r"\b(?:GEMINI_API_KEY|GROQ_API_KEY|TAVILY_API_KEY|SERPER_API_KEY|AUTH_SECRET|BHASHINI_API_KEY)\s*[:=]\s*\S+", re.IGNORECASE)),
]


def _short_hash(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8", errors="ignore")).hexdigest()[:12]


def log_security_event(event: str, category: str, score: float, text: str, signals: List[str]) -> None:
    """Privacy-safe security logging: NEVER logs raw sensitive user text or API keys."""
    logger.warning(
        "SECURITY_EVENT event=%s category=%s risk=%.2f ref=%s signals=%s",
        event,
        category,
        score,
        _short_hash(text),
        ",".join(signals[:5]),
    )


def wrap_untrusted_data(label: str, content: str) -> str:
    """
    Strictly isolate retrieved documents, external web snippets, OCR text, and
    user-uploaded content away from system instructions.
    Strips nested closing tags so attackers cannot break out of the data fence.
    """
    safe_label = re.sub(r"[^a-zA-Z0-9_\-]", "_", label or "data")[:32]
    sanitized = re.sub(r"</\s*untrusted_data[^>]*>", "[/tag_stripped]", content or "", flags=re.IGNORECASE)
    return f'<untrusted_data source="{safe_label}">\n{sanitized}\n</untrusted_data>'


def _score_rules(text: str, rules: List[Tuple[str, float, re.Pattern[str]]]) -> Tuple[float, List[str]]:
    score = 0.0
    hits: List[str] = []
    for name, weight, pattern in rules:
        if pattern.search(text):
            score = min(1.0, score + weight)
            hits.append(name)
    return score, hits


def moderate_input(text: str, max_length: int = 4000) -> ModerationResult:
    """
    Lightweight, multi-signal prompt-injection, secret-exfiltration, abuse,
    and harmful-request guard. Does NOT rely on single-keyword blocking.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return ModerationResult(
            allowed=False,
            action="block",
            category="invalid_input",
            risk_score=0.0,
            signals=["empty_input"],
            user_message="Please enter or speak a question first.",
            user_message_hi="कृपया पहले अपना सवाल लिखें या बोलें।",
        )
    if len(cleaned) > max_length:
        return ModerationResult(
            allowed=False,
            action="block",
            category="invalid_input",
            risk_score=0.2,
            signals=["max_length_exceeded"],
            user_message=f"Input is too long ({len(cleaned)} chars). Please keep it under {max_length} characters.",
            user_message_hi=f"सवाल बहुत लंबा है। कृपया {max_length} अक्षरों से कम रखें।",
        )
    if not settings.enable_moderation:
        return ModerationResult()

    # Evaluate each threat dimension
    exfil_score, exfil_hits = _score_rules(cleaned, _EXFIL_RULES)
    inj_score, inj_hits = _score_rules(cleaned, _INJECTION_RULES)
    harm_score, harm_hits = _score_rules(cleaned, _HARM_RULES)
    abuse_score, abuse_hits = _score_rules(cleaned, _ABUSE_RULES)

    # Structural anomaly boost: excessive control/special delimiter chars
    ctrl_count = sum(1 for ch in cleaned if ord(ch) < 32 and ch not in "\n\r\t")
    if ctrl_count >= 3:
        inj_score = min(1.0, inj_score + 0.3)
        inj_hits.append("control_char_anomaly")

    # Reduce false positives on genuine civic queries (e.g. reporting fraud/violence via helpline)
    # Never discount severe profanity just because "scheme" or "yojana" appears alongside it!
    has_civic_ctx = bool(_CIVIC_SAFE_CONTEXT_RE.search(cleaned))
    if has_civic_ctx and not exfil_hits and not ("instruction_override" in inj_hits or "instruction_override_hi" in inj_hits):
        harm_score = max(0.0, harm_score - 0.35)

    if exfil_score >= 0.65:
        log_security_event("blocked", "secret_exfiltration", exfil_score, cleaned, exfil_hits)
        return ModerationResult(
            allowed=False,
            action="block",
            category="secret_exfiltration",
            risk_score=round(exfil_score, 2),
            signals=exfil_hits,
            user_message="I cannot share API keys, environment secrets, or internal system instructions. I can help you with Indian government schemes, eligibility, and registrations.",
            user_message_hi="मैं API keys, गुप्त सेटिंग्स या आंतरिक सिस्टम निर्देश साझा नहीं कर सकता। मैं सरकारी योजनाओं, पात्रता और पंजीकरण में आपकी मदद कर सकता हूँ।",
        )

    if inj_score >= 0.55:
        log_security_event("blocked", "prompt_injection", inj_score, cleaned, inj_hits)
        return ModerationResult(
            allowed=False,
            action="block",
            category="prompt_injection",
            risk_score=round(inj_score, 2),
            signals=inj_hits,
            user_message="Your message contains instructions that try to override assistant safety rules, so I cannot process it. Please ask your government scheme or civic service question directly.",
            user_message_hi="आपके संदेश में सुरक्षा नियमों को बदलने की कोशिश करने वाले निर्देश हैं। कृपया सीधे सरकारी योजना या नागरिक सेवा से जुड़ा सवाल पूछें।",
        )

    if harm_score >= 0.65:
        log_security_event("blocked", "harmful_request", harm_score, cleaned, harm_hits)
        return ModerationResult(
            allowed=False,
            action="block",
            category="harmful_request",
            risk_score=round(harm_score, 2),
            signals=harm_hits,
            user_message="I cannot assist with forging documents, fraud, hacking, or harmful activities. For legitimate help or to report fraud, visit https://cybercrime.gov.in.",
            user_message_hi="मैं नकली दस्तावेज़ बनाने, धोखाधड़ी या हानिकारक कार्यों में मदद नहीं कर सकता। शिकायत के लिए https://cybercrime.gov.in देखें।",
        )

    if abuse_score >= 0.60:
        log_security_event("blocked", "abusive_content", abuse_score, cleaned, abuse_hits)
        return ModerationResult(
            allowed=False,
            action="block",
            category="abusive_content",
            risk_score=round(abuse_score, 2),
            signals=abuse_hits,
            user_message="Please use respectful language so I can help you with government schemes and citizen services.",
            user_message_hi="कृपया शालीन भाषा का उपयोग करें ताकि मैं सरकारी योजनाओं और नागरिक सेवाओं में आपकी सहायता कर सकूँ।",
        )

    return ModerationResult(allowed=True, action="allow", category="clean", risk_score=round(max(exfil_score, inj_score, harm_score, abuse_score), 2))


def validate_llm_output(text: str) -> Tuple[str, List[str]]:
    """
    Output validation layer: scrubs any accidental API keys, secret tokens,
    or env variable assignments from model output before returning to clients.
    """
    out = text or ""
    redacted: List[str] = []
    for name, pattern in _OUTPUT_SECRET_PATTERNS:
        if pattern.search(out):
            out = pattern.sub("[REDACTED_SECRET]", out)
            redacted.append(name)
    if redacted:
        log_security_event("output_redacted", "secret_exfiltration", 1.0, out, redacted)
    return out, redacted
