import React, { useEffect, useState } from 'react';
import {
  Search,
  ExternalLink,
  Clock,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  X,
  FileCheck2,
  ListChecks,
  CheckCircle2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, playTtsResponse, stopTts } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { ProviderBadge } from './ProviderBadge';

export function SchemesTracker({ refreshKey }) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [total, setTotal] = useState(0);
  const [totalKb, setTotalKb] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [categories, setCategories] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [explainLang, setExplainLang] = useState('hi');
  const [explainResult, setExplainResult] = useState(null);
  const [explaining, setExplaining] = useState(false);
  const [aiSearchGuide, setAiSearchGuide] = useState(null);
  const [aiSearching, setAiSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apps, setApps] = useState([]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    setLoading(true);
    setAiSearchGuide(null);
    api
      .schemes({ q: debouncedQuery, category, level, page, pageSize })
      .then((d) => {
        const list = d.schemes || [];
        setSchemes(list);
        setTotal(d.count || 0);
        setTotalKb(d.total_kb_schemes || d.count || 0);
        setTotalPages(d.total_pages || 1);
        if (d.categories?.length) setCategories(d.categories);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [debouncedQuery, category, level, page, pageSize]);

  useEffect(() => {
    api.listApplications().then((d) => setApps(d.applications || [])).catch(() => {});
  }, [refreshKey]);

  const openDetails = async (schemeId) => {
    setExplainResult(null);
    try {
      const full = await api.schemeDetail(schemeId);
      setSelected(full);
    } catch {
      // ignore
    }
  };

  const runGeminiExplain = async () => {
    if (!selected) return;
    setExplaining(true);
    try {
      const res = await api.explainScheme(selected.scheme_id, explainLang);
      setExplainResult(res);
    } catch (e) {
      setExplainResult({ explanation: `Error: ${e.message}`, meta: { provider: 'error', is_fallback: true } });
    } finally {
      setExplaining(false);
    }
  };

  const askGeminiUnlisted = async () => {
    const q = query.trim();
    if (!q) return;
    setAiSearching(true);
    try {
      const res = await api.registrationGuide({ query: q, type_filter: 'government', language: explainLang });
      setAiSearchGuide(res);
    } catch (e) {
      setAiSearchGuide({ title: q, eligibility_summary: e.message, required_documents: [], step_by_step_process: [], meta: { provider: 'error', is_fallback: true } });
    } finally {
      setAiSearching(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategory('');
    setLevel('');
    setPage(1);
    setAiSearchGuide(null);
  };

  return (
    <div className="space-y-6">
      {/* Schemes KB Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-sky-400/20 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
              Government Schemes Knowledge Base
              <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-0.5 text-xs font-extrabold">
                {totalKb.toLocaleString()} Schemes Indexed
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All <strong>3,397 unique schemes</strong> from <code>updated_data.csv</code> + <strong>6 curated flagship schemes</strong> — click ANY card to view full details & Gemini AI step-by-step guide in 32 languages!
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any of 3,403 schemes..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={level}
            onChange={(e) => {
              setLevel(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">All Levels (Central + State)</option>
            <option value="Central">Central Government (541+)</option>
            <option value="State">State Government (2,856+)</option>
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs max-w-[240px]"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            title="Schemes per page"
          >
            <option value={24}>24 / page</option>
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
          </select>

          {(query || category || level) && (
            <button
              onClick={clearFilters}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Clear
            </button>
          )}

          <span className="ml-auto text-[11px] text-slate-500">
            Showing <strong>{schemes.length}</strong> of <strong>{total.toLocaleString()}</strong> (Page {page}/{totalPages})
          </span>
        </div>
      </div>

      {/* Scheme Cards Grid */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Searching all {totalKb.toLocaleString()} schemes...
        </div>
      ) : schemes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <div className="text-xs text-slate-500">
            No exact match in the local 3,403-scheme CSV for <strong>"{query}"</strong>.
          </div>
          {query.trim() && (
            <button
              onClick={askGeminiUnlisted}
              disabled={aiSearching}
              className="cta-voice-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiSearching ? 'Asking Gemini...' : `Ask Gemini AI About "${query}"`}
            </button>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {schemes.map((s) => (
            <div
              key={s.scheme_id}
              onClick={() => openDetails(s.scheme_id)}
              className="glass-service-card cursor-pointer rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-block rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-semibold truncate max-w-[170px]">
                    {s.category}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                    {s.level || 'Central/State'}
                  </span>
                </div>
                <h3 className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">{s.name}</h3>
                <p className="text-[11px] text-slate-600 line-clamp-3">{s.summary}</p>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                <span className="text-brand-600 font-semibold">Open details & AI guide →</span>
                {s.source !== 'updated_data_csv' && (
                  <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[9px] font-bold">
                    FLAGSHIP
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Gemini Fallback Guide for Unlisted Schemes */}
      {aiSearchGuide && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">{aiSearchGuide.title}</h3>
            <ProviderBadge meta={aiSearchGuide.meta} />
          </div>
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
            AI General Guidance (not from local 3,403-scheme CSV) — verify latest details on official government portal.
          </div>
          <p className="text-slate-700">{aiSearchGuide.eligibility_summary}</p>
          {aiSearchGuide.required_documents?.length > 0 && (
            <ul className="list-disc pl-5 text-slate-600 space-y-0.5">
              {aiSearchGuide.required_documents.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
          {aiSearchGuide.step_by_step_process?.length > 0 && (
            <ol className="list-decimal pl-5 text-slate-700 space-y-0.5">
              {aiSearchGuide.step_by_step_process.map((st, i) => <li key={i}>{st}</li>)}
            </ol>
          )}
        </div>
      )}

      {/* Pagination with Jump-to-Page */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <span className="text-xs font-semibold text-slate-600">
            Page {page} of {totalPages}
          </span>
          <input
            type="number"
            min={1}
            max={totalPages}
            value={page}
            onChange={(e) => {
              const v = Math.max(1, Math.min(totalPages, Number(e.target.value) || 1));
              setPage(v);
            }}
            className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-xs"
            title="Jump to page"
          />
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Full Scheme Detail Modal + Gemini AI Explainer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-sky-400/30 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap gap-1.5 mb-1">
                  <span className="rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-bold">
                    {selected.category}
                  </span>
                  <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-[10px] font-semibold">
                    {selected.level || 'Govt'}
                  </span>
                </div>
                <h2 className="text-lg font-extrabold text-slate-900">{selected.name}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Gemini AI Simplify / Solve Bar */}
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-brand-700">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Explain & Step-by-Step Guide via Gemini AI
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={explainLang}
                  onChange={(e) => setExplainLang(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs max-w-[170px]"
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
                <button
                  onClick={runGeminiExplain}
                  disabled={explaining}
                  className="cta-voice-btn rounded-lg px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {explaining ? 'Generating...' : 'Explain Simply'}
                </button>
              </div>
            </div>

            {explainResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <ProviderBadge meta={explainResult.meta} />
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => playTtsResponse(null, explainResult.explanation, explainLang)}
                      className="rounded border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1"
                    >
                      <Volume2 className="h-3.5 w-3.5" /> Listen
                    </button>
                    <button
                      onClick={stopTts}
                      className="rounded border border-slate-200 bg-white p-1 text-slate-600"
                    >
                      <VolumeX className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="whitespace-pre-wrap text-slate-900 leading-relaxed">
                  {explainResult.explanation}
                </div>
              </div>
            )}

            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
              {selected.details_full || selected.summary}
            </p>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs space-y-1">
              <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Benefits
              </div>
              <p className="text-emerald-900 whitespace-pre-wrap">
                {selected.benefits_full || selected.benefits}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ListChecks className="h-4 w-4 text-brand-600" /> Eligibility
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {(selected.eligibility_criteria || []).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <FileCheck2 className="h-4 w-4 text-amber-500" /> Required Documents
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                  {(selected.required_documents || []).map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-slate-900">Application Process</div>
              <ol className="list-decimal pl-5 space-y-1 text-slate-700">
                {(selected.application_steps || []).map((st, i) => (
                  <li key={i}>{st}</li>
                ))}
              </ol>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
              <a
                href={selected.official_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> {selected.official_url}
              </a>
              <span className="text-[10px] text-amber-700">
                Verify latest rules, deadlines & amounts on the official portal.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Simulated Application Tracker */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand-600" /> Demo Application Tracker (Module 6)
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
            <AlertTriangle className="h-3 w-3" /> DEMO SUBMISSION — NOT SUBMITTED TO GOVERNMENT PORTAL
          </span>
        </div>

        {apps.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
            No simulated applications saved yet. Run a scheme query in AI Assistant and click “Prefill Demo Application & Export PDF”.
          </div>
        ) : (
          <div className="space-y-3">
            {apps.map((app) => (
              <div key={app.tracking_id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-brand-700">{app.tracking_id}</span>
                    <span className="mx-2 text-slate-300">|</span>
                    <span className="font-semibold text-slate-900">{app.data.scheme_name}</span>
                  </div>
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 font-semibold text-[11px]">
                    {app.status}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  Applicant: <strong>{app.data.applicant_name}</strong> · {app.data.district}, {app.data.state} ·
                  Aadhaar: <span className="font-mono">{app.data.aadhaar_masked || 'Not provided'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
