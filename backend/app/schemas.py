from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


# ============================================================
# Common Metadata (Honest Provider / Fallback Labeling)
# ============================================================
class ProviderMeta(BaseModel):
    provider: str
    is_fallback: bool = False
    fallback_reason: Optional[str] = None
    demo_label: Optional[str] = None
    latency_ms: Optional[float] = None


# ============================================================
# Module 1: Regional Voice Intelligence
# ============================================================
class AudioDiagnostics(BaseModel):
    original_format: str
    converted_to_wav: bool = False
    file_size_bytes: int
    duration_sec: float = 0.0
    sample_rate: int = 16000
    channels: int = 1
    rms_energy: float = 0.0
    silence_ratio: float = 0.0
    estimated_snr_db: Optional[float] = None
    is_empty: bool = False
    is_too_short: bool = False
    is_noisy: bool = False
    warnings: List[str] = Field(default_factory=list)


class LanguageDetectionResult(BaseModel):
    detected_language: str  # Hindi | English | Hinglish | Unknown
    language_code: str = "hi"  # hi | en | hi-en | unknown
    is_code_mixed: bool = False
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)
    script_breakdown: Dict[str, float] = Field(default_factory=dict)
    meta: ProviderMeta


class ASRResult(BaseModel):
    transcript: str
    language_code: str = "hi"
    meta: ProviderMeta


class DialectPrediction(BaseModel):
    predicted_dialect: str  # Standard Hindi | Bhojpuri | Awadhi | Braj | Uncertain
    status: Literal["identified", "uncertain"]
    top_candidate: str
    confidence: float = Field(ge=0.0, le=1.0)
    top2_margin: float = Field(ge=0.0, le=1.0)
    probabilities: Dict[str, float] = Field(default_factory=dict)
    acoustic_probabilities: Dict[str, float] = Field(default_factory=dict)
    lexical_probabilities: Dict[str, float] = Field(default_factory=dict)
    gemini_probabilities: Dict[str, float] = Field(default_factory=dict)
    lexical_matches: Dict[str, List[str]] = Field(default_factory=dict)
    fallback_dialect: Optional[str] = None
    user_message: str
    model_note: str = (
        "Heuristic confidence score combining lexical + Gemini contextual evidence (plus acoustic ML if trained); "
        "not guaranteed statistical certainty. Lexical marker list needs native-speaker review."
    )
    acoustic_model_available: bool = False
    gemini_evidence_used: bool = False
    threshold_used: float = 0.55
    margin_threshold_used: float = 0.12


class TTSResult(BaseModel):
    audio_base64: Optional[str] = None
    mime_type: str = "audio/wav"
    language_code: str = "hi"
    use_browser_speech_synthesis: bool = False
    dialect_voice_note: str = (
        "Regional dialect-specific TTS voices are not guaranteed unless supported by the active provider; "
        "Standard Hindi/English voice is used."
    )
    meta: ProviderMeta


class Module1Result(BaseModel):
    audio: Optional[AudioDiagnostics] = None
    language: LanguageDetectionResult
    asr: Optional[ASRResult] = None
    dialect: DialectPrediction
    tts: Optional[TTSResult] = None


# ============================================================
# Module 3: Code-Mixed NLP & Regional Understanding
# ============================================================
class CodeMixedToken(BaseModel):
    token: str
    tag: Literal["hi", "en", "regional", "num", "other"]
    normalized: Optional[str] = None


class Module3Result(BaseModel):
    original_utterance: str
    normalized_hindi: str
    normalized_english: str
    preferred_response_language: str = "Hindi"
    detected_dialect_context: str = "Standard Hindi"
    code_mixed_tokens: List[CodeMixedToken] = Field(default_factory=list)
    regional_markers_found: List[Dict[str, str]] = Field(default_factory=list)
    normalized_numbers: List[Dict[str, Any]] = Field(default_factory=list)
    meaning_preserved_note: str = ""
    meta: ProviderMeta


# ============================================================
# Module 2: Citizen Intent Detection (Strict Schema)
# ============================================================
class IntentType(str, Enum):
    SCHOLARSHIP_APPLICATION = "scholarship_application"
    HEALTHCARE_ELIGIBILITY = "healthcare_eligibility"
    AGRICULTURE_SUBSIDY = "agriculture_subsidy"
    HOUSING_ASSISTANCE = "housing_assistance"
    WATER_SUPPLY_GRIEVANCE = "water_supply_grievance"
    SCHEME_INFO = "scheme_info"
    DOCUMENT_CHECK = "document_check"
    UNKNOWN = "unknown"


class CategoryType(str, Enum):
    EDUCATION = "Education"
    HEALTHCARE = "Healthcare"
    AGRICULTURE = "Agriculture"
    HOUSING = "Housing"
    CIVIC_SERVICES = "Civic Services"
    GENERAL = "General"
    UNKNOWN = "Unknown"


class RequiredActionType(str, Enum):
    ELIGIBILITY_VERIFICATION = "eligibility_verification"
    SCHEME_INFORMATION = "scheme_information"
    DOCUMENT_VERIFICATION = "document_verification"
    GRIEVANCE_GUIDANCE = "grievance_guidance"
    APPLICATION_PREFILL = "application_prefill"
    CLARIFICATION_NEEDED = "clarification_needed"
    UNSUPPORTED = "unsupported"


