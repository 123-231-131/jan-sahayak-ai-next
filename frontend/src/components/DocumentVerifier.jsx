import React, { useState } from 'react';
import { FileCheck2, Lock, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import { ProviderBadge } from './ProviderBadge';

export function DocumentVerifier({ scheme, onDocumentChecked }) {
  const [file, setFile] = useState(null);
  const [refName, setRefName] = useState('');
  const [allowExternal, setAllowExternal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleVerify = async () => {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.verifyDocument({
        file,
        referenceName: refName,
        schemeId: scheme?.scheme_id || '',
        allowExternalOcr: allowExternal,
      });
      setResult(res);
      onDocumentChecked?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <FileCheck2 className="h-4 w-4 text-brand-600" />
            Module 5 · Smart Document Consistency Check (Optional)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Use <strong>synthetic sample documents</strong> only. Aadhaar/PAN/phone are masked locally before display or AI parsing.
          </p>
        </div>
        <Lock className="h-4 w-4 text-emerald-600 shrink-0" />
      </div>

      <div className="grid sm:grid-cols-2 gap-2.5">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Document (PNG/JPG/TXT sample)</span>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.txt,.webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="mt-1 block w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-brand-700 hover:file:bg-brand-100"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Reference Applicant Name (Fuzzy Match)</span>
          <input
            type="text"
            placeholder="e.g., Priya Kumari"
            value={refName}
            onChange={(e) => setRefName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-brand-600 focus:outline-none"
          />
        </label>
      </div>

      <label className="flex items-start gap-2 text-[11px] text-slate-600 bg-slate-50 rounded-lg p-2 cursor-pointer">
        <input
          type="checkbox"
          checked={allowExternal}
          onChange={(e) => setAllowExternal(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          Optional: Allow external Gemini Vision / field parsing if local EasyOCR is unavailable. (Disclosed externally; raw uploaded files are deleted immediately after processing.)
        </span>
      </label>

      <button
        type="button"
        disabled={!file || loading}
        onClick={handleVerify}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
      >
        <Upload className="h-3.5 w-3.5" />
        {loading ? 'Checking Document...' : 'Run Consistency Check'}
      </button>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-700">{error}</div>
      )}

      {result && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-slate-900">
              Type: <span className="uppercase">{result.document_type}</span> · Status:{' '}
              <span
                className={
                  result.consistency_status === 'consistent'
                    ? 'text-emerald-700'
                    : result.consistency_status === 'needs_review'
                    ? 'text-amber-700'
                    : 'text-red-700'
                }
              >
                {result.consistency_status}
              </span>
            </div>
            <ProviderBadge meta={result.meta} />
          </div>

          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="rounded bg-emerald-100 text-emerald-800 px-2 py-0.5">
              PII masked: {result.pii_masked_count} item(s)
            </span>
            <span className="rounded bg-slate-200 text-slate-700 px-2 py-0.5">
              {result.verification_disclaimer}
            </span>
          </div>

          {/* Name check */}
          <div
            className={`flex items-start gap-1.5 rounded p-2 ${
              result.name_check.status === 'match'
                ? 'bg-emerald-50 text-emerald-800'
                : result.name_check.status === 'not_applicable'
                ? 'bg-slate-100 text-slate-600'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {result.name_check.status === 'match' ? (
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            )}
            <span>{result.name_check.note}</span>
          </div>

          {/* Fields */}
          <div className="grid sm:grid-cols-2 gap-1.5">
            {result.field_checks.map((fc) => (
              <div key={fc.field_name} className="rounded bg-white border border-slate-200 px-2 py-1">
                <span className="text-slate-500">{fc.field_name}: </span>
                <span className={fc.status === 'missing' ? 'text-red-600 font-medium' : 'font-medium text-slate-900'}>
                  {fc.extracted_value || 'MISSING'}
                </span>
              </div>
            ))}
          </div>

          <div className="text-[11px] text-slate-500">{result.external_processing_disclosure}</div>
        </div>
      )}
    </div>
  );
}
