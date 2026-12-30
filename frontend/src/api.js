// Locally uses Vite proxy ('/api' -> http://127.0.0.1:8000).
// In production (Vercel), set VITE_API_URL=https://your-backend.onrender.com
const API_BASE = `${(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')}/api`;

let unauthorizedHandler = null;
export function onUnauthorized(cb) {
  unauthorizedHandler = cb;
}

export function getAuthToken() {
  return localStorage.getItem('jan_sahayak_token') || '';
}

export function setAuthToken(token) {
  if (token) localStorage.setItem('jan_sahayak_token', token);
  else localStorage.removeItem('jan_sahayak_token');
}

const GUEST_SESSION_KEY = 'jan_sahayak_guest_session_id';

export function getGuestSessionId() {
  return localStorage.getItem(GUEST_SESSION_KEY) || '';
}

export function setGuestSessionId(id) {
  if (id) localStorage.setItem(GUEST_SESSION_KEY, id);
  else localStorage.removeItem(GUEST_SESSION_KEY);
}

function authHeaders(extra = {}) {
  const token = getAuthToken();
  if (token) return { ...extra, Authorization: `Bearer ${token}` };
  const guestId = getGuestSessionId();
  if (guestId) return { ...extra, 'X-Guest-Session': guestId };
  return { ...extra };
}

