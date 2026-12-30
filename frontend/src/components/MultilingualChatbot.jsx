import React, { useEffect, useRef, useState } from 'react';
import {
  History,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, BCP47_MAP, playTtsResponse, stopTts } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { ProviderBadge } from './ProviderBadge';

const CHAT_HISTORY_KEY = 'jan_sahayak_chatbot_history_v1';

const STARTER_PROMPTS = [
  'नमस्ते! मुझे कौन सी सरकारी योजना मिल सकती है?',
  'How to apply for PAN card?',
  'হ্যালো, আমাকে সাহায্য করুন',
  'தமிழில் உதவி வேண்டும்',
];

function loadChatbotHistory() {
  try {
    const raw = localStorage.getItem(CHAT_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveChatbotHistory(items) {
  try {
    localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

function explainMicError(codeOrMsg) {
  const m = String(codeOrMsg || '').toLowerCase();
  if (m.includes('not-allowed') || m.includes('permission') || m.includes('service-not-allowed')) {
    return 'Mic permission blocked. Regular Chrome/Edge mein http://localhost:5173 open karke Allow Microphone click karo.';
  }
  if (m.includes('audio-capture') || m.includes('notfounderror')) {
    return 'Koi microphone detect nahi hua. Windows Sound Input check karo.';
  }
  if (m.includes('no-speech')) {
    return 'Awaaz detect nahi hui. Mic ke paas thoda zor se bolo aur dobara try karo.';
  }
  if (m.includes('network')) {
    return 'Browser speech service unavailable — audio record mode se try karein.';
  }
  return `Mic error: ${codeOrMsg}`;
}

export function MultilingualChatbot({ uiLang }) {
  const defaultGreeting = {
    role: 'assistant',
    text:
      uiLang === 'hi'
        ? 'नमस्ते! मैं Jan-Sahayak AI चैटबॉट हूँ। आप भारत की 32+ भाषाओं (या किसी भी भाषा) में लिख या बोलकर पूछ सकते हैं!'
        : 'Hello! I am Jan-Sahayak AI Buddy. Ask or speak in any of 32+ Indian languages (or any language)!',
    meta: null,
  };

  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false); // Hidden by default — opens only on click!
  const [savedSessions, setSavedSessions] = useState(() => loadChatbotHistory());
  const [sessionId, setSessionId] = useState(() => `cb_${Date.now().toString(36)}`);
  const [replyLang, setReplyLang] = useState('auto');
  const [forceWeb, setForceWeb] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([defaultGreeting]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [micMode, setMicMode] = useState(''); // 'speech' | 'recorder' | ''
  const [error, setError] = useState('');

  const bottomRef = useRef(null);
  const recRef = useRef(null);
  const mediaRecRef = useRef(null);
  const chunksRef = useRef([]);
  const liveRef = useRef('');
  const latestMsgsRef = useRef(messages);

  useEffect(() => {
    latestMsgsRef.current = messages;
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, showHistory]);

  const persistSession = (msgsToSave, sid = sessionId) => {
    const userMsgs = msgsToSave.filter((m) => m.role === 'user');
    if (!userMsgs.length) return;
    const title = userMsgs[0].text.trim().slice(0, 48) + (userMsgs[0].text.length > 48 ? '…' : '');
    const all = loadChatbotHistory();
    const record = {
      id: sid,
      title,
      updatedAt: new Date().toISOString(),
      messages: msgsToSave.slice(-30),
    };
    const idx = all.findIndex((x) => x.id === sid);
    if (idx >= 0) all[idx] = record;
    else all.unshift(record);
    saveChatbotHistory(all);
    setSavedSessions(all);
  };

  const sendMessage = async (textOverride) => {
    const clean = (textOverride ?? input).trim();
    if (!clean || busy) return;
    const nextHistory = [...latestMsgsRef.current, { role: 'user', text: clean }];
    latestMsgsRef.current = nextHistory;
    setMessages(nextHistory);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const payloadMsgs = nextHistory.map((m) => ({ role: m.role, text: m.text }));
      const res = await api.chat(payloadMsgs, replyLang, forceWeb);
      const updated = [
        ...nextHistory,
        {
          role: 'assistant',
          text: res.reply,
          meta: res.meta,
          groundedSchemes: res.grounded_schemes || [],
          webSources: res.web_sources || [],
          lang: replyLang === 'auto' ? 'hi' : replyLang,
        },
      ];
      latestMsgsRef.current = updated;
      setMessages(updated);
      persistSession(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const startMediaRecorderFallback = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Microphone API unavailable. Regular Chrome/Edge mein http://localhost:5173 open karo.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setListening(false);
        setMicMode('');
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setError('Recording bahut chhoti thi. Dobara bolkar try karo.');
          return;
        }
        setBusy(true);
        setError('');
        try {
          const langHint = replyLang === 'auto' ? '' : replyLang;
          const res = await api.analyzeVoice({ audioBlob: blob, filename: 'chatbot.webm', languageHint: langHint });
          const spoken = (res?.asr?.transcript || '').trim();
          if (spoken) {
            setInput(spoken);
            await sendMessage(spoken);
          } else {
            setError('Awaaz transcribe nahi hui — please type your message or use Chrome.');
          }
        } catch (err) {
          setError(err.message || 'Voice transcription failed.');
        } finally {
          setBusy(false);
        }
      };
      mediaRecRef.current = mr;
      mr.start();
      setMicMode('recorder');
      setListening(true);
    } catch (err) {
      setError(explainMicError(err.message || err.name));
      setListening(false);
      setMicMode('');
    }
  };

  const toggleMic = () => {
    setError('');
    if (listening) {
      if (micMode === 'speech') {
        try {
          recRef.current?.stop();
        } catch {
          // ignore
        }
      } else if (micMode === 'recorder') {
        try {
          mediaRecRef.current?.stop();
        } catch {
          // ignore
        }
      }
      setListening(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      startMediaRecorderFallback();
      return;
    }

    try {
      liveRef.current = '';
      const rec = new SpeechRecognition();
      rec.lang = replyLang === 'auto' ? 'hi-IN' : BCP47_MAP[replyLang] || 'hi-IN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let fellBack = false;
      rec.onresult = (ev) => {
        let txt = '';
        for (let i = 0; i < ev.results.length; i += 1) txt += ev.results[i][0].transcript + ' ';
        liveRef.current = txt.trim();
        setInput(liveRef.current);
      };
      rec.onerror = (ev) => {
        if ((ev.error === 'network' || ev.error === 'service-not-allowed') && !fellBack) {
          fellBack = true;
          try {
            rec.abort();
          } catch {
            // ignore
          }
          startMediaRecorderFallback();
          return;
        }
        setError(explainMicError(ev.error));
        setListening(false);
        setMicMode('');
      };
      rec.onend = () => {
        if (fellBack) return;
        setListening(false);
        setMicMode('');
        const spoken = liveRef.current.trim();
        if (spoken) {
          liveRef.current = '';
          sendMessage(spoken);
        }
      };
      recRef.current = rec;
      setMicMode('speech');
      setListening(true);
      rec.start();
    } catch {
      startMediaRecorderFallback();
    }
  };

  const startNewChat = () => {
    stopTts();
    setSessionId(`cb_${Date.now().toString(36)}`);
    setMessages([defaultGreeting]);
    latestMsgsRef.current = [defaultGreeting];
    setShowHistory(false);
    setError('');
  };

  const clearCurrentChat = () => {
    stopTts();
    const fresh = {
      role: 'assistant',
      text: 'Conversation cleared. Ask me anything in any language!',
      meta: null,
    };
    setSessionId(`cb_${Date.now().toString(36)}`);
    setMessages([fresh]);
    latestMsgsRef.current = [fresh];
  };

  const deleteSavedSession = (id) => {
    const next = savedSessions.filter((s) => s.id !== id);
    saveChatbotHistory(next);
    setSavedSessions(next);
  };

  const clearAllSavedSessions = () => {
    saveChatbotHistory([]);
    setSavedSessions([]);
  };

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="cta-voice-btn fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold text-white shadow-2xl hover:scale-105 transition"
          title="Open Multilingual AI Chatbot"
        >
          <MessageCircle className="h-5 w-5" />
          <span>{uiLang === 'hi' ? 'AI चैटबॉट (32+ भाषा)' : 'AI Chatbot (32+)'}</span>
        </button>
      )}

      {/* Glassmorphic Chat Drawer */}
      {open && (
        <div className="fixed bottom-4 right-4 z-50 w-[94vw] max-w-[380px] h-[540px] max-h-[82vh] flex flex-col rounded-2xl border border-ashoka-blue/40 bg-white/95 dark:bg-dark-surface-card/95 backdrop-blur-md shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-light-outline dark:border-dark-outline bg-light-surface-muted dark:bg-dark-surface-deep text-slate-900 dark:text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-navy-badge p-1 border border-ashoka-blue/35 shrink-0 overflow-hidden">
                <img
                  src="/jan-sahayak-logo.png"
                  alt="Jan-Sahayak AI Buddy"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight truncate">
                  Jan-Sahayak <span className="text-saffron">AI</span> Buddy
                </div>
                <div className="text-[10px] text-slate-500 dark:text-dark-muted-text truncate">
                  All 32+ Indian Languages
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowHistory((s) => !s)}
                title="Chat History"
                className={`rounded-lg p-1.5 transition ${
                  showHistory
                    ? 'bg-ashoka-deep/15 dark:bg-ashoka-blue/25 text-ashoka-deep dark:text-ashoka-blue'
                    : 'text-slate-500 dark:text-dark-muted-text hover:bg-slate-200/70 dark:hover:bg-dark-surface-card'
                }`}
              >
                <History className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={startNewChat}
                title="New Chat"
                className="rounded-lg p-1.5 text-slate-500 dark:text-dark-muted-text hover:bg-slate-200/70 dark:hover:bg-dark-surface-card"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={clearCurrentChat}
                title="Clear Chat"
                className="rounded-lg p-1.5 text-slate-500 dark:text-dark-muted-text hover:bg-slate-200/70 dark:hover:bg-dark-surface-card"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close"
                className="rounded-lg p-1.5 text-slate-500 dark:text-dark-muted-text hover:bg-slate-200/70 dark:hover:bg-dark-surface-card"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showHistory ? (
            /* Separate History View — shown ONLY when History icon is clicked! */
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between pb-1 border-b border-light-outline dark:border-dark-outline">
                <span className="font-bold text-slate-800 dark:text-white">
                  Saved Chats ({savedSessions.length})
                </span>
                {savedSessions.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAllSavedSessions}
                    className="text-[10px] font-semibold text-red-600 hover:underline"
                  >
                    Clear All
                  </button>
                )}
              </div>
              {savedSessions.length === 0 ? (
                <div className="text-center text-slate-400 py-8 text-[11px]">
                  No saved chats yet.
                </div>
              ) : (
                savedSessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep/60 p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSessionId(s.id);
                        setMessages(s.messages);
                        latestMsgsRef.current = s.messages;
                        setShowHistory(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{s.title}</div>
                      <div className="text-[9px] text-slate-500">
                        {new Date(s.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedSession(s.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Reply Language Selector */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 text-[11px]">
                <label className="inline-flex items-center gap-1 text-sky-600 font-semibold cursor-pointer">
                  <input type="checkbox" checked={forceWeb} onChange={(e) => setForceWeb(e.target.checked)} />
                  Live Web
                </label>
                <select
                  value={replyLang}
                  onChange={(e) => setReplyLang(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] max-w-[185px]"
                >
                  <option value="auto">Auto (Match my language)</option>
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

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-brand-600 text-white rounded-br-sm'
                          : 'bg-slate-100 text-slate-900 rounded-bl-sm border border-slate-200'
                      }`}
                    >
                      {m.text}
                    </div>
                    {m.role === 'assistant' && (
                      <div className="space-y-1 mt-1">
                        {m.groundedSchemes?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {m.groundedSchemes.map((gs, gi) => (
                              <span
                                key={gi}
                                className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[9px] font-semibold"
                              >
                                KB: {gs.slice(0, 28)}{gs.length > 28 ? '…' : ''}
                              </span>
                            ))}
                          </div>
                        )}
                        {m.webSources?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {m.webSources.map((ws, wi) => (
                              <a
                                key={wi}
                                href={ws.url}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-full bg-ashoka-deep/10 dark:bg-ashoka-blue/15 border border-ashoka-deep/30 dark:border-ashoka-blue/35 text-ashoka-deep dark:text-ashoka-blue px-2 py-0.5 text-[9px] font-semibold hover:underline"
                              >
                                {ws.is_gov_domain && <span className="text-india-green-deep dark:text-india-green font-bold mr-1">[GOV]</span>}
                                WEB: {(ws.title || 'Source').slice(0, 22)}{(ws.title || '').length > 22 ? '…' : ''}
                              </a>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 px-1">
                          {m.meta && <ProviderBadge meta={m.meta} />}
                          <button
                            type="button"
                            onClick={() => playTtsResponse(null, m.text, m.lang || 'hi')}
                            className="text-slate-400 hover:text-brand-600"
                            title="Listen (clean speech, no markdown symbols)"
                          >
                            <Volume2 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={stopTts}
                            className="text-slate-400 hover:text-red-600"
                            title="Stop"
                          >
                            <VolumeX className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {busy && (
                  <div className="text-[11px] text-slate-500 italic">Thinking in your language...</div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Quick Starter Chips */}
              {messages.length <= 2 && (
                <div className="px-3 pb-1.5 flex gap-1.5 overflow-x-auto">
                  {STARTER_PROMPTS.map((sp, i) => (
                    <button
                      key={i}
                      onClick={() => sendMessage(sp)}
                      className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-700 hover:border-brand-600"
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <div className="mx-3 mb-1 rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 text-[10px] text-red-700">
                  {error}
                </div>
              )}

              {/* Input Bar */}
              <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`rounded-xl p-2 text-white shrink-0 transition ${
                    listening ? 'bg-red-600 voice-listening-ring' : 'bg-saffron hover:opacity-90'
                  }`}
                  title={listening ? 'Stop listening & send' : 'Speak (Web Speech or audio recorder)'}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={listening ? 'Listening… click mic to stop' : 'Write in ANY language...'}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy || !input.trim()}
                  onClick={() => sendMessage()}
                  className="rounded-xl bg-brand-600 p-2 text-white shrink-0 hover:bg-brand-700 disabled:opacity-50"
                  title="Send"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <div className="text-[9px] text-center text-slate-400 pb-1.5 bg-slate-50">
                AI replies may contain errors. Verify official rules on government portals.
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
