import React, { useState } from 'react';
import { Download, Send, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../api';

export function ApplicationModal({ scheme, initialEntities = {}, checkedDocs = [], onClose, onSubmitted }) {
  const [form, setForm] = useState({
    scheme_id: scheme.scheme_id,
    scheme_name: scheme.name,
    applicant_name: checkedDocs[0]?.extracted_fields_masked?.name || '',
    beneficiary_name: '',
    guardian_name: '',
    state: initialEntities?.state || '',
    district: '',
    annual_income_inr:
      initialEntities?.income_inr ??
      checkedDocs.find((d) => d.extracted_fields_masked?.annual_income_inr)?.extracted_fields_masked
        ?.annual_income_inr ??
      '',
    category: '',
    phone_masked: '',
    aadhaar_masked:
      checkedDocs.find((d) => d.extracted_fields_masked?.aadhaar_masked)?.extracted_fields_masked
        ?.aadhaar_masked || '',
    bank_account_masked: '',
    documents_checked: checkedDocs.map((d) => d.document_type),
    citizen_confirmed: false,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const normalizedPayload = () => ({
    ...form,
    annual_income_inr: form.annual_income_inr === '' ? null : Number(form.annual_income_inr),
  });

  const handlePdf = async () => {
    setBusy(true);
    setErr('');
    try {
      await api.downloadPdf(normalizedPayload(), submittedRecord?.tracking_id || null);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const rec = await api.submitDemoApplication(normalizedPayload());
      setSubmittedRecord(rec);
      onSubmitted?.(rec);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200">
        <div className="bg-red-700 text-white px-4 py-2 text-xs font-bold tracking-wide text-center flex items-center justify-center gap-2">
          <AlertTriangle className="h-4 w-4" />
          DEMO SUBMISSION — NOT SUBMITTED TO GOVERNMENT PORTAL
        </div>

        <div className="p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Module 6 · Review & Generate Demo Application</h2>
              <p className="text-xs text-slate-500">
                {scheme.name} · Official portal:{' '}
                <a href={scheme.official_url} target="_blank" rel="noreferrer" className="text-brand-600 underline">
                  {scheme.official_url}
                </a>
              </p>
            </div>
            <button onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>

          {submittedRecord ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  Demo Application Saved Locally
                </div>
                <p className="text-xs mt-1">
                  Tracking ID: <strong className="font-mono">{submittedRecord.tracking_id}</strong> (Simulated only — no government portal received this data.)
                </p>
              </div>
              <div className="space-y-2">
                {submittedRecord.timeline.map((ev, idx) => (
                  <div key={idx} className="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-xs">
                    <span
                      className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                        ev.status === 'completed'
                          ? 'bg-emerald-500'
                          : ev.status === 'in_progress'
                          ? 'bg-amber-500'
                          : 'bg-slate-300'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-slate-900">{ev.stage}</div>
                      <div className="text-slate-500">{ev.timestamp} · {ev.note}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handlePdf}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Download className="h-4 w-4" /> Download ReportLab PDF
                </button>
                <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-medium text-slate-700">Applicant Name *</span>
                  <input
                    required
                    value={form.applicant_name}
                    onChange={(e) => setForm({ ...form, applicant_name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    placeholder="Full name"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Beneficiary Name</span>
                  <input
                    value={form.beneficiary_name}
                    onChange={(e) => setForm({ ...form, beneficiary_name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    placeholder="Optional"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">State *</span>
                  <input
                    required
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder="e.g., Uttar Pradesh"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">District *</span>
                  <input
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder="e.g., Lucknow"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Annual Family Income (INR)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.annual_income_inr}
                    onChange={(e) => setForm({ ...form, annual_income_inr: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    placeholder="e.g., 180000"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Aadhaar (auto-masked on save)</span>
                  <input
                    value={form.aadhaar_masked}
                    onChange={(e) => setForm({ ...form, aadhaar_masked: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    placeholder="Synthetic e.g. XXXX-XXXX-1234"
                  />
                </label>
              </div>

              <label className="flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-200 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.citizen_confirmed}
                  onChange={(e) => setForm({ ...form, citizen_confirmed: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  I have reviewed/corrected all extracted fields and understand this is a <strong>simulated demo submission</strong> only — not submitted to any government portal.
                </span>
              </label>

              {err && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-red-700">{err}</div>}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="submit"
                  disabled={busy || !form.citizen_confirmed}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Save Demo Submission
                </button>
                <button
                  type="button"
                  onClick={handlePdf}
                  disabled={busy || !form.applicant_name}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-600 px-4 py-2 font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" /> Export Draft PDF
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