async function handleJson(res) {
  if (res.status === 401 && unauthorizedHandler) {
    setAuthToken('');
    unauthorizedHandler();
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = data.detail || msg;
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  health: () => fetch(`${API_BASE}/health`).then(handleJson),
  register: (payload) =>
    fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(async (res) => {
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || `Registration failed (${res.status})`);
      }
      return res.json();
    }),
  login: (payload) =>
    fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(async (res) => {
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || `Login failed (${res.status})`);
      }
      return res.json();
    }),
  me: () =>
    fetch(`${API_BASE}/auth/me`, {
      headers: authHeaders(),
    }).then(handleJson),
  logout: () =>
    fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: authHeaders(),
    }).then(handleJson),

  createGuestSession: () =>
    fetch(`${API_BASE}/guest/session`, { method: 'POST' }).then(handleJson),

  updateLanguagePreference: (preferred_language) =>
    fetch(`${API_BASE}/auth/language`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ preferred_language }),
    }).then(handleJson),

  translateUiStrings: (target_language, strings) =>
    fetch(`${API_BASE}/i18n/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_language, strings }),
    }).then(handleJson),

  listHistory: (q = '') => {
    const params = q ? `?q=${encodeURIComponent(q)}` : '';
    return fetch(`${API_BASE}/history${params}`, { headers: authHeaders() }).then(handleJson);
  },
  getHistoryItem: (convId) =>
    fetch(`${API_BASE}/history/${encodeURIComponent(convId)}`, { headers: authHeaders() }).then(handleJson),
  saveHistory: (payload) =>
    fetch(`${API_BASE}/history`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }).then(handleJson),
  renameHistoryItem: (convId, title) =>
    fetch(`${API_BASE}/history/${encodeURIComponent(convId)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ title }),
    }).then(handleJson),
  deleteHistoryItem: (convId) =>
    fetch(`${API_BASE}/history/${encodeURIComponent(convId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    }).then(handleJson),
  clearHistory: () =>
    fetch(`${API_BASE}/history`, {
      method: 'DELETE',
      headers: authHeaders(),
    }).then(handleJson),
  migrateHistory: (conversations) =>
    fetch(`${API_BASE}/history/migrate`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ conversations }),
    }).then(handleJson),

  eligibilityStates: () =>
    fetch(`${API_BASE}/eligibility/states`).then(handleJson),
  parseEligibilityProfile: (text, language = 'hi') =>
    fetch(`${API_BASE}/eligibility/parse-profile`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ text, language }),
    }).then(handleJson),
  matchEligibility: (profile) =>
    fetch(`${API_BASE}/eligibility/match`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(profile),
    }).then(handleJson),

  presets: () => fetch(`${API_BASE}/presets`, { headers: authHeaders() }).then(handleJson),
  schemes: ({ q = '', category = '', level = '', page = 1, pageSize = 24 } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (level) params.set('level', level);
    params.set('page', String(page));
    params.set('page_size', String(pageSize));
    return fetch(`${API_BASE}/schemes?${params.toString()}`, { headers: authHeaders() }).then(handleJson);
  },
  schemeDetail: (schemeId) =>
    fetch(`${API_BASE}/schemes/${encodeURIComponent(schemeId)}`, { headers: authHeaders() }).then(handleJson),
  explainScheme: (schemeId, language = 'hi') =>
    fetch(`${API_BASE}/schemes/${encodeURIComponent(schemeId)}/explain`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ language }),
    }).then(handleJson),
  dialectEvaluation: () =>
    fetch(`${API_BASE}/voice/dialect-evaluation`, { headers: authHeaders() }).then(handleJson),
  runVoiceTests: () =>
    fetch(`${API_BASE}/voice/run-tests`, { headers: authHeaders() }).then(handleJson),
  translateTurn: ({ text, source_language = 'auto', target_language = 'en', speaker_role = 'Person A', include_tts = true }) =>
    fetch(`${API_BASE}/voice/translate`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ text, source_language, target_language, speaker_role, include_tts }),
    }).then(handleJson),

  textQuery: (text, preferred_language = null, include_tts = true, transcript_source = 'text_input', force_web_search = false) =>
    fetch(`${API_BASE}/assistant/query`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ text, preferred_language, include_tts, transcript_source, force_web_search }),
    }).then(handleJson),

  streamTextQuery: ({ text, preferred_language = null, include_tts = true, transcript_source = 'text_input', force_web_search = false, signal, onStage, onBlocked, onComplete, onError }) =>
    consumeSseStream(
      `${API_BASE}/assistant/stream`,
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json', Accept: 'text/event-stream' }),
        body: JSON.stringify({ text, preferred_language, include_tts, transcript_source, force_web_search }),
        signal,
      },
      { onStage, onBlocked, onComplete, onError }
    ),

  streamVoiceQuery: ({ audioBlob, filename = 'recording.webm', transcriptHint = '', languageHint = '', includeTts = true, forceWebSearch = false, signal, onStage, onBlocked, onComplete, onError }) => {
    const fd = new FormData();
    fd.append('audio', audioBlob, filename);
    if (transcriptHint) fd.append('transcript_hint', transcriptHint);
    if (languageHint) fd.append('language_hint', languageHint);
    fd.append('include_tts', String(includeTts));
    fd.append('force_web_search', String(forceWebSearch));
    return consumeSseStream(
      `${API_BASE}/assistant/voice-stream`,
      {
        method: 'POST',
        headers: authHeaders({ Accept: 'text/event-stream' }),
        body: fd,
        signal,
      },
      { onStage, onBlocked, onComplete, onError }
    );
  },

  voiceQuery: (audioBlob, filename = 'recording.webm', transcriptHint = '', includeTts = true) => {
    const fd = new FormData();
    fd.append('audio', audioBlob, filename);
    if (transcriptHint) fd.append('transcript_hint', transcriptHint);
    fd.append('include_tts', String(includeTts));
    return fetch(`${API_BASE}/assistant/voice-query`, {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
    }).then(handleJson);
  },

  analyzeVoice: ({ audioBlob = null, filename = 'recording.webm', transcript = '', languageHint = '' }) => {
    const fd = new FormData();
    if (audioBlob) fd.append('audio', audioBlob, filename);
    if (transcript) fd.append('transcript', transcript);
    if (languageHint) fd.append('language_hint', languageHint);
    return fetch(`${API_BASE}/voice/analyze`, {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
    }).then(handleJson);
  },

  tts: (text, language_code = 'hi') =>
    fetch(`${API_BASE}/voice/tts`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ text, language_code }),
    }).then(handleJson),

  verifyDocument: ({ file, referenceName = '', schemeId = '', allowExternalOcr = false }) => {
    const fd = new FormData();
    fd.append('file', file);
    if (referenceName) fd.append('reference_name', referenceName);
    if (schemeId) fd.append('scheme_id', schemeId);
    fd.append('allow_external_ocr', String(allowExternalOcr));
    return fetch(`${API_BASE}/documents/verify`, {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
    }).then(handleJson);
  },

  submitDemoApplication: (payload) =>
    fetch(`${API_BASE}/applications/submit`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }).then(handleJson),

  downloadPdf: async (payload, trackingId = null) => {
    const url = trackingId
      ? `${API_BASE}/applications/pdf?tracking_id=${encodeURIComponent(trackingId)}`
      : `${API_BASE}/applications/pdf`;
    const res = await fetch(url, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.status === 401 && unauthorizedHandler) {
      setAuthToken('');
      unauthorizedHandler();
      throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) throw new Error('PDF generation failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jan_sahayak_demo_${payload.scheme_id}.pdf`;
    a.click();
    URL.revokeObjectURL(a.href);
  },

  listApplications: () =>
    fetch(`${API_BASE}/applications`, { headers: authHeaders() }).then(handleJson),

  registrationsCatalog: (typeFilter = 'all', category = '', q = '') =>
    fetch(
      `${API_BASE}/registrations/catalog?type_filter=${encodeURIComponent(typeFilter)}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`,
      { headers: authHeaders() }
    ).then(handleJson),

  registrationGuide: ({ query, type_filter = 'all', language = 'hi' }) =>
    fetch(`${API_BASE}/registrations/guide`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ query, type_filter, language }),
    }).then(handleJson),

  chat: (messages, reply_language = 'auto', force_web_search = false) =>
    fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ messages, reply_language, force_web_search }),
    }).then(handleJson),

  liveWebSearch: (query, max_results = 5, gov_first = true) =>
    fetch(`${API_BASE}/search/live`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ query, max_results, gov_first }),
    }).then(handleJson),
};

