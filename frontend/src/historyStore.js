// Dual-mode persistent conversation history helper:
// - Guest users: persisted in browser localStorage (survives refresh & restart)
// - Authenticated users: persisted in backend conversations.json (cross-device & owner-isolated)
// - Automatic idempotent Guest -> Account migration on login/signup (deduped by client_conv_id)

import { api } from './api';

const GUEST_HISTORY_KEY = 'jan_sahayak_guest_history_v1';

function nowIso() {
  return new Date().toISOString();
}

export function generateClientConvId() {
  return `cli_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function autoTitleFromMessages(messages) {
  const firstUser = (messages || []).find((m) => m.role === 'user' && (m.text || '').trim());
  if (!firstUser) return 'New Conversation';
  const clean = firstUser.text.trim().replace(/\s+/g, ' ');
  return clean.length > 52 ? `${clean.slice(0, 52)}…` : clean;
}

function sanitizeLocalMeta(meta = {}) {
  const out = {};
  for (const [k, v] of Object.entries(meta || {})) {
    const kl = k.toLowerCase();
    if (kl.includes('token') || kl.includes('secret') || kl.includes('api_key') || kl.includes('password')) {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function loadGuestHistory() {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestHistory(items) {
  try {
    localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Handle storage quota failure gracefully
  }
}

export function clearGuestHistoryLocal() {
  try {
    localStorage.removeItem(GUEST_HISTORY_KEY);
  } catch {
    // ignore
  }
}

export async function listConversations(isAuthenticated, query = '') {
  if (isAuthenticated) {
    const res = await api.listHistory(query);
    return res.conversations || [];
  }
  let items = loadGuestHistory();
  if (query.trim()) {
    const ql = query.trim().toLowerCase();
    items = items.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(ql) ||
        (c.messages || []).some((m) => (m.text || '').toLowerCase().includes(ql))
    );
  }
  items.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return items.map((c) => ({
    conv_id: c.conv_id,
    client_conv_id: c.client_conv_id,
    title: c.title || 'New Conversation',
    language: c.language || 'hi',
    message_count: (c.messages || []).length,
    preview: ((c.messages || [])[c.messages.length - 1]?.text || '').slice(0, 90),
    created_at: c.created_at,
    updated_at: c.updated_at,
  }));
}

export async function getConversation(isAuthenticated, convId) {
  if (isAuthenticated) {
    return api.getHistoryItem(convId);
  }
  return loadGuestHistory().find((c) => c.conv_id === convId) || null;
}

export async function upsertConversation(isAuthenticated, { clientConvId, title, messages, language = 'hi' }) {
  const safeMessages = (messages || []).map((m) => ({
    role: m.role,
    text: String(m.text || '').slice(0, 6000),
    timestamp: m.timestamp || nowIso(),
    meta: sanitizeLocalMeta(m.meta),
  }));
  const finalTitle = (title && title.trim()) || autoTitleFromMessages(safeMessages);

  if (isAuthenticated) {
    const res = await api.saveHistory({
      client_conv_id: clientConvId,
      title: finalTitle,
      messages: safeMessages,
      language,
    });
    return res.conversation;
  }

  const all = loadGuestHistory();
  const idx = all.findIndex((c) => c.client_conv_id === clientConvId || c.conv_id === clientConvId);
  const now = nowIso();
  let saved;
  if (idx >= 0) {
    saved = {
      ...all[idx],
      title: all[idx].customTitle ? all[idx].title : finalTitle,
      messages: safeMessages,
      language,
      updated_at: now,
    };
    all[idx] = saved;
  } else {
    saved = {
      conv_id: clientConvId,
      client_conv_id: clientConvId,
      title: finalTitle,
      language,
      messages: safeMessages,
      created_at: now,
      updated_at: now,
    };
    all.unshift(saved);
  }
  saveGuestHistory(all);
  return saved;
}

export async function renameConversation(isAuthenticated, convId, newTitle) {
  const clean = (newTitle || '').trim();
  if (!clean) return null;
  if (isAuthenticated) {
    return api.renameHistoryItem(convId, clean);
  }
  const all = loadGuestHistory();
  const idx = all.findIndex((c) => c.conv_id === convId);
  if (idx === -1) return null;
  all[idx] = { ...all[idx], title: clean.slice(0, 80), customTitle: true, updated_at: nowIso() };
  saveGuestHistory(all);
  return all[idx];
}

export async function deleteConversation(isAuthenticated, convId) {
  if (isAuthenticated) {
    return api.deleteHistoryItem(convId);
  }
  const all = loadGuestHistory().filter((c) => c.conv_id !== convId);
  saveGuestHistory(all);
  return { deleted: true };
}

export async function clearAllConversations(isAuthenticated) {
  if (isAuthenticated) {
    return api.clearHistory();
  }
  clearGuestHistoryLocal();
  return { cleared: true };
}

export async function migrateGuestHistoryToAccount() {
  const guestItems = loadGuestHistory().filter((c) => Array.isArray(c.messages) && c.messages.length > 0);
  if (!guestItems.length) return { imported: 0, skipped: 0, total: 0 };
  const payload = guestItems.map((c) => ({
    client_conv_id: c.client_conv_id || c.conv_id,
    title: c.title,
    language: c.language || 'hi',
    messages: c.messages.map((m) => ({
      role: m.role,
      text: String(m.text || '').slice(0, 6000),
      timestamp: m.timestamp || nowIso(),
      meta: sanitizeLocalMeta(m.meta),
    })),
  }));
  const res = await api.migrateHistory(payload);
  // Clear guest cache only after backend confirms migration succeeded!
  if (res && typeof res.imported === 'number') {
    clearGuestHistoryLocal();
  }
  return res;
}
