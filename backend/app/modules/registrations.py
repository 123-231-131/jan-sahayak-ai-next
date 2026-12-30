from __future__ import annotations

import time
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.languages import LANGUAGE_NAME_MAP
from app.providers.gemini import GeminiError, gemini_client
from app.schemas import ProviderMeta

REGISTRATION_CATEGORIES: List[str] = [
    "Identity & KYC",
    "Certificates",
    "Banking & Finance",
    "Business & Tax",
    "Transport & Travel",
    "Education & Jobs",
    "Healthcare & Insurance",
    "Utilities & Telecom",
    "Agriculture & Property",
]

# Curated catalog of popular Government + Private registration processes in India
REGISTRATION_CATALOG: List[Dict[str, str]] = [
    # --- Identity & KYC ---
    {"id": "pan-card", "title": "PAN Card (New / Correction)", "type": "government", "category": "Identity & KYC"},
    {"id": "aadhaar-update", "title": "Aadhaar Address / Mobile Update", "type": "government", "category": "Identity & KYC"},
    {"id": "voter-id", "title": "Voter ID (Form 6 Registration)", "type": "government", "category": "Identity & KYC"},
    {"id": "passport-new", "title": "Indian Passport (Fresh / Renewal)", "type": "government", "category": "Identity & KYC"},
    {"id": "digilocker", "title": "DigiLocker Account Setup", "type": "government", "category": "Identity & KYC"},
    {"id": "ckyc-ekyc", "title": "e-KYC / Video KYC (Banks & NBFCs)", "type": "private", "category": "Identity & KYC"},

    # --- Certificates ---
    {"id": "birth-cert", "title": "Birth Certificate Registration", "type": "government", "category": "Certificates"},
    {"id": "income-cert", "title": "Income Certificate (State e-District)", "type": "government", "category": "Certificates"},
    {"id": "caste-cert", "title": "Caste / Category Certificate (SC/ST/OBC)", "type": "government", "category": "Certificates"},
    {"id": "domicile-cert", "title": "Domicile / Residence Certificate", "type": "government", "category": "Certificates"},
    {"id": "marriage-reg", "title": "Marriage Registration", "type": "government", "category": "Certificates"},
    {"id": "death-cert", "title": "Death Certificate Registration", "type": "government", "category": "Certificates"},

    # --- Banking & Finance ---
    {"id": "savings-account", "title": "New Bank Savings Account (Private/Govt)", "type": "both", "category": "Banking & Finance"},
    {"id": "upi-setup", "title": "UPI / BHIM / Payment App Registration", "type": "both", "category": "Banking & Finance"},
    {"id": "demat-trading", "title": "Demat & Mutual Fund Account Opening", "type": "private", "category": "Banking & Finance"},
    {"id": "epfo-uan", "title": "EPFO / UAN Employee PF Registration", "type": "government", "category": "Banking & Finance"},
    {"id": "ppf-nps", "title": "NPS / PPF Retirement Account", "type": "government", "category": "Banking & Finance"},
    {"id": "health-term-ins", "title": "Private Health / Term Insurance Policy", "type": "private", "category": "Banking & Finance"},

    # --- Business & Tax ---
    {"id": "gst-reg", "title": "GST Registration (New Business)", "type": "government", "category": "Business & Tax"},
    {"id": "msme-udyam", "title": "MSME / Udyam Registration", "type": "government", "category": "Business & Tax"},
    {"id": "itr-filing", "title": "Income Tax e-Filing Account & ITR", "type": "government", "category": "Business & Tax"},
    {"id": "company-llp", "title": "Pvt Ltd Company / LLP (MCA Incorporation)", "type": "government", "category": "Business & Tax"},
    {"id": "fssai-license", "title": "FSSAI Food Business Registration", "type": "government", "category": "Business & Tax"},
    {"id": "shop-act", "title": "Shop & Establishment / Trade License", "type": "government", "category": "Business & Tax"},
    {"id": "payment-gateway", "title": "Merchant Payment Gateway Onboarding", "type": "private", "category": "Business & Tax"},

    # --- Transport & Travel ---
    {"id": "learner-dl", "title": "Learner's & Driving License (Parivahan)", "type": "government", "category": "Transport & Travel"},
    {"id": "vehicle-rc", "title": "Vehicle RC / Ownership Transfer", "type": "government", "category": "Transport & Travel"},
    {"id": "fastag", "title": "FASTag Registration & Vehicle KYC", "type": "both", "category": "Transport & Travel"},

    # --- Education & Jobs ---
    {"id": "nsp-otr", "title": "NSP Scholarship One-Time Registration (OTR)", "type": "government", "category": "Education & Jobs"},
    {"id": "abc-apaar", "title": "ABC / APAAR Student Academic ID", "type": "government", "category": "Education & Jobs"},
    {"id": "employment-exchange", "title": "NCS / State Employment Exchange", "type": "government", "category": "Education & Jobs"},
    {"id": "private-college", "title": "Private College / Coaching Online Admission", "type": "private", "category": "Education & Jobs"},
    {"id": "private-job-portal", "title": "Private Job Portal / Naukri Profile Setup", "type": "private", "category": "Education & Jobs"},

    # --- Healthcare & Insurance ---
    {"id": "abha-health-id", "title": "ABHA Digital Health ID", "type": "government", "category": "Healthcare & Insurance"},
    {"id": "ayushman-card", "title": "Ayushman Bharat (PM-JAY) Card", "type": "government", "category": "Healthcare & Insurance"},
    {"id": "hospital-opd", "title": "Private Hospital / Telemedicine Registration", "type": "private", "category": "Healthcare & Insurance"},

    # --- Utilities & Telecom ---
    {"id": "electricity-conn", "title": "New Electricity Connection (DISCOM)", "type": "both", "category": "Utilities & Telecom"},
    {"id": "lpg-gas", "title": "New LPG Gas Connection (Indane/HP/Bharat)", "type": "both", "category": "Utilities & Telecom"},
    {"id": "sim-kyc", "title": "New SIM / Fiber Broadband Connection", "type": "private", "category": "Utilities & Telecom"},

    # --- Agriculture & Property ---
    {"id": "pm-kisan-reg", "title": "PM-KISAN Farmer Registration & e-KYC", "type": "government", "category": "Agriculture & Property"},
    {"id": "property-reg", "title": "Property / Land Deed & Rental Agreement", "type": "both", "category": "Agriculture & Property"},
    {"id": "kisan-credit-card", "title": "Kisan Credit Card (KCC)", "type": "both", "category": "Agriculture & Property"},
]


