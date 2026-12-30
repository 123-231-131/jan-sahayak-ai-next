import React from 'react';

export function ProviderBadge({ meta }) {
  if (!meta) return null;
  const isFallback = meta.is_fallback;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium border ${
        isFallback
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
      }`}
      title={meta.fallback_reason || meta.demo_label || meta.provider}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isFallback ? 'bg-amber-500' : 'bg-emerald-500'}`} />
      {meta.provider}
      {isFallback ? ' (fallback)' : ''}
      {meta.latency_ms ? ` · ${meta.latency_ms}ms` : ''}
    </span>
  );
}
