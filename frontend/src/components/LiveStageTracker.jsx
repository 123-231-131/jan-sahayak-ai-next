import React from 'react';
import { CheckCircle2, Loader2, ShieldAlert, SkipForward, XCircle, X } from 'lucide-react';

export function LiveStageTracker({ stages = [], active = false, onCancel, llmProvider = '' }) {
  if (!stages.length && !active) return null;

  return (
    <div className="rounded-xl border border-light-outline dark:border-dark-outline bg-slate-50/90 dark:bg-dark-surface-deep/85 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {active ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-ashoka-deep dark:text-ashoka-blue" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-india-green-deep dark:text-india-green" />
          )}
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            {active ? 'Live Pipeline Processing (SSE)' : 'Pipeline Stages (Real Execution)'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {llmProvider && llmProvider !== 'none' && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border font-mono ${
                llmProvider.startsWith('groq:')
                  ? 'bg-amber-warn/15 text-amber-800 dark:text-amber-warn border-amber-warn/40'
                  : 'bg-india-green-deep/10 dark:bg-india-green/15 text-india-green-deep dark:text-india-green border-india-green-deep/30 dark:border-india-green/30'
              }`}
            >
              LLM: {llmProvider.split(':')[0].toUpperCase()}
            </span>
          )}
          {active && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-900/25 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:opacity-90"
            >
              <X className="h-3 w-3" /> Cancel
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-1.5">
        {stages.map((st) => {
          const isDone = st.status === 'done';
          const isRun = st.status === 'running';
          const isSkip = st.status === 'skipped';
          const isBlock = st.status === 'blocked';
          const isErr = st.status === 'error';

          return (
            <div
              key={st.id}
              className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                isRun
                  ? 'border-ashoka-blue/50 bg-ashoka-deep/10 dark:bg-ashoka-blue/15 text-slate-900 dark:text-white'
                  : isBlock || isErr
                  ? 'border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200'
                  : isSkip
                  ? 'border-slate-200 dark:border-slate-700/60 bg-white/50 dark:bg-dark-surface-card/40 text-slate-500 dark:text-slate-400'
                  : 'border-india-green-deep/20 dark:border-india-green/25 bg-white dark:bg-dark-surface-card/75 text-slate-800 dark:text-slate-100'
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isRun && <Loader2 className="h-3.5 w-3.5 animate-spin text-ashoka-deep dark:text-ashoka-blue" />}
                {isDone && <CheckCircle2 className="h-3.5 w-3.5 text-india-green-deep dark:text-india-green" />}
                {isSkip && <SkipForward className="h-3.5 w-3.5 text-slate-400" />}
                {isBlock && <ShieldAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />}
                {isErr && <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{st.label}</span>
                  {typeof st.elapsed_ms === 'number' && st.elapsed_ms > 0 && (
                    <span className="font-mono text-[9px] text-slate-500 dark:text-slate-400 shrink-0">
                      {Math.round(st.elapsed_ms)}ms
                    </span>
                  )}
                </div>
                {st.detail && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {st.detail}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
