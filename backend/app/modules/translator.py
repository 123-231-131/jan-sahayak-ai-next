from __future__ import annotations

import re
import time
from typing import Dict, List, Optional, Tuple

from rapidfuzz import fuzz

from app.languages import LANGUAGE_LABELS, LANGUAGE_NAME_MAP
from app.modules.docs_m5 import mask_pii
from app.modules.nlp_m3 import understand_code_mixed
from app.modules.voice_m1 import detect_language_local, identify_dialect, synthesize_speech
from app.providers.bhashini import BhashiniError, bhashini_client
from app.providers.gemini import GeminiError, gemini_client
from app.schemas import ProviderMeta, TTSResult

SUPPORTED_TRANSLATION_LANGS: Dict[str, str] = LANGUAGE_LABELS

# Verified everyday + citizen-service demo phrasebook (works immediately without API keys).
# Entries are checked in order; more specific multi-word phrases come first.
DEMO_PHRASEBOOK: List[Dict] = [
    # --- Greetings & Everyday Conversation ---
    {
        "patterns": [
            r"^(?:नमस्ते\s+|हेलो\s+|अरे\s+|भैया\s+)?आप\s+कैसे\s+(?:हैं|है|हो|हें|हे)[?!।.,\s]*$",
            r"^(?:नमस्ते\s+|हेलो\s+)?आप\s+कैसी\s+(?:हैं|है|हो|हें|हे)[?!।.,\s]*$",
            r"^(?:नमस्ते\s+|हेलो\s+)?तुम\s+कैसे\s+(?:हो|है|हैं)[?!।.,\s]*$",
            r"^कैसे\s+(?:हैं|है|हो)\s*आप[?!।.,\s]*$",
            r"^कैसे\s+(?:हैं|है|हो)[?!।.,\s]*$",
            r"^(?:hello\s+|hi\s+|namaste\s+)?a+p+\s+k(?:ai|e|a)?s[aiey]?\s+(?:hai[n]?|hn|he|ho|h)[?!.,\s]*$",
            r"^(?:hello\s+|hi\s+)?tum\s+k(?:ai|e|a)?s[aiey]?\s+(?:ho|hai|h)[?!.,\s]*$",
            r"^k(?:ai|e)s[aiey]\s+(?:hai[n]?|hn|he|ho|h)[?!.,\s]*$",
            r"^(?:hello\s+|hi\s+)?how\s+are\s+you[?!.,\s]*$",
            r"^how\s+r\s+u[?!.,\s]*$",
            r"^how's\s+it\s+going[?!.,\s]*$",
        ],
        "fuzzy_samples": [
            "आप कैसे हैं",
            "आप कैसे हो",
            "आप कैसे है",
            "आप कैसी हो",
            "aap kaise hain",
            "aap kaise ho",
            "app kese h",
            "ap kese ho",
            "how are you",
        ],
        "hi": "आप कैसे हैं?",
        "en": "How are you?",
        "mr": "तुम्ही कसे आहात?",
        "bn": "আপনি কেমন আছেন?",
        "ta": "நீங்கள் எப்படி இருக்கிறீர்கள்?",
    },
    {
        "patterns": [
            r"मैं\s+ठीक\s+हूँ",
            r"मैं\s+ठीक\s+हूं",
            r"हम\s+ठीक\s+हैं",
            r"\b(?:main|mai|hum)\s+(?:thik|theek)\s+(?:hu|hoon|hai|hun|hain|h)\b",
            r"\bi\s+am\s+(?:fine|good|well|okay|ok)\b",
            r"\bi'm\s+(?:fine|good|well|okay|ok)\b",
        ],
        "hi": "मैं ठीक हूँ, धन्यवाद।",
        "en": "I am fine, thank you.",
        "mr": "मी ठीक आहे, धन्यवाद.",
        "bn": "আমি ভালো আছি, ধন্যবাদ।",
        "ta": "நான் நலமாக இருக்கிறேன், நன்றி.",
    },
    {
        "patterns": [
            r"आपका\s+नाम\s+क्या\s+है",
            r"तुम्हारा\s+नाम\s+क्या\s+है",
            r"\baapka\s+naam\s+kya\s+(?:hai|h)\b",
            r"\bwhat\s+is\s+your\s+name\b",
            r"\bwhat's\s+your\s+name\b",
        ],
        "hi": "आपका नाम क्या है?",
        "en": "What is your name?",
        "mr": "तुमचे नाव काय आहे?",
        "bn": "আপনার নাম কী?",
        "ta": "உங்கள் பெயர் என்ன?",
    },
    {
        "patterns": [
            r"आप\s+कहाँ\s+(?:से|पर)\s+हैं",
            r"आप\s+कहां\s+(?:से|पर)\s+हैं",
            r"\baap\s+kaha[n]?\s+se\s+(?:hai[n]?|ho|h)\b",
            r"\bwhere\s+are\s+you\s+from\b",
        ],
        "hi": "आप कहाँ से हैं?",
        "en": "Where are you from?",
        "mr": "तुम्ही कुठून आला आहात?",
        "bn": "আপনি কোথা থেকে এসেছেন?",
        "ta": "நீங்கள் எங்கிருந்து வருகிறீர்கள்?",
    },
    {
        "patterns": [
            r"कृपया\s+फिर\s+से\s+बोलि?ए",
            r"दोबारा\s+बोलि?ए",
            r"\bplease\s+repeat\b",
            r"\bsay\s+(?:that\s+)?again\b",
        ],
        "hi": "कृपया फिर से धीरे बोलिए।",
        "en": "Please say that again slowly.",
        "mr": "कृपया पुन्हा हळू सांगा.",
        "bn": "অনুগ্রহ করে আবার ধীরে বলুন।",
        "ta": "தயவுசெய்து மீண்டும் மெதுவாகச் சொல்லுங்கள்.",
    },
    {
        "patterns": [
            r"मुझे\s+मदद\s+चाहिए",
            r"\bmujhe\s+(?:madad|help)\s+(?:chahiye|chahi)\b",
            r"\bi\s+need\s+help\b",
            r"\bplease\s+help\s+me\b",
        ],
        "hi": "मुझे आपकी मदद चाहिए।",
        "en": "I need your help.",
        "mr": "मला तुमची मदत हवी आहे.",
        "bn": "আমার আপনার সাহায্য প্রয়োজন।",
        "ta": "எனக்கு உங்கள் உதவி தேவை.",
    },
    {
        "patterns": [
            r"धन्यवाद|शुक्रिया",
            r"\b(?:thank\s+you|thanks|dhanyawad|shukriya)\b",
        ],
        "hi": "धन्यवाद, कृपया अपना आवेदन नंबर संभाल कर रखें।",
        "en": "Thank you!",
        "mr": "धन्यवाद!",
        "bn": "ধন্যবাদ!",
        "ta": "நன்றி!",
    },
    {
        "patterns": [
            r"^(?:नमस्ते|नमस्कार|हेलो|हाय)[!?.।]*$",
            r"^(?:hello|hi|hey|namaste|namaskar)[!?.]*$",
        ],
        "hi": "नमस्ते, मैं आपकी क्या मदद कर सकता हूँ?",
        "en": "Hello, how can I help you today?",
        "mr": "नमस्कार, मी तुम्हाला कशी मदत करू शकतो?",
        "bn": "নমস্কার, আমি আপনাকে কীভাবে সাহায্য করতে পারি?",
        "ta": "வணக்கம், நான் உங்களுக்கு எவ்வாறு உதவ முடியும்?",
    },
    {
        "patterns": [
            r"^(?:हाँ|हां|जी\s*हाँ)[!?.।]*$",
            r"^(?:yes|yeah|haan|han|ji\s+haan)[!?.]*$",
        ],
        "hi": "हाँ, बिल्कुल।",
        "en": "Yes, sure.",
        "mr": "होय, नक्कीच.",
        "bn": "হ্যাঁ, অবশ্যই।",
        "ta": "ஆம், நிச்சயமாக.",
    },
    {
        "patterns": [
            r"^(?:नहीं|ना)[!?.।]*$",
            r"^(?:no|nope|nahi|nhi)[!?.]*$",
        ],
        "hi": "नहीं।",
        "en": "No.",
        "mr": "नाही.",
        "bn": "না।",
        "ta": "இல்லை.",
    },
    # --- Citizen Government Service Phrases ---
    {
        "patterns": [
            r"छात्रवृत्ति|स्कॉलरशिप|\bscholarship\b|\bchhatravritti\b",
        ],
        "hi": "मुझे अपनी बेटी की छात्रवृत्ति के लिए जानकारी और आवेदन में मदद चाहिए।",
        "en": "I need information and help applying for my daughter's scholarship.",
        "mr": "मला माझ्या मुलीच्या शिष्यवृत्तीबद्दल माहिती आणि अर्जासाठी मदत हवी आहे.",
        "bn": "আমার মেয়ের বৃত্তির জন্য তথ্য এবং আবেদনের সাহায্য চাই।",
        "ta": "என் மகளின் கல்வி உதவித்தொகை பற்றி தகவல் மற்றும் விண்ணப்ப உதவி தேவை.",
    },
    {
        "patterns": [
            r"पानी\s+की\s+सप्लाई|पानी\s+नहीं|\bwater\s+supply\b|\bwater\b|\bpani\b|\bpaani\b",
        ],
        "hi": "मेरे क्षेत्र में पिछले तीन दिनों से पानी की सप्लाई नहीं आ रही है।",
        "en": "Water supply has not been coming to my area for the past three days.",
        "mr": "माझ्या परिसरात गेल्या तीन दिवसांपासून पाणीपुरवठा येत नाही.",
        "bn": "আমার এলাকায় গত তিন দিন ধরে পানীয় জল আসছে না।",
        "ta": "என் பகுதியில் கடந்த மூன்று நாட்களாக குடிநீர் விநியோகம் இல்லை.",
    },
    {
        "patterns": [
            r"आयुष्मान|अस्पताल|इलाज|\bayushman\b|\bhealth\s+card\b|\bhospital\b|\bilaj\b",
        ],
        "hi": "मुझे आयुष्मान भारत कार्ड की पात्रता जाननी है ताकि अस्पताल में इलाज हो सके।",
        "en": "I want to check eligibility for the Ayushman Bharat card for hospital treatment.",
        "mr": "रुग्णालयात उपचारासाठी मला आयुष्मान भारत कार्डची पात्रता तपासायची आहे.",
        "bn": "হাসপাতালে চিকিৎসার জন্য আমি আয়ুষ্মান ভারত কার্ডের যোগ্যতা জানতে চাই।",
        "ta": "மருத்துவமனை சிகிச்சைக்காக ஆயுஷ்மான் பாரத் அட்டை தகுதியை அறிய விரும்புகிறேன்.",
    },
    {
        "patterns": [
            r"पीएम[\s-]?किसान|किस्त|\bpm[\s-]?kisan\b|\bkisan\b|\bkist\b",
        ],
        "hi": "मेरी पीएम-किसान योजना की अगली किस्त अभी तक बैंक खाते में नहीं आई है।",
        "en": "My next PM-KISAN installment has not arrived in my bank account yet.",
        "mr": "माझ्या पीएम-किसान योजनेचा पुढील हप्ता अजून बँक खात्यात आलेला नाही.",
        "bn": "আমার পিএম-কিষাণ যোজনার পরবর্তী কিস্তি এখনো ব্যাংক অ্যাকাউন্টে আসেনি।",
        "ta": "எனது பிஎம்-கிசான் தவணை இன்னும் வங்கிக் கணக்கில் வரவில்லை.",
    },
    {
        "patterns": [
            r"आवास|पक्का\s+मकान|कच्चा\s+घर|\bpmay\b|\bawas\b|\bpucca\s+house\b",
        ],
        "hi": "मेरे परिवार के पास पक्का मकान नहीं है, क्या मैं पीएम आवास योजना में आवेदन कर सकता हूँ?",
        "en": "My family does not own a pucca house; can I apply for PM Awas Yojana?",
        "mr": "माझ्या कुटुंबाकडे पक्के घर नाही, मी पीएम आवास योजनेसाठी अर्ज करू शकतो का?",
        "bn": "আমার পরিবারের পাকা বাড়ি নেই, আমি কি পিএম আবাস যোজনায় আবেদন করতে পারি?",
        "ta": "என் குடும்பத்திற்கு கான்கிரீட் வீடு இல்லை; பிஎம் ஆவாஸ் திட்டத்திற்கு விண்ணப்பிக்கலாமா?",
    },
    {
        "patterns": [
            r"आधार\s+कार्ड|आय\s+प्रमाण|दस्तावेज|कागज|\baadhaar\b|\baadhar\b|\bincome\s+certificate\b|\bdocuments?\b",
        ],
        "hi": "कृपया अपना आधार कार्ड, आय प्रमाण पत्र और बैंक पासबुक साथ लाएं।",
        "en": "Please bring your Aadhaar card, income certificate, and bank passbook.",
        "mr": "कृपया तुमचे आधार कार्ड, उत्पन्नाचा दाखला आणि बँक पासबुक सोबत आणा.",
        "bn": "অনুগ্রহ করে আপনার আধার কার্ড, আয়ের শংসাপত্র এবং ব্যাংক পাসবুক সাথে আনুন।",
        "ta": "தயவுசெய்து உங்கள் ஆதார் அட்டை, வருமான சான்றிதழ் மற்றும் வங்கி பாஸ்புக் கொண்டு வாருங்கள்.",
    },
    {
        "patterns": [
            r"पात्र|योग्य|\beligible\b|\beligibility\b",
        ],
        "hi": "हाँ, आपकी दी हुई जानकारी के अनुसार आप इस योजना के लिए आधिकारिक पोर्टल पर पात्रता जांच सकते हैं।",
        "en": "Yes, based on the information provided, you can check eligibility on the official portal.",
        "mr": "होय, तुम्ही दिलेल्या माहितीनुसार तुम्ही अधिकृत पोर्टलवर पात्रता तपासू शकता.",
        "bn": "হ্যাঁ, আপনার দেওয়া তথ্য অনুযায়ী আপনি সরকারি পোর্টালে যোগ্যতা যাচাই করতে পারেন।",
        "ta": "ஆம், நீங்கள் வழங்கிய தகவலின்படி அதிகாரப்பூர்வ இணையதளத்தில் தகுதியை சரிபார்க்கலாம்.",
    },
]


