import React, { useEffect, useRef, useState } from 'react';
import { Check, Globe, Loader2, Search, X } from 'lucide-react';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { useI18n } from '../i18n/I18nProvider';

/**
 * Sleek Globe / Browser-icon Language Picker Popover.
 * Tap once to open all 32 Indian languages (with search + native scripts)
 * without cluttering the header or page with a long inline list.
 */
export function LanguageSelector({ showLabel = false, className = '' }) {
  const { lang, setLang, isTranslating, langInfo, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const ql = query.trim().toLowerCase();
  const filtered = ql
    ? INDIAN_LANGUAGES.filter(
        (l) => l.label.toLowerCase().includes(ql) || l.code.toLowerCase().includes(ql)
      )
    : INDIAN_LANGUAGES;

  return (
    <div ref={wrapRef} className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('common.language')}
        aria-expanded={open}
        title={`Language: ${langInfo?.label?.replace(' — quality may vary', '') || lang} (32 languages)`}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-muted hover:border-ashoka-blue text-slate-700 dark:text-ashoka-blue transition ${
          showLabel ? 'px-3.5 py-2 text-xs font-semibold' : 'h-9 w-9'
        }`}
      >
        {isTranslating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Globe className="h-4 w-4 shrink-0" />
        )}
        {showLabel && (
          <span className="truncate max-w-[140px]">
            {langInfo?.label?.replace(' — quality may vary', '') || 'Language'}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose Language"
          className="fixed sm:absolute right-4 sm:right-0 top-16 sm:top-11 z-50 w-[290px] max-w-[calc(100vw-2rem)] rounded-2xl border border-ashoka-blue/35 bg-white dark:bg-dark-surface-card shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <Globe className="h-3.5 w-3.5 text-ashoka-deep dark:text-ashoka-blue" />
              <span>{t('common.language')} ({INDIAN_LANGUAGES.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              aria-label={t('common.close')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-2 border-b border-light-outline dark:border-dark-outline">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search language…"
                className="w-full rounded-lg border border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep pl-8 pr-3 py-1.5 text-xs focus:border-ashoka-blue focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 space-y-2">
            {LANGUAGE_GROUPS.map((grp) => {
              const items = filtered.filter((l) => l.group === grp);
              if (!items.length) return null;
              return (
                <div key={grp}>
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-dark-muted-text">
                    {grp}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((l) => {
                      const active = l.code === lang;
                      return (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => {
                            setLang(l.code);
                            setOpen(false);
                            setQuery('');
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                            active
                              ? 'bg-ashoka-deep/10 dark:bg-ashoka-blue/20 text-ashoka-deep dark:text-ashoka-blue font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-dark-surface-muted'
                          }`}
                        >
                          <span className="truncate">{l.label.replace(' — quality may vary', '')}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!filtered.length && (
              <div className="py-4 text-center text-xs text-slate-400">No matching language</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
