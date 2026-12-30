import React, { useEffect, useState } from 'react';
import {
  Search,
  Building2,
  Briefcase,
  FileCheck2,
  ExternalLink,
  Volume2,
  VolumeX,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  ListChecks,
  Clock,
} from 'lucide-react';
import { api, playTtsResponse, stopTts } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { ProviderBadge } from './ProviderBadge';

export function RegistrationsView({ uiLang }) {
  const isHi = uiLang === 'hi';
  const [typeFilter, setTypeFilter] = useState('all'); // all | government | private
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [outLang, setOutLang] = useState(uiLang === 'hi' ? 'hi' : 'en');
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [guide, setGuide] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .registrationsCatalog(typeFilter, category, search)
      .then((d) => {
        setCategories(d.categories || []);
        setItems(d.items || []);
      })
      .catch(() => {});
  }, [typeFilter, category, search]);

  const fetchGuide = async (queryText) => {
    const q = (queryText ?? search).trim();
    if (!q) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.registrationGuide({
        query: q,
        type_filter: typeFilter,
        language: outLang,
      });
      setGuide(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const speakGuide = () => {
    if (!guide) return;
    const summary = `${guide.title}. ${guide.eligibility_summary}. Steps: ${guide.step_by_step_process.slice(0, 4).join('. ')}`;
    playTtsResponse(null, summary, outLang);
  };

  return (
    <div className="space-y-5">
      {/* Search Header Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-sky-400/20 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              {isHi
                ? 'सभी सरकारी व प्राइवेट पंजीकरण प्रक्रियाएँ (All-India Guide)'
                : 'All Government & Private Registration Processes'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isHi
                ? 'PAN, Aadhaar, Passport, GST, Driving License, Birth/Income Certificate, Bank Account, Insurance, Electricity, Job Portal — कोई भी प्रक्रिया अपनी भाषा में जानें!'
                : 'Powered by Gemini AI — search ANY Indian government or private registration process in 32 languages.'}
            </p>
          </div>
          <select
            value={outLang}
            onChange={(e) => setOutLang(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs max-w-[200px]"
            title="Guide output language"
          >
            {LANGUAGE_GROUPS.map((grp) => (
              <optgroup key={grp} label={grp}>
                {INDIAN_LANGUAGES.filter((l) => l.group === grp).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label.replace(' — quality may vary', '')}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Custom Gemini Query Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchGuide(search);
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isHi
                  ? 'कोई भी पंजीकरण खोजें (जैसे: GST Registration, Driving License, Demat, Passport)...'
                  : 'Ask ANY registration process (e.g., GST, Passport, Driving License, Demat, Birth Cert)...'
              }
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !search.trim()}
            className="cta-voice-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loading ? (isHi ? 'बन रहा है...' : 'Generating...') : isHi ? 'पूरी प्रक्रिया देखें' : 'Get Full Process'}
          </button>
        </form>

        {/* Type Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'all', label: isHi ? 'सभी (Govt + Private)' : 'All (Govt + Private)' },
            { id: 'government', label: isHi ? 'सरकारी (Government)' : 'Government', icon: Building2 },
            { id: 'private', label: isHi ? 'प्राइवेट (Private / Utility)' : 'Private / Banking', icon: Briefcase },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTypeFilter(t.id)}
              className={`rounded-full px-3 py-1 font-semibold border transition ${
                typeFilter === t.id
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-brand-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <button
            onClick={() => setCategory('')}
            className={`rounded-full px-2.5 py-1 border ${
              category === '' ? 'bg-amber-500 text-white border-amber-500 font-semibold' : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {isHi ? 'सभी श्रेणियाँ' : 'All Categories'}
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat === category ? '' : cat)}
              className={`rounded-full px-2.5 py-1 border ${
                category === cat ? 'bg-amber-500 text-white border-amber-500 font-semibold' : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-amber-400'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">{error}</div>
        )}
      </div>

      {/* Live Gemini Registration Guide Result */}
      {guide && (
        <div className="rounded-2xl border border-brand-200 bg-white p-5 shadow-lg space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="rounded-full bg-brand-50 border border-brand-200 text-brand-700 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                  {guide.type}
                </span>
                <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[10px] font-semibold">
                  {guide.category}
                </span>
                <ProviderBadge meta={guide.meta} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-900">{guide.title}</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={speakGuide}
                className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700"
              >
                <Volume2 className="h-3.5 w-3.5" /> {isHi ? 'सुनें' : 'Listen'}
              </button>
              <button
                onClick={stopTts}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-600"
              >
                <VolumeX className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Honest AI Guidance Notice */}
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{guide.honest_label}</span>
          </div>

          <div className="grid md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {isHi ? 'पात्रता / कौन आवेदन कर सकता है' : 'Eligibility Summary'}
              </div>
              <p className="text-slate-600 leading-relaxed">{guide.eligibility_summary}</p>
              <div className="flex items-center gap-1.5 pt-1 text-slate-700 font-semibold">
                <Clock className="h-3.5 w-3.5 text-sky-500" />
                {guide.typical_fees_and_time}
              </div>
              {guide.official_portal_url && guide.official_portal_url !== 'TO_VERIFY' ? (
                <a
                  href={guide.official_portal_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-brand-600 font-semibold hover:underline pt-1"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> {guide.official_portal_url}
                </a>
              ) : (
                <div className="text-[11px] text-amber-700 font-medium">
                  Official URL: TO_VERIFY (search verified .gov.in / official domain directly)
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <FileCheck2 className="h-4 w-4 text-brand-600" />
                {isHi ? 'आवश्यक दस्तावेज़' : 'Required Documents'}
              </div>
              <ul className="space-y-1 text-slate-600 list-disc pl-4">
                {guide.required_documents.map((doc, idx) => (
                  <li key={idx}>{doc}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Step-by-Step Process */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-xs">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ListChecks className="h-4 w-4 text-indigo-500" />
              {isHi ? 'स्टेप-बाय-स्टेप पूरी प्रक्रिया' : 'Step-by-Step Registration Process'}
            </div>
            <ol className="space-y-2">
              {guide.step_by_step_process.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="h-5 w-5 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="text-slate-700 leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {guide.common_mistakes?.length > 0 && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs space-y-1">
              <div className="font-bold text-red-700">
                {isHi ? 'ध्यान रखने योग्य बातें / आम गलतियाँ' : 'Common Mistakes to Avoid'}
              </div>
              <ul className="list-disc pl-4 text-red-700 space-y-0.5">
                {guide.common_mistakes.map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Quick-Pick Registration Catalog Grid */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900">
          {isHi ? `लोकप्रिय पंजीकरण (${items.length})` : `Popular Registration Processes (${items.length})`}
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setSearch(item.title);
                fetchGuide(item.title);
              }}
              className="glass-service-card rounded-xl border border-slate-200 bg-white p-3.5 text-left space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-slate-500">{item.category}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    item.type === 'government'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : item.type === 'private'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-brand-50 text-brand-700 border border-brand-200'
                  }`}
                >
                  {item.type}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-900 leading-snug">{item.title}</div>
              <div className="text-[10px] text-brand-600 font-semibold">
                {isHi ? 'पूरी प्रक्रिया देखें →' : 'View full steps →'}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