class Module2IntentResult(BaseModel):
    intent: IntentType = IntentType.UNKNOWN
    category: CategoryType = CategoryType.UNKNOWN
    required_action: RequiredActionType = RequiredActionType.CLARIFICATION_NEEDED
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)
    extracted_entities: Dict[str, Any] = Field(default_factory=dict)
    needs_clarification: bool = False
    clarification_question: Optional[str] = None
    validation_warnings: List[str] = Field(default_factory=list)
    meta: ProviderMeta

    @field_validator("confidence", mode="before")
    @classmethod
    def clamp_confidence(cls, v: Any) -> float:
        try:
            num = float(v)
        except (TypeError, ValueError):
            return 0.0
        return max(0.0, min(1.0, num))


# ============================================================
# Module 4: Government Knowledge Engine (RAG)
# ============================================================
class EligibilityCheckItem(BaseModel):
    criterion: str
    status: Literal["met", "not_met", "needs_info"]
    detail: str


class SchemeMatch(BaseModel):
    scheme_id: str
    name: str
    short_name: str
    category: str
    department: str
    state_scope: str
    official_url: str
    last_updated: str
    retrieval_score: float
    is_grievance_info: bool = False
    summary: str
    benefits: str
    limitations: str
    eligibility_criteria: List[str]
    required_documents: List[str]
    application_steps: List[str]
    eligibility_checks: List[EligibilityCheckItem] = Field(default_factory=list)
    overall_eligibility: Literal["likely_eligible", "needs_info", "not_eligible", "informational"] = "needs_info"


class Module4RAGResult(BaseModel):
    query_used: str
    matched_schemes: List[SchemeMatch] = Field(default_factory=list)
    verified_facts_summary: str
    general_guidance_note: str
    citations: List[Dict[str, str]] = Field(default_factory=list)
    info_available: bool = True
    missing_info_message: Optional[str] = None


# ============================================================
# Module 5: Smart Document Verification (Privacy-First)
# ============================================================
class DocumentFieldCheck(BaseModel):
    field_name: str
    extracted_value: Optional[str] = None
    status: Literal["present", "missing", "masked"]
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)


class NameMismatchResult(BaseModel):
    compared_with: str
    document_name: Optional[str] = None
    similarity_score: float = 0.0
    status: Literal["match", "possible_mismatch", "mismatch", "not_applicable"]
    note: str


class DocumentVerificationResult(BaseModel):
    filename: str
    document_type: str  # aadhaar | income_certificate | marksheet | bank_passbook | unknown
    masked_ocr_excerpt: str
    extracted_fields_masked: Dict[str, Optional[str]] = Field(default_factory=dict)
    field_checks: List[DocumentFieldCheck] = Field(default_factory=list)
    missing_fields: List[str] = Field(default_factory=list)
    name_check: NameMismatchResult
    scheme_doc_validation: Optional[Dict[str, Any]] = None
    consistency_status: Literal["consistent", "needs_review", "incomplete"]
    pii_masked_count: int = 0
    external_processing_used: bool = False
    external_processing_disclosure: str
    verification_disclaimer: str = (
        "Automated consistency check only — NOT official government document verification."
    )
    user_confirmation_required: bool = True
    meta: ProviderMeta


# ============================================================
# Module 6: Application Automation (Demo Submission Only)
# ============================================================
class DemoApplicationInput(BaseModel):
    scheme_id: str
    scheme_name: str
    applicant_name: str = Field(min_length=2)
    beneficiary_name: Optional[str] = None
    guardian_name: Optional[str] = None
    state: str = Field(min_length=2)
    district: str = Field(min_length=2)
    annual_income_inr: Optional[int] = Field(default=None, ge=0)
    category: Optional[str] = None
    phone_masked: Optional[str] = None
    aadhaar_masked: Optional[str] = None
    bank_account_masked: Optional[str] = None
    extra_fields: Dict[str, Any] = Field(default_factory=dict)
    documents_checked: List[str] = Field(default_factory=list)
    citizen_confirmed: bool = False


class TrackingEvent(BaseModel):
    stage: str
    status: Literal["completed", "in_progress", "pending"]
    timestamp: str
    note: str


class DemoApplicationRecord(BaseModel):
    tracking_id: str
    owner_user_id: Optional[str] = None
    demo_banner: str = "DEMO SUBMISSION — NOT SUBMITTED TO GOVERNMENT PORTAL"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    status: str = "Submitted (Simulated)"
    data: DemoApplicationInput
    official_portal_url: str
    timeline: List[TrackingEvent]


# ============================================================
# Unified Orchestrator Response
# ============================================================
class PipelineResponse(BaseModel):
    request_id: str
    transcript_source: str = "text_input"
    module1: Module1Result
    module3: Module3Result
    module2: Module2IntentResult
    module4: Module4RAGResult
    conditional_triggers: Dict[str, bool]
    agent_action_log: List[Dict[str, Any]] = Field(default_factory=list)
    slot_filling_prompt: Optional[str] = None
    web_sources: List[Dict[str, Any]] = Field(default_factory=list)
    web_search_provider: Optional[str] = None
    llm_provider_used: Optional[str] = None
    moderation: Optional[Dict[str, Any]] = None
    assistant_reply_text: str
    assistant_reply_language: str
    tts: Optional[TTSResult] = None
    disclosures: List[str] = Field(default_factory=list)
