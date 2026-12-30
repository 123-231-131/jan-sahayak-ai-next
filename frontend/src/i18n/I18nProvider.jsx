import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BASE_STRINGS, STATIC_TRANSLATIONS } from './translations';
import { INDIAN_LANGUAGES } from '../languages';
import { api, getAuthToken } from '../api';

const I18nContext = createContext(null);
const LANG_STORAGE_KEY = 'jan_sahayak_ui_lang';
const CACHE_STORAGE_PREFIX = 'jan_sahayak_i18n_cache_';

const VALID_CODES = new Set(INDIAN_LANGUAGES.map((l) => l.code));

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved && VALID_CODES.has(saved) ? saved : 'en';
  });
  const [dynamicDicts, setDynamicDicts] = useState({});
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationMode, setTranslationMode] = useState('static'); // static | ai_cached | fallback

  const loadLanguagePack = useCallback(async (code) => {
    // 1. Hand-curated static language packs load instantly with zero API cost!
    if (STATIC_TRANSLATIONS[code]) {
      const staticPack = STATIC_TRANSLATIONS[code];
      const missingKeys = Object.keys(BASE_STRINGS).filter((k) => !(k in staticPack));
      setTranslationMode('static');
      if (missingKeys.length === 0) return;

      // Also merge cached AI translations for any non-curated keys in partial static packs (bn, mr, ta, hi-en)
      const cacheKey = `${CACHE_STORAGE_PREFIX}${code}`;
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || '{}');
        if (Object.keys(cached).length > 0) {
          setDynamicDicts((prev) => ({ ...prev, [code]: cached }));
        }
      } catch {
        // ignore storage parse failure
      }
      return;
    }

    // 2. Check browser localStorage cache first for the remaining 26 languages
    const cacheKey = `${CACHE_STORAGE_PREFIX}${code}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || '{}');
      if (Object.keys(cached).length >= Object.keys(BASE_STRINGS).length * 0.7) {
        setDynamicDicts((prev) => ({ ...prev, [code]: cached }));
        setTranslationMode('ai_cached');
        return;
      }
    } catch {
      // ignore storage errors
    }

    // 3. Fetch real cached AI UI translation from backend (/api/i18n/translate)
    setIsTranslating(true);
    try {
      const res = await api.translateUiStrings(code, BASE_STRINGS);
      if (res?.translations && typeof res.translations === 'object') {
        setDynamicDicts((prev) => ({ ...prev, [code]: res.translations }));
        try {
          localStorage.setItem(cacheKey, JSON.stringify(res.translations));
        } catch {
          // ignore quota error
        }
        setTranslationMode(res.is_ai_translated ? 'ai_cached' : 'fallback');
      } else {
        setTranslationMode('fallback');
      }
    } catch {
      setTranslationMode('fallback');
    } finally {
      setIsTranslating(false);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
    document.documentElement.lang = lang === 'hi-en' ? 'hi' : lang;
    document.documentElement.dir = lang === 'ur' || lang === 'sd' ? 'rtl' : 'ltr';
    loadLanguagePack(lang);
  }, [lang, loadLanguagePack]);

  const setLang = useCallback((nextCode) => {
    if (!VALID_CODES.has(nextCode)) return;
    setLangState(nextCode);
    // Sync preference to authenticated account in background if logged in
    if (getAuthToken()) {
      api.updateLanguagePreference(nextCode).catch(() => {});
    }
  }, []);

  const t = useCallback(
    (key) => {
      const staticPack = STATIC_TRANSLATIONS[lang];
      if (staticPack && staticPack[key]) return staticPack[key];
      const dyn = dynamicDicts[lang];
      if (dyn && dyn[key]) return dyn[key];
      return BASE_STRINGS[key] || key;
    },
    [lang, dynamicDicts]
  );

  const langInfo = INDIAN_LANGUAGES.find((l) => l.code === lang) || INDIAN_LANGUAGES[1];

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        t,
        langInfo,
        isTranslating,
        translationMode,
        languages: INDIAN_LANGUAGES,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