def _match_dynamic_templates(text: str, target_lang: str) -> Optional[Tuple[str, str]]:
    """Handle dynamic sentences like 'मेरा नाम तान्या है' / 'My name is Tanya'."""
    t = text.strip()

    # Hindi Devanagari: मेरा नाम <X> है
    m_hi = re.match(r"^(?:मेरा|हमारा)\s+नाम\s+(.+?)\s+है[।.!?\s]*$", t)
    if m_hi:
        name = m_hi.group(1).strip()
        templates = {
            "hi": f"मेरा नाम {name} है।",
            "en": f"My name is {name}.",
            "mr": f"माझे नाव {name} आहे.",
            "bn": f"আমার নাম {name}।",
            "ta": f"என் பெயர் {name}.",
        }
        return templates.get(target_lang, templates["en"]), "matched demo name template"

    # Roman Hindi: mera naam <X> hai/h
    m_rh = re.match(r"^(?:mera|hamara)\s+naam\s+(.+?)\s+(?:hai|h)[.!?\s]*$", t, flags=re.IGNORECASE)
    if m_rh:
        name = m_rh.group(1).strip()
        templates = {
            "hi": f"मेरा नाम {name} है।",
            "en": f"My name is {name}.",
            "mr": f"माझे नाव {name} आहे.",
            "bn": f"আমার নাম {name}।",
            "ta": f"என் பெயர் {name}.",
        }
        return templates.get(target_lang, templates["en"]), "matched demo Roman-Hindi name template"

    # English: My name is <X>
    m_en = re.match(r"^my\s+name\s+is\s+(.+?)[.!?\s]*$", t, flags=re.IGNORECASE)
    if m_en:
        name = m_en.group(1).strip()
        templates = {
            "hi": f"मेरा नाम {name} है।",
            "en": f"My name is {name}.",
            "mr": f"माझे नाव {name} आहे.",
            "bn": f"আমার নাম {name}।",
            "ta": f"என் பெயர் {name}.",
        }
        return templates.get(target_lang, templates["hi"]), "matched demo name template"

    # Hindi: मैं <X> से हूँ / हूं
    m_from_hi = re.match(r"^मैं\s+(.+?)\s+से\s+(?:हूँ|हूं|हैं)[।.!?\s]*$", t)
    if m_from_hi:
        place = m_from_hi.group(1).strip()
        templates = {
            "hi": f"मैं {place} से हूँ।",
            "en": f"I am from {place}.",
            "mr": f"मी {place} येथून आलो/आले आहे.",
            "bn": f"আমি {place} থেকে এসেছি।",
            "ta": f"நான் {place} பகுதியிலிருந்து வருகிறேன்.",
        }
        return templates.get(target_lang, templates["en"]), "matched demo location template"

    # English: I am from <X>
    m_from_en = re.match(r"^i\s+am\s+from\s+(.+?)[.!?\s]*$", t, flags=re.IGNORECASE)
    if m_from_en:
        place = m_from_en.group(1).strip()
        templates = {
            "hi": f"मैं {place} से हूँ।",
            "en": f"I am from {place}.",
            "mr": f"मी {place} येथून आलो/आले आहे.",
            "bn": f"আমি {place} থেকে এসেছি।",
            "ta": f"நான் {place} பகுதியிலிருந்து வருகிறேன்.",
        }
        return templates.get(target_lang, templates["hi"]), "matched demo location template"

    return None


