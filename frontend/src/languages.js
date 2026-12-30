// Single frontend source of truth matching backend/app/languages.py
// 32 languages: Core (Hindi, English, Hinglish) + all 22 Eighth Schedule Indian languages
// + major widely spoken regional Indian languages understood by Gemini.

export const INDIAN_LANGUAGES = [
  // Core
  { code: 'hi', label: 'Hindi (हिंदी)', bcp47: 'hi-IN', group: 'Core' },
  { code: 'en', label: 'English (India)', bcp47: 'en-IN', group: 'Core' },
  { code: 'hi-en', label: 'Hinglish (Roman Hindi + EN)', bcp47: 'hi-IN', group: 'Core' },

  // Major 8th Schedule Languages
  { code: 'bn', label: 'Bengali (বাংলা) — quality may vary', bcp47: 'bn-IN', group: '8th Schedule' },
  { code: 'te', label: 'Telugu (తెలుగు) — quality may vary', bcp47: 'te-IN', group: '8th Schedule' },
  { code: 'mr', label: 'Marathi (मराठी) — quality may vary', bcp47: 'mr-IN', group: '8th Schedule' },
  { code: 'ta', label: 'Tamil (தமிழ்) — quality may vary', bcp47: 'ta-IN', group: '8th Schedule' },
  { code: 'ur', label: 'Urdu (اردو) — quality may vary', bcp47: 'ur-IN', group: '8th Schedule' },
  { code: 'gu', label: 'Gujarati (ગુજરાતી) — quality may vary', bcp47: 'gu-IN', group: '8th Schedule' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ) — quality may vary', bcp47: 'kn-IN', group: '8th Schedule' },
  { code: 'ml', label: 'Malayalam (മലയാളം) — quality may vary', bcp47: 'ml-IN', group: '8th Schedule' },
  { code: 'or', label: 'Odia (ଓଡ଼ିଆ) — quality may vary', bcp47: 'or-IN', group: '8th Schedule' },
  { code: 'pa', label: 'Punjabi (ਪੰਜਾਬੀ) — quality may vary', bcp47: 'pa-IN', group: '8th Schedule' },
  { code: 'as', label: 'Assamese (অসমীয়া) — quality may vary', bcp47: 'as-IN', group: '8th Schedule' },
  { code: 'mai', label: 'Maithili (मैथिली) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'sat', label: 'Santali (ᱥᱟᱱᱛᱟᱲᱤ) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'ks', label: 'Kashmiri (कॉशुर / کٲشُر) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'ne', label: 'Nepali (नेपाली) — quality may vary', bcp47: 'ne-NP', group: '8th Schedule' },
  { code: 'sd', label: 'Sindhi (سنڌي / सिंधी) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'kok', label: 'Konkani (कोंकणी) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'doi', label: 'Dogri (डोगरी) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'mni', label: 'Manipuri / Meitei (মৈতৈলোন্) — quality may vary', bcp47: 'bn-IN', group: '8th Schedule' },
  { code: 'brx', label: 'Bodo (बड़ो) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },
  { code: 'sa', label: 'Sanskrit (संस्कृतम्) — quality may vary', bcp47: 'hi-IN', group: '8th Schedule' },

  // Major Regional & Hindi-Belt Varieties
  { code: 'bho', label: 'Bhojpuri (भोजपुरी) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'awa', label: 'Awadhi (अवधी) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'bra', label: 'Braj Bhasha (ब्रज) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'raj', label: 'Rajasthani / Marwari (राजस्थानी) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'hne', label: 'Chhattisgarhi (छत्तीसगढ़ी) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'har', label: 'Haryanvi (हरियाणवी) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'mag', label: 'Magahi (मगही) — quality may vary', bcp47: 'hi-IN', group: 'Regional' },
  { code: 'tcy', label: 'Tulu (ತುಳು) — quality may vary', bcp47: 'kn-IN', group: 'Regional' },
];

export const BCP47_MAP = Object.fromEntries(
  INDIAN_LANGUAGES.map((l) => [l.code, l.bcp47])
);

export const LANGUAGE_GROUPS = ['Core', '8th Schedule', 'Regional'];
