import React, { useState } from 'react';
import {
  Check,
  Cloud,
  HardDrive,
  History,
  MessageSquarePlus,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

function formatRelative(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function HistorySidebar({
  conversations = [],
  activeConvId = '',
  isAuthenticated = false,
  loading = false,
  searchQuery = '',
  onSearchChange,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
  onClearAll,
}) {
  const { t } = useI18n();
  const [editingId, setEditingId] = useState('');
  const [editTitle, setEditTitle] = useState('');

  const handleRenameSubmit = (convId) => {
    if (editTitle.trim()) onRename(convId, editTitle.trim());
    setEditingId('');
    setEditTitle('');
  };

  const handleClearClick = () => {
    if (!conversations.length) return;
    if (window.confirm(t('history.clearConfirm'))) {
      onClearAll();
    }
  };

  return (
    <aside className="rounded-2xl border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-card/85 p-3.5 space-y-3 h-fit">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <History className="h-4 w-4 text-ashoka-deep dark:text-ashoka-blue shrink-0" />
          <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">{t('history.title')}</h3>
        </div>
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1 rounded-lg bg-brand-600 dark:bg-ashoka-blue px-2.5 py-1 text-[10px] font-bold text-white dark:text-dark-surface-deep hover:opacity-90 shrink-0"
        >
          <MessageSquarePlus className="h-3 w-3" />
          {t('history.newChat')}
        </button>
      </div>

      {/* Storage mode honesty badge */}
      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-dark-muted-text px-1">
        {isAuthenticated ? (
          <>
            <Cloud className="h-3 w-3 text-india-green" />
            <span>{t('history.cloudStorage')}</span>
          </>
        ) : (
          <>
            <HardDrive className="h-3 w-3 text-amber-warn" />
            <span>{t('history.guestStorage')}</span>
          </>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
        <input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('history.searchPlaceholder')}
          className="w-full rounded-lg border border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep pl-8 pr-3 py-1.5 text-[11px] focus:border-ashoka-blue focus:outline-none"
        />
      </div>

      {/* List */}
      <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-0.5">
        {loading && (
          <div className="text-[11px] text-slate-500 text-center py-4">{t('common.loading')}</div>
        )}

        {!loading && conversations.length === 0 && (
          <div className="text-[11px] text-slate-500 dark:text-dark-muted-text text-center py-6 px-2 border border-dashed border-slate-200 dark:border-dark-outline rounded-xl">
            {t('history.empty')}
          </div>
        )}

        {conversations.map((c) => {
          const active = c.conv_id === activeConvId || c.client_conv_id === activeConvId;
          const isEditing = editingId === c.conv_id;
          return (
            <div
              key={c.conv_id}
              className={`rounded-xl border p-2.5 transition ${
                active
                  ? 'border-ashoka-blue/60 bg-ashoka-deep/10 dark:bg-ashoka-blue/15'
                  : 'border-light-outline dark:border-dark-outline bg-slate-50/70 dark:bg-dark-surface-deep/50 hover:border-ashoka-blue/40'
              }`}
            >
              {isEditing ? (
                <div className="flex items-center gap-1">
                  <input
                    autoFocus
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSubmit(c.conv_id);
                      if (e.key === 'Escape') setEditingId('');
                    }}
                    className="flex-1 min-w-0 rounded border border-ashoka-blue px-1.5 py-0.5 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleRenameSubmit(c.conv_id)}
                    className="p-1 text-india-green"
                    title={t('history.save')}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId('')}
                    className="p-1 text-slate-400"
                    title={t('common.close')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(c.conv_id)}
                  className="w-full text-left space-y-0.5"
                >
                  <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                    {c.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[9px] text-slate-500 dark:text-dark-muted-text">
                    <span>
                      {c.message_count} {t('history.messages')}
                    </span>
                    <span>{formatRelative(c.updated_at)}</span>
                  </div>
                </button>
              )}

              {!isEditing && (
                <div className="flex items-center justify-end gap-1 mt-1 pt-1 border-t border-slate-200/70 dark:border-dark-outline/60">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.conv_id);
                      setEditTitle(c.title);
                    }}
                    className="p-1 rounded text-slate-500 hover:text-ashoka-deep dark:hover:text-ashoka-blue"
                    title={t('history.rename')}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(c.conv_id)}
                    className="p-1 rounded text-slate-500 hover:text-red-600"
                    title={t('history.delete')}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {conversations.length > 0 && (
        <button
          type="button"
          onClick={handleClearClick}
          className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 dark:border-red-500/35 bg-red-50/70 dark:bg-red-900/20 py-1.5 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:opacity-90"
        >
          <Trash2 className="h-3 w-3" />
          {t('history.clearAll')}
        </button>
      )}
    </aside>
  );
}