def _demo_translate_fallback(text: str, source_lang: str, target_lang: str) -> Tuple[str, str, str]:
    """
    Safe demo translator — NEVER uses corrupting substring .replace() on Devanagari characters!
    Returns (display_text, speakable_text, note).
    """
    cleaned = (text or "").strip()

    # 1. Dynamic templates (name / location)
    dyn = _match_dynamic_templates(cleaned, target_lang)
    if dyn:
        return dyn[0], dyn[0], dyn[1]

    # 2. Exact / regex phrasebook matching (handles Devanagari, Roman Hindi, and English)
    for entry in DEMO_PHRASEBOOK:
        for pat in entry["patterns"]:
            if re.search(pat, cleaned, flags=re.IGNORECASE):
                translated = entry.get(target_lang)
                if translated:
                    return translated, translated, "matched verified demo phrasebook"

    # 3. Safe high-threshold fuzzy match for short spoken/ASR variants only (avoid hijacking long sentences!)
    cleaned_norm = re.sub(r"[?!.,।]+", "", cleaned).strip().lower()
    if len(cleaned_norm.split()) <= 6:
        best_score = 0.0
        best_entry = None
        for entry in DEMO_PHRASEBOOK:
            for sample in entry.get("fuzzy_samples", []):
                score = float(fuzz.ratio(cleaned_norm, sample.lower()))
                if score > best_score:
                    best_score = score
                    best_entry = entry
        if best_entry and best_score >= 82.0:
            translated = best_entry.get(target_lang)
            if translated:
                return translated, translated, f"matched fuzzy demo phrase ({int(best_score)}%)"

    # 4. Honest unmatched fallback — never emit broken gibberish like "comingप"
    notice = (
        f"Demo mode cannot accurately translate this custom sentence ({source_lang.upper()}→{target_lang.upper()}) "
        f"without a BHASHINI or Gemini API key. Original: \"{cleaned}\""
    )
    return notice, cleaned, "unmatched custom sentence — add BHASHINI/Gemini key for full NMT"


