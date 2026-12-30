from __future__ import annotations

from typing import Dict, List

# Comprehensive catalog of Indian languages understood by Gemini:
# - English + Hinglish (core)
# - All 22 Eighth Schedule (Constitutional) Indian languages
# - Major regional languages widely spoken across India
# NOTE: Optional/regional languages carry quality="varies" honestly;
#       browser SpeechSynthesis voice availability depends on the user's OS/browser.
INDIAN_LANGUAGES: List[Dict[str, str]] = [
    # --- Core ---
    {"code": "hi", "name": "Hindi", "native": "हिंदी", "bcp47": "hi-IN", "group": "core", "quality": "high"},
    {"code": "en", "name": "English (India)", "native": "English", "bcp47": "en-IN", "group": "core", "quality": "high"},
    {"code": "hi-en", "name": "Hinglish", "native": "Roman Hindi + EN", "bcp47": "hi-IN", "group": "core", "quality": "high"},

    # --- Major 8th Schedule Languages ---
    {"code": "bn", "name": "Bengali", "native": "বাংলা", "bcp47": "bn-IN", "group": "scheduled", "quality": "good"},
    {"code": "te", "name": "Telugu", "native": "తెలుగు", "bcp47": "te-IN", "group": "scheduled", "quality": "good"},
    {"code": "mr", "name": "Marathi", "native": "मराठी", "bcp47": "mr-IN", "group": "scheduled", "quality": "good"},
    {"code": "ta", "name": "Tamil", "native": "தமிழ்", "bcp47": "ta-IN", "group": "scheduled", "quality": "good"},
    {"code": "ur", "name": "Urdu", "native": "اردو", "bcp47": "ur-IN", "group": "scheduled", "quality": "good"},
    {"code": "gu", "name": "Gujarati", "native": "ગુજરાતી", "bcp47": "gu-IN", "group": "scheduled", "quality": "good"},
    {"code": "kn", "name": "Kannada", "native": "ಕನ್ನಡ", "bcp47": "kn-IN", "group": "scheduled", "quality": "good"},
    {"code": "ml", "name": "Malayalam", "native": "മലയാളം", "bcp47": "ml-IN", "group": "scheduled", "quality": "good"},
    {"code": "or", "name": "Odia", "native": "ଓଡ଼ିଆ", "bcp47": "or-IN", "group": "scheduled", "quality": "varies"},
    {"code": "pa", "name": "Punjabi", "native": "ਪੰਜਾਬੀ", "bcp47": "pa-IN", "group": "scheduled", "quality": "good"},
    {"code": "as", "name": "Assamese", "native": "অসমীয়া", "bcp47": "as-IN", "group": "scheduled", "quality": "varies"},
    {"code": "mai", "name": "Maithili", "native": "मैथिली", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "sat", "name": "Santali", "native": "ᱥᱟᱱᱛᱟᱲᱤ", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "ks", "name": "Kashmiri", "native": "कॉशुर / کٲشُر", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "ne", "name": "Nepali", "native": "नेपाली", "bcp47": "ne-NP", "group": "scheduled", "quality": "varies"},
    {"code": "sd", "name": "Sindhi", "native": "سنڌي / सिंधी", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "kok", "name": "Konkani", "native": "कोंकणी", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "doi", "name": "Dogri", "native": "डोगरी", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "mni", "name": "Manipuri (Meitei)", "native": "মৈতৈলোন্", "bcp47": "bn-IN", "group": "scheduled", "quality": "varies"},
    {"code": "brx", "name": "Bodo", "native": "बड़ो", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},
    {"code": "sa", "name": "Sanskrit", "native": "संस्कृतम्", "bcp47": "hi-IN", "group": "scheduled", "quality": "varies"},

    # --- Major Regional & Hindi-Belt Varieties ---
    {"code": "bho", "name": "Bhojpuri", "native": "भोजपुरी", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "awa", "name": "Awadhi", "native": "अवधी", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "bra", "name": "Braj Bhasha", "native": "ब्रज", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "raj", "name": "Rajasthani / Marwari", "native": "राजस्थानी", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "hne", "name": "Chhattisgarhi", "native": "छत्तीसगढ़ी", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "har", "name": "Haryanvi", "native": "हरियाणवी", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "mag", "name": "Magahi", "native": "मगही", "bcp47": "hi-IN", "group": "regional", "quality": "varies"},
    {"code": "tcy", "name": "Tulu", "native": "ತುಳು", "bcp47": "kn-IN", "group": "regional", "quality": "varies"},
]

LANGUAGE_LABELS: Dict[str, str] = {
    item["code"]: f"{item['name']} ({item['native']})" for item in INDIAN_LANGUAGES
}
LANGUAGE_NAME_MAP: Dict[str, str] = {item["code"]: item["name"] for item in INDIAN_LANGUAGES}
VALID_LANGUAGE_CODES = set(LANGUAGE_LABELS.keys())
