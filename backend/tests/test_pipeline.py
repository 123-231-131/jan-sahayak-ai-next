from __future__ import annotations

import io
import wave
import sys
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.modules.audio_utils import preprocess_audio  # noqa: E402
from app.modules.docs_m5 import mask_pii, verify_document_bytes  # noqa: E402
from app.modules.intent_m2 import detect_citizen_intent, validate_intent_payload  # noqa: E402
from app.modules.nlp_m3 import understand_code_mixed  # noqa: E402
from app.modules.rag_m4 import rag_engine  # noqa: E402
from app.modules.voice_m1 import detect_language_local, identify_dialect  # noqa: E402
from app.schemas import DemoApplicationInput, IntentType  # noqa: E402

client = TestClient(app)


def _auth_headers() -> dict:
    """Register/login a test user and return valid Bearer headers."""
    email = "pytest_gate@example.com"
    phone = "9876500001"
    client.post(
        "/api/auth/register",
        json={"name": "Gate User", "email": email, "phone": phone, "password": "secretpassword123", "preferred_language": "hi"},
    )
    login = client.post("/api/auth/login", json={"identifier": email, "password": "secretpassword123"})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['token']}"}


AUTH_HEADERS = None


def get_headers() -> dict:
    global AUTH_HEADERS
    if AUTH_HEADERS is None:
        AUTH_HEADERS = _auth_headers()
    return AUTH_HEADERS


