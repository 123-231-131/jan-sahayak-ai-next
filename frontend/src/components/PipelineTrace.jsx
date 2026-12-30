import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldCheck } from 'lucide-react';
import { ProviderBadge } from './ProviderBadge';

export function PipelineTrace({ result }) {
  if (!result) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
        Ask a question or use a demo preset to inspect the live Module 1 → 3 → 2 → 4 → conditional 5/6 trace.
      </div>
    );
  }

  const { module1, module3, module2, module4, conditional_triggers } = result;
  const isUncertain = module1.dialect.status === 'uncertain';

  return (
    <div className="space-y-3">
      {/* Module 1 */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-brand-700">
            Module 1 · Voice, Language & Dialect ID
          </h4>
          <ProviderBadge meta={module1.language.meta} />
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="text-slate-500">Language (Separate from Dialect)</div>
            <div className="font-semibold text-slate-900">
              {module1.language.detected_language}
              {module1.language.is_code_mixed && (
                <span className="ml-1 text-[10px] rounded bg-indigo-100 text-indigo-700 px-1.5 py-0.5">
                  code-mixed
                </span>
              )}
            </div>
          </div>
          <div className={`rounded-lg p-2 ${isUncertain ? 'bg-amber-50 border border-amber-200' : 'bg-slate-50'}`}>
            <div className="text-slate-500">Dialect Prediction</div>
            <div className="flex items-center gap-1 font-semibold text-slate-900">
              {isUncertain ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {module1.dialect.predicted_dialect} ({Math.round(module1.dialect.confidence * 100)}%)
            </div>
            <div className="text-[10px] text-slate-500">
              Top-2 margin: {Math.round(module1.dialect.top2_margin * 100)}%
              {module1.dialect.gemini_evidence_used ? ' · Lexical + Gemini Fused' : ' · Lexical'}
            </div>
          </div>
        </div>
        {isUncertain && (
          <p className="mt-2 text-[11px] text-amber-800 bg-amber-50 rounded p-2">
            {module1.dialect.user_message}
          </p>
        )}
      </div>

      {/* Module 3 */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700">
            Module 3 · Code-Mixed & Dialect NLP
          </h4>
          <ProviderBadge meta={module3.meta} />
        </div>
        <div className="text-xs space-y-1.5">
          <div>
            <span className="text-slate-500">Original: </span>
            <span className="font-medium text-slate-900">{module3.original_utterance}</span>
          </div>
          <div>
            <span className="text-slate-500">Normalized Hindi: </span>
            <span className="text-slate-800">{module3.normalized_hindi}</span>
          </div>
          {module3.normalized_english && (
            <div>
              <span className="text-slate-500">Meaning (EN): </span>
              <span className="text-slate-800">{module3.normalized_english}</span>
            </div>
          )}
          {module3.code_mixed_tokens?.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {module3.code_mixed_tokens.slice(0, 18).map((t, i) => (
                <span
                  key={i}
                  className={`rounded border px-1.5 py-0.5 text-[10px] ${
                    t.tag === 'regional'
                      ? 'bg-orange-50 text-orange-800 border-orange-200'
                      : t.tag === 'en'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : t.tag === 'num'
                      ? 'bg-purple-50 text-purple-800 border-purple-200'
                      : t.tag === 'hi'
                      ? 'bg-brand-50 text-brand-700 border-brand-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  {t.token} <span className="opacity-60">({t.tag})</span>
                </span>
              ))}
            </div>
          )}
        {module3.regional_markers_found?.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {module3.regional_markers_found.map((m, i) => (
              <span key={i} className="rounded bg-orange-50 border border-orange-200 px-1.5 py-0.5 text-[10px] text-orange-800">
                {m.token} → {m.normalized} ({m.dialect})
              </span>
            ))}
          </div>
        )}
        {module3.normalized_numbers?.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {module3.normalized_numbers.map((n, i) => (
              <span key={i} className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-[10px] text-purple-800">
                Number: {n.original} → {n.value}
              </span>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Module 2 */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Module 2 · Intent Detection (Pydantic Validated)
          </h4>
          <ProviderBadge meta={module2.meta} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded bg-slate-50 p-2">
            <div className="text-slate-500">Intent</div>
            <div className="font-semibold break-all">{module2.intent}</div>
          </div>
          <div className="rounded bg-slate-50 p-2">
            <div className="text-slate-500">Category</div>
            <div className="font-semibold">{module2.category}</div>
          </div>
          <div className="rounded bg-slate-50 p-2">
            <div className="text-slate-500">Action</div>
            <div className="font-semibold break-all">{module2.required_action}</div>
          </div>
        </div>
        {Object.keys(module2.extracted_entities || {}).length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {Object.entries(module2.extracted_entities).map(([k, v]) => (
              <span key={k} className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] text-emerald-800">
                {k}: {String(v)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Module 4 & Conditional Triggers */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Module 4 · Verified RAG & Conditional Next Steps
          </h4>
          <span className="text-[11px] font-medium text-slate-500">
            {module4.info_available ? `${module4.matched_schemes.length} match(es)` : 'No KB match'}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${
              conditional_triggers?.module5_document_verification_recommended
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            M5 Docs: {conditional_triggers?.module5_document_verification_recommended ? 'Recommended' : 'Skipped'}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${
              conditional_triggers?.module6_application_automation_available
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
          >
            <HelpCircle className="h-3 w-3" />
            M6 Prefill/PDF: {conditional_triggers?.module6_application_automation_available ? 'Available' : 'Not Applicable'}
          </span>
        </div>
      </div>
      {/* Agent Action Log (Pillar 4 Tool Planner) */}
      {result.agent_action_log?.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-700">
              AI Agent Action Log
            </h4>
            <span className="text-[10px] text-slate-500">
              Transcript: {result.transcript_source}
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            {result.agent_action_log.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2 rounded bg-slate-50 px-2 py-1.5">
                <span
                  className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                    item.status === 'completed'
                      ? 'bg-emerald-500'
                      : item.status === 'awaiting_user'
                      ? 'bg-amber-500'
                      : 'bg-blue-500'
                  }`}
                />
                <div>
                  <span className="font-mono font-semibold text-slate-800">{item.tool}</span>:{' '}
                  <span className="text-slate-600">{item.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