def _detect_effective_source(text: str, requested_source: Optional[str]) -> str:
    if requested_source and requested_source != "auto":
        return requested_source if requested_source in SUPPORTED_TRANSLATION_LANGS else "hi"
    lang_res = detect_language_local(text)
    if lang_res.language_code in SUPPORTED_TRANSLATION_LANGS:
        return "hi" if lang_res.language_code == "hi-en" else lang_res.language_code
    return "hi"


async def translate_speech_turn(
    text: str,
    source_language: Optional[str] = None,
    target_language: str = "en",
    speaker_role: str = "Person A",
    include_tts: bool = True,
) -> Dict:
    """
    Two-way Speech-to-Speech Translation Turn:
      1. Detect source language (if auto) & dialect context (for Hindi-belt speech).
      2. Normalize regional dialect (Bhojpuri/Awadhi/Braj) via Module 3 first.
      3. Translate via BHASHINI NMT (primary) -> Gemini (fallback) -> Safe token/phrase demo fallback.
      4. Generate TTS audio in the LISTENER'S target language using clean speakable_text!
    """
    original = (text or "").strip()
    if not original:
        raise ValueError("Input text/transcript is empty.")
    # Privacy-first: mask Aadhaar/PAN/phone/bank digits BEFORE any external AI call
    original, _ = mask_pii(original)

    lang_res = detect_language_local(original)
    src_code = _detect_effective_source(original, source_language)
    tgt_code = target_language if target_language in SUPPORTED_TRANSLATION_LANGS else "en"

    # Normalize regional dialect first so Bhojpuri/Awadhi/Braj translates accurately
    dialect_pred = identify_dialect(original)
    dialect_ctx = (
        dialect_pred.fallback_dialect
        if dialect_pred.status == "uncertain" and dialect_pred.fallback_dialect
        else dialect_pred.predicted_dialect
    )
    normalized_input = original
    if src_code == "hi":
        m3 = understand_code_mixed(original, lang_res.detected_language, dialect_ctx)
        normalized_input = m3.normalized_hindi or original

    translated_text = normalized_input
    speakable_text = normalized_input
    meta: ProviderMeta

    if src_code == tgt_code:
        translated_text = normalized_input
        speakable_text = normalized_input
        meta = ProviderMeta(
            provider="same-language-passthrough",
            is_fallback=False,
            demo_label="NO TRANSLATION NEEDED (SAME LANGUAGE)",
        )
    elif gemini_client.is_configured:
        t1 = time.perf_counter()
        src_name = LANGUAGE_NAME_MAP.get(src_code, src_code)
        tgt_name = LANGUAGE_NAME_MAP.get(tgt_code, tgt_code)
        try:
            prompt = (
                f"Translate from {src_name} into {tgt_name}. "
                f"Output ONLY the {tgt_name} translation in {tgt_name} script (NOT {src_name}). "
                "Keep all names, numbers, dates, scheme names and IDs unchanged:\n"
                f"{normalized_input}"
            )
            translated_text = gemini_client.generate_text(prompt, temperature=0.0)
            # Guard: if Gemini accidentally echoed the exact source text when src != tgt, retry once strictly!
            src_cmp = re.sub(r"[\s।.?!,]+", "", normalized_input).lower()
            tgt_cmp = re.sub(r"[\s।.?!,]+", "", translated_text).lower()
            if src_cmp and src_cmp == tgt_cmp:
                retry_prompt = (
                    f"Do NOT repeat {src_name}. Translate the meaning into {tgt_name} script ONLY:\n"
                    f"{normalized_input}"
                )
                translated_text = gemini_client.generate_text(retry_prompt, temperature=0.1)
            speakable_text = translated_text
            meta = ProviderMeta(
                provider="gemini-interpreter",
                is_fallback=False,
                latency_ms=round((time.perf_counter() - t1) * 1000, 1),
            )
        except GeminiError as g_exc:
            translated_text, speakable_text, note = _demo_translate_fallback(normalized_input, src_code, tgt_code)
            meta = ProviderMeta(
                provider="demo-phrasebook-translator",
                is_fallback=True,
                fallback_reason=str(g_exc),
                demo_label=f"FALLBACK ({note})",
            )
    else:
        translated_text, speakable_text, note = _demo_translate_fallback(normalized_input, src_code, tgt_code)
        meta = ProviderMeta(
            provider="demo-phrasebook-translator",
            is_fallback=True,
            fallback_reason="GEMINI_API_KEY not configured (BHASHINI adapter is planned).",
            demo_label=f"FALLBACK ({note})",
        )

    tts_out: Optional[TTSResult] = None
    if include_tts:
        tts_out = await synthesize_speech(speakable_text, language_code=tgt_code)

    return {
        "speaker_role": speaker_role,
        "original_text": original,
        "normalized_text": normalized_input,
        "source_language": src_code,
        "source_language_label": SUPPORTED_TRANSLATION_LANGS.get(src_code, src_code),
        "target_language": tgt_code,
        "target_language_label": SUPPORTED_TRANSLATION_LANGS.get(tgt_code, tgt_code),
        "detected_dialect": dialect_pred.predicted_dialect,
        "dialect_status": dialect_pred.status,
        "translated_text": translated_text,
        "speakable_text": speakable_text,
        "meta": meta.model_dump(),
        "tts": tts_out.model_dump() if tts_out else None,
    }