def _make_wav_bytes(duration_sec: float = 1.0, freq: float = 440.0, noise: float = 0.0, sr: int = 16000) -> bytes:
    t = np.linspace(0, duration_sec, int(sr * duration_sec), endpoint=False)
    sig = 0.3 * np.sin(2 * np.pi * freq * t)
    if noise > 0:
        sig = sig + np.random.default_rng(42).normal(0, noise, sig.shape)
    sig = np.clip(sig, -1.0, 1.0)
    pcm = (sig * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


# ---------------- Module 1 Tests ----------------
def test_audio_preprocessing_valid_empty_short_noisy():
    _, empty_diag = preprocess_audio(b"", "empty.wav")
    assert empty_diag.is_empty is True

    _, short_diag = preprocess_audio(_make_wav_bytes(duration_sec=0.1), "short.wav")
    assert short_diag.is_too_short is True

    _, ok_diag = preprocess_audio(_make_wav_bytes(duration_sec=1.2), "ok.wav")
    assert ok_diag.is_empty is False
    assert ok_diag.duration_sec >= 1.0

    _, noisy_diag = preprocess_audio(_make_wav_bytes(duration_sec=1.0, noise=0.35), "noisy.wav")
    assert noisy_diag.estimated_snr_db is not None


def test_language_detection_separation():
    assert detect_language_local("मुझे अपनी बेटी की छात्रवृत्ति चाहिए।").detected_language == "Hindi"
    assert detect_language_local("I want to check eligibility for Ayushman Bharat.").detected_language == "English"
    assert detect_language_local("Sir, mere area mein water supply nahi aa rahi.").detected_language == "Hinglish"


def test_dialect_identification_and_uncertainty():
    bho = identify_dialect("हमरा बेटी के छात्रवृत्ति चाही, बतावा कइसे आवेदन होई और कवन कागज बाटे।")
    assert bho.predicted_dialect == "Bhojpuri"

    awa = identify_dialect("हमका अपन बिटिया खातिर स्कॉलरशिप के जानकारी चाही, कइसन कागज लाग अहै?")
    assert awa.predicted_dialect == "Awadhi"

    braj = identify_dialect("मोय अपनी बेटी की छात्रवृत्ति के बारे में बताओ, हतो पैसा कब मिलैगो?")
    assert braj.predicted_dialect == "Braj"

    uncertain = identify_dialect("hello")
    assert uncertain.status == "uncertain"
    assert uncertain.predicted_dialect == "Uncertain"
    assert uncertain.fallback_dialect == "Standard Hindi"


# ---------------- Module 2 Tests ----------------
def test_intent_detection_categories_and_malformed():
    assert detect_citizen_intent("Mujhe apni beti ki scholarship chahiye", "", "").intent == IntentType.SCHOLARSHIP_APPLICATION
    assert detect_citizen_intent("Ayushman health card banwana hai", "", "").intent == IntentType.HEALTHCARE_ELIGIBILITY
    assert detect_citizen_intent("PM-KISAN kist nahi aayi", "", "").intent == IntentType.AGRICULTURE_SUBSIDY
    assert detect_citizen_intent("PMAY awas yojana mein ghar chahiye", "", "").intent == IntentType.HOUSING_ASSISTANCE
    assert detect_citizen_intent("Tell me a cricket score", "", "").intent == IntentType.UNKNOWN

    # Malformed / unmapped LLM payload must be safely clamped to valid Pydantic model
    safe = validate_intent_payload(
        {"intent": "delete_database", "category": "Hacking", "required_action": "rm_rf", "confidence": 99, "extracted_entities": "bad"},
        "hello",
    )
    assert safe.intent == IntentType.UNKNOWN
    assert safe.confidence == 1.0
    assert isinstance(safe.extracted_entities, dict)
    assert len(safe.validation_warnings) >= 3


# ---------------- Module 3 Tests ----------------
def test_code_mixed_and_regional_nlp():
    m3_bho = understand_code_mixed("हमरा बेटी के छात्रवृत्ति चाही", "Hindi", "Bhojpuri")
    assert m3_bho.original_utterance == "हमरा बेटी के छात्रवृत्ति चाही"
    assert "मुझे" in m3_bho.normalized_hindi
    assert len(m3_bho.regional_markers_found) >= 1

    m3_cm = understand_code_mixed("Sir, mere area mein water supply nahi aa rahi.", "Hinglish", "Standard Hindi")
    tags = {t.tag for t in m3_cm.code_mixed_tokens}
    assert "hi" in tags and "en" in tags


# ---------------- Module 4 Tests ----------------
def test_rag_verified_citations_and_missing_info():
    res = rag_engine.retrieve("daughter scholarship UP income 2 lakh", category_hint="Education", entities={"state": "Uttar Pradesh", "income_inr": 200000})
    assert res.info_available is True
    assert len(res.citations) >= 1
    assert all(c["url"].startswith("https://") for c in res.citations)

    missing = rag_engine.retrieve("Mars rocket launch subsidy ticket booking")
    assert missing.info_available is False
    assert missing.matched_schemes == []


# ---------------- Module 5 Tests ----------------
def test_pii_masking_and_document_consistency():
    masked, cnt = mask_pii("Aadhaar 9999 8888 1234, PAN ABCDE1234F, Phone 9876543210")
    assert "9999 8888 1234" not in masked
    assert "XXXX-XXXX-1234" in masked
    assert cnt >= 3

    sample_txt = b"INCOME CERTIFICATE\nName: Priya Devi\nDate: 02/11/2026\nAnnual Income: Rs. 180000\n"
    res = verify_document_bytes(
        sample_txt,
        filename="income.txt",
        mime_type="text/plain",
        reference_name="Priya Kumari",
        scheme_required_docs=["Income Certificate", "Aadhaar Card"],
    )
    assert res.document_type == "income_certificate"
    assert res.name_check.status in ("possible_mismatch", "mismatch")
    assert "certificate_number" in res.missing_fields


# ---------------- Module 6 & End-to-End API Tests ----------------
def test_end_to_end_pipeline_and_pdf_submission():
    health = client.get("/api/health")
    assert health.status_code == 200

    q = client.post(
        "/api/assistant/query",
        headers=get_headers(),
        json={"text": "Mujhe apni beti ki scholarship chahiye, UP mein rehte hain, income 2 lakh", "include_tts": False},
    )
    assert q.status_code == 200
    body = q.json()
    assert body["module2"]["intent"] == "scholarship_application"
    assert body["module4"]["info_available"] is True
    assert "DEMO SUBMISSION" in " ".join(body["disclosures"])

    payload = {
        "scheme_id": "kanya-sumangala",
        "scheme_name": "Mukhyamantri Kanya Sumangala Yojana (MKSY)",
        "applicant_name": "Priya Kumari",
        "state": "Uttar Pradesh",
        "district": "Lucknow",
        "annual_income_inr": 180000,
        "aadhaar_masked": "9999 8888 1234",
        "documents_checked": ["aadhaar", "income_certificate"],
        "citizen_confirmed": True,
    }
    pdf_resp = client.post("/api/applications/pdf", headers=get_headers(), json=payload)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF")

    sub_resp = client.post("/api/applications/submit", headers=get_headers(), json=payload)
    assert sub_resp.status_code == 200
    rec = sub_resp.json()
    assert rec["tracking_id"].startswith("JS-DEMO-")
    assert "XXXX-XXXX-1234" == rec["data"]["aadhaar_masked"]
    assert "DEMO SUBMISSION" in rec["demo_banner"]

    apps_resp = client.get(f"/api/applications/{rec['tracking_id']}", headers=get_headers())
    assert apps_resp.status_code == 200


def test_two_way_translator_and_voice_lab_tests():
    tr = client.post(
        "/api/voice/translate",
        headers=get_headers(),
        json={
            "text": "हमरा बेटी के छात्रवृत्ति चाही, बतावा कइसे आवेदन होई।",
            "source_language": "hi",
            "target_language": "en",
            "speaker_role": "Person A",
            "include_tts": True,
        },
    )
    assert tr.status_code == 200
    data = tr.json()
    assert data["detected_dialect"] == "Bhojpuri"
    assert "scholarship" in data["translated_text"].lower()
    # Live Gemini sets is_fallback=False; offline demo fallback sets is_fallback=True
    assert data["meta"]["provider"] in ("gemini-interpreter", "demo-phrasebook-translator")

    tr_back = client.post(
        "/api/voice/translate",
        headers=get_headers(),
        json={
            "text": "Please bring your Aadhaar card and income certificate.",
            "source_language": "en",
            "target_language": "hi",
            "speaker_role": "Person B",
            "include_tts": True,
        },
    )
    assert tr_back.status_code == 200
    assert "आधार" in tr_back.json()["translated_text"]

    self_tests = client.get("/api/voice/run-tests", headers=get_headers())
    assert self_tests.status_code == 200
    st = self_tests.json()
    assert st["passed"] == st["total"] == 7


def test_translator_no_substring_corruption_and_everyday_phrases():
    # Regression test: "आप कैसे हैं" MUST NOT turn "आ" into "coming"
    r1 = client.post("/api/voice/translate", headers=get_headers(), json={"text": "आप कैसे हैं", "source_language": "hi", "target_language": "en"})
    assert r1.status_code == 200
    t1 = r1.json()["translated_text"]
    assert "coming" not in t1.lower()
    assert t1 == "How are you?"

    # Roman Hindi variant ("aap kese h")
    r2 = client.post("/api/voice/translate", headers=get_headers(), json={"text": "aap kese h", "source_language": "hi", "target_language": "en"})
    assert r2.status_code == 200
    assert r2.json()["translated_text"] == "How are you?"

    # Dynamic name template (Gemini transliterates "तान्या" -> "Tanya"; local fallback keeps "तान्या")
    r3 = client.post("/api/voice/translate", headers=get_headers(), json={"text": "मेरा नाम तान्या है", "source_language": "hi", "target_language": "en"})
    assert r3.status_code == 200
    assert r3.json()["translated_text"].rstrip(".!।") in ("My name is Tanya", "My name is तान्या")

    # Reverse English -> Hindi
    r4 = client.post("/api/voice/translate", headers=get_headers(), json={"text": "How are you?", "source_language": "en", "target_language": "hi"})
    assert r4.status_code == 200
    assert r4.json()["translated_text"] == "आप कैसे हैं?"

    # Speech/typing variants for "How are you?"
    for variant in ("आप कैसे हो", "आप कैसे है", "आप कैसी हो", "app kese h", "ap kaise ho", "aap kese h"):
        rv = client.post("/api/voice/translate", headers=get_headers(), json={"text": variant, "source_language": "hi", "target_language": "en"})
        assert rv.status_code == 200, variant
        assert rv.json()["translated_text"] == "How are you?", f"Failed for {variant}: {rv.json()}"

    # Unrelated sentence must NOT falsely fuzzy-match "How are you?"
    ru = client.post("/api/voice/translate", headers=get_headers(), json={"text": "आपकी दुकान कितने बजे खुलती है", "source_language": "hi", "target_language": "en"})
    assert ru.status_code == 200
    assert ru.json()["translated_text"] != "How are you?"

    # Arbitrary unmatched sentence must NOT corrupt Devanagari letters (e.g. "आवेदन" -> never "comingवेदन")
    r5 = client.post("/api/voice/translate", headers=get_headers(), json={"text": "आवेदन जमा कर दिया गया है", "source_language": "hi", "target_language": "en"})
    assert r5.status_code == 200
    t5 = r5.json()["translated_text"]
    assert "coming" not in t5.lower()
    if r5.json()["meta"]["is_fallback"]:
        assert "demo mode" in t5.lower()
    else:
        assert "application" in t5.lower() or "submit" in t5.lower()


def test_local_auth_register_login_me():
    # Unauthenticated access to protected endpoints MUST return 401
    assert client.get("/api/schemes").status_code == 401
    assert client.post("/api/assistant/query", json={"text": "hello"}).status_code == 401
    assert client.get("/api/applications").status_code == 401

    email = "pytest_dual@example.com"
    phone = "9811223344"
    reg = client.post(
        "/api/auth/register",
        json={"name": "Dual User", "email": email, "phone": phone, "password": "secretpassword123", "preferred_language": "hi"},
    )
    assert reg.status_code in (200, 409)

    bad = client.post("/api/auth/login", json={"identifier": email, "password": "wrong"})
    assert bad.status_code == 401

    # Login via EMAIL works
    login_email = client.post("/api/auth/login", json={"identifier": email, "password": "secretpassword123"})
    assert login_email.status_code == 200
    token = login_email.json()["token"]
    assert "password_hash" not in login_email.json()["user"]

    # Login via PHONE works (+91 or 10-digit)
    login_phone = client.post("/api/auth/login", json={"identifier": "+91 9811223344", "password": "secretpassword123"})
    assert login_phone.status_code == 200
    assert login_phone.json()["user"]["phone"] == phone

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == email


def test_hindi_number_normalization_and_kb_reload_and_agent_log():
    from app.modules.number_utils import normalize_hindi_numbers

    t1, nums1 = normalize_hindi_numbers("meri aay pachaas hazaar hai")
    assert "50000" in t1
    assert any(n["value"] == 50000 for n in nums1)

    t2, nums2 = normalize_hindi_numbers("वार्षिक आय ५०,००० रुपये")
    assert "50000" in t2
    assert any(n["value"] == 50000 for n in nums2)

    reload_resp = client.post("/api/schemes/reload", headers=get_headers())
    assert reload_resp.status_code == 200
    assert reload_resp.json()["count"] >= 3397

    q = client.post(
        "/api/assistant/query",
        headers=get_headers(),
        json={"text": "Mujhe apni beti ki scholarship chahiye", "include_tts": False},
    )
    assert q.status_code == 200
    body = q.json()
    assert len(body["agent_action_log"]) >= 2
    assert body["slot_filling_prompt"] is not None


def test_interpreter_round_trip_preserves_numbers_and_names():
    hi_in = "मेरा नाम तान्या है और वार्षिक आय 50000 है।"
    r_en = client.post("/api/voice/translate", headers=get_headers(), json={"text": hi_in, "source_language": "hi", "target_language": "en", "include_tts": False})
    assert r_en.status_code == 200
    en_text = r_en.json()["translated_text"]
    assert "50000" in en_text or "50,000" in en_text
    assert "tanya" in en_text.lower() or "तान्या" in en_text

    r_hi = client.post("/api/voice/translate", headers=get_headers(), json={"text": en_text, "source_language": "en", "target_language": "hi", "include_tts": False})
    assert r_hi.status_code == 200
    hi_back = r_hi.json()["translated_text"]
    assert "50000" in hi_back or "50,000" in hi_back or "५०" in hi_back


def test_registrations_chat_security_and_3403_schemes():
    # Security headers & auth enforcement on new routes
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.headers.get("x-content-type-options") == "nosniff"
    assert h.headers.get("x-frame-options") == "DENY"
    assert h.headers.get("referrer-policy") == "no-referrer"
    assert h.json()["schemes_loaded"] >= 3397

    assert client.get("/api/registrations/catalog").status_code == 401
    assert client.post("/api/chat", json={"messages": [{"role": "user", "text": "hi"}]}).status_code == 401

    hdr = get_headers()
    cat = client.get("/api/registrations/catalog", headers=hdr)
    assert cat.status_code == 200
    assert cat.json()["total"] >= 40

    langs = client.get("/api/voice/languages", headers=hdr)
    assert langs.status_code == 200
    assert langs.json()["count"] == 32

    schemes_p1 = client.get("/api/schemes?page=1&page_size=24", headers=hdr)
    assert schemes_p1.status_code == 200
    sd = schemes_p1.json()
    assert sd["total_kb_schemes"] >= 3397
    assert sd["total_pages"] >= 140

    # Chat PII masking + RAG grounding check
    chat_resp = client.post(
        "/api/chat",
        headers=hdr,
        json={"messages": [{"role": "user", "text": "Valmiki Chhatravritti Yojana, Aadhaar 9999 8888 1234"}], "reply_language": "hi"},
    )
    assert chat_resp.status_code == 200
    cd = chat_resp.json()
    assert cd["pii_masked_count"] >= 1
    assert len(cd["grounded_schemes"]) >= 1