import { BCP47_MAP } from './languages';

export { BCP47_MAP };

export function stopTts() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export function hasBrowserVoice(langCode) {
  if (!('speechSynthesis' in window)) return false;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return true;
  const target = (BCP47_MAP[langCode] || langCode || '').toLowerCase();
  const prefix = target.split('-')[0];
  return voices.some((v) => v.lang.toLowerCase().startsWith(prefix));
}

async function consumeSseStream(url, fetchOpts, handlers = {}) {
  const { onStage, onBlocked, onComplete, onError } = handlers;
  const res = await fetch(url, fetchOpts);
  if (res.status === 401 && unauthorizedHandler) {
    setAuthToken('');
    unauthorizedHandler();
    throw new Error('Session expired. Please sign in again.');
  }
  if (!res.ok) {
    let msg = `Stream request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = typeof data.detail === 'object' ? (data.detail.message || msg) : (data.detail || msg);
    } catch {
      // ignore non-json
    }
    throw new Error(msg);
  }
  if (!res.body) {
    throw new Error('Streaming is not supported in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let completed = false;

  const dispatchBlock = (rawBlock) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    if (eventName === 'stage') onStage?.(payload);
    else if (eventName === 'blocked') {
      completed = true;
      onBlocked?.(payload);
    } else if (eventName === 'complete') {
      completed = true;
      onComplete?.(payload);
    } else if (eventName === 'error') {
      completed = true;
      onError?.(payload);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const block of parts) {
        if (block.trim()) dispatchBlock(block);
      }
    }
    if (buffer.trim()) dispatchBlock(buffer);
    if (!completed) {
      throw new Error('Connection closed before response completed.');
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Strips markdown symbols (*, #, **, __, `, links, bare URLs, table pipes, bullets)
 * so SpeechSynthesis speaks ONLY natural human language!
 */
export function cleanTextForSpeech(rawText) {
  let s = String(rawText || '');
  // Convert markdown links [Label](https://...) -> Label
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
  // Remove bare URLs so TTS never reads "h t t p s colon slash slash"
  s = s.replace(/https?:\/\/\S+/gi, ' ');
  // Remove bracketed system tags like [GOV], [Live Web Search Grounded]
  s = s.replace(/\[(GOV|Live Web Search[^\]]*|AI General Guidance[^\]]*|FALLBACK[^\]]*)\]/gi, ' ');
  // Remove headings (#, ##, ###), bold/italic (*, _, ~), inline code (`), blockquotes (>)
  s = s.replace(/```[\s\S]*?```/g, ' ');
  s = s.replace(/[*#_`~>|]+/g, ' ');
  // Turn leading bullet dashes into clean sentence breaks
  s = s.replace(/^\s*[-•·]\s+/gm, ' ');
  // Remove extra symbols that TTS reads literally
  s = s.replace(/[•·※→←↔]+/g, ', ');
  // Collapse whitespace cleanly
  s = s.replace(/\s*\n+\s*/g, '. ');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s;
}

export function playTtsResponse(ttsObj, fallbackText, langOverride = null, onStateChange = null) {
  if (ttsObj?.audio_base64) {
    const src = `data:${ttsObj.mime_type || 'audio/wav'};base64,${ttsObj.audio_base64}`;
    const audio = new Audio(src);
    onStateChange?.('speaking');
    audio.onended = () => onStateChange?.('idle');
    audio.onerror = () => onStateChange?.('idle');
    audio.play().catch(() => onStateChange?.('idle'));
    return 'audio';
  }
  const spokenText = cleanTextForSpeech(fallbackText);
  if ('speechSynthesis' in window && spokenText) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(spokenText);
    const code = langOverride || ttsObj?.language_code || 'hi';
    utter.lang = BCP47_MAP[code] || 'hi-IN';
    onStateChange?.('speaking');
    utter.onend = () => onStateChange?.('idle');
    utter.onerror = () => onStateChange?.('idle');
    window.speechSynthesis.speak(utter);
    return 'browser';
  }
  onStateChange?.('idle');
  return 'none';
}