class RegistrationGuideRequest(BaseModel):
    query: str = Field(min_length=2, max_length=200)
    type_filter: Literal["all", "government", "private", "both"] = "all"
    language: str = "hi"


class RegistrationGuideResponse(BaseModel):
    title: str
    type: str = "government"  # government | private | both
    category: str = "General"
    official_portal_url: str = "TO_VERIFY"
    eligibility_summary: str
    required_documents: List[str] = Field(default_factory=list)
    step_by_step_process: List[str] = Field(default_factory=list)
    typical_fees_and_time: str
    common_mistakes: List[str] = Field(default_factory=list)
    language: str = "Hindi"
    honest_label: str = (
        "AI-GENERATED GENERAL GUIDANCE — VERIFY OFFICIAL URL, FEES & LATEST RULES ON OFFICIAL PORTAL."
    )
    meta: ProviderMeta


def generate_registration_guide(req: RegistrationGuideRequest) -> RegistrationGuideResponse:
    """
    Generate structured step-by-step registration guide (Government or Private)
    via Gemini with strict Pydantic validation, TTL caching, and honest fallback.
    """
    query = req.query.strip()
    lang_name = LANGUAGE_NAME_MAP.get(req.language, "Hindi")

    if gemini_client.is_configured:
        t0 = time.perf_counter()
        system_prompt = (
            f"You are an expert Indian citizen-service guide explaining registration/application processes "
            f"(both Government and Private sector in India) in {lang_name}.\n"
            "Return STRICT JSON ONLY with keys:\n"
            "- title (string)\n"
            "- type ('government' | 'private' | 'both')\n"
            "- category (string)\n"
            "- official_portal_url (string — official https:// URL ONLY if you are highly confident it is real, otherwise literally 'TO_VERIFY')\n"
            "- eligibility_summary (string)\n"
            "- required_documents (array of strings, 4-8 items)\n"
            "- step_by_step_process (array of strings, 5-8 clear numbered-style steps)\n"
            "- typical_fees_and_time (string — remind user to confirm exact current fee on official portal)\n"
            "- common_mistakes (array of strings, 2-4 practical tips)\n"
            "Never invent fake portal URLs, exact current subsidy amounts, or unverified deadlines."
        )
        user_prompt = f"Registration process requested: {query}\nFilter context: {req.type_filter}\nOutput language: {lang_name}"

        try:
            raw: Dict[str, Any] = gemini_client.generate_json(system_prompt, user_prompt)
            url = str(raw.get("official_portal_url") or "TO_VERIFY").strip()
            if url != "TO_VERIFY" and not url.startswith("https://"):
                url = "TO_VERIFY"

            docs = raw.get("required_documents")
            steps = raw.get("step_by_step_process")
            mistakes = raw.get("common_mistakes")

            return RegistrationGuideResponse(
                title=str(raw.get("title") or query),
                type=str(raw.get("type") or "government").lower(),
                category=str(raw.get("category") or "General"),
                official_portal_url=url,
                eligibility_summary=str(raw.get("eligibility_summary") or "Check exact eligibility on the official portal."),
                required_documents=[str(x) for x in docs] if isinstance(docs, list) else [],
                step_by_step_process=[str(x) for x in steps] if isinstance(steps, list) else [],
                typical_fees_and_time=str(raw.get("typical_fees_and_time") or "Varies — confirm exact current fee and processing time on the official portal."),
                common_mistakes=[str(x) for x in mistakes] if isinstance(mistakes, list) else [],
                language=lang_name,
                meta=ProviderMeta(
                    provider="gemini-registration-guide",
                    is_fallback=False,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                ),
            )
        except GeminiError as exc:
            fallback_reason = str(exc)
    else:
        fallback_reason = "GEMINI_API_KEY not configured."

    return RegistrationGuideResponse(
        title=query,
        type=req.type_filter if req.type_filter != "all" else "both",
        category="General",
        official_portal_url="TO_VERIFY",
        eligibility_summary="AI service is temporarily unavailable. Check official portal eligibility guidelines directly.",
        required_documents=[
            "Identity Proof (Aadhaar / PAN / Passport)",
            "Address Proof",
            "Passport-size Photograph",
            "Active Mobile Number & Email for OTP",
        ],
        step_by_step_process=[
            "Visit the official government or company registration portal (verify HTTPS domain).",
            "Create a new account using mobile number / email OTP verification.",
            "Fill the application form carefully matching your ID proof spelling.",
            "Upload clear scanned copies of required documents.",
            "Pay applicable fee (if any) and save the acknowledgement / tracking number.",
        ],
        typical_fees_and_time="Confirm current fees and timeline directly on the official portal.",
        common_mistakes=[
            "Avoid name/DOB mismatches across Aadhaar, PAN, and bank records.",
            "Never share OTPs or pay unauthorized third-party agents.",
        ],
        language=lang_name,
        meta=ProviderMeta(
            provider="local-registration-fallback",
            is_fallback=True,
            fallback_reason=fallback_reason,
            demo_label="FALLBACK GENERAL CHECKLIST",
        ),
    )
