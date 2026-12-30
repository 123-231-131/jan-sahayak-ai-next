import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Volume2, VolumeX, Upload, ExternalLink, FileText, AlertTriangle, History } from 'lucide-react';
import { api, playTtsResponse, stopTts } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { PipelineTrace } from './PipelineTrace';
import { LiveStageTracker } from './LiveStageTracker';
import { HistorySidebar } from './HistorySidebar';
import { DocumentVerifier } from './DocumentVerifier';
import { ApplicationModal } from './ApplicationModal';
import { ProviderBadge } from './ProviderBadge';
import { useI18n } from '../i18n/I18nProvider';
import {
  clearAllConversations,
  deleteConversation,
  generateClientConvId,
  getConversation,
  listConversations,
  renameConversation,
  upsertConversation,
} from '../historyStore';

export function CitizenAssistant({ isAuthenticated = false, onRequestAuth, onApplicationCreated }) {
  const { t, lang } = useI18n();
  const [text, setText] = useState('');
  const [presets, setPresets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [recording, setRecording] = useState(false);
  const [voiceState, setVoiceState] = useState('idle'); // idle | listening | thinking | speaking
  const [autoPlayReply, setAutoPlayReply] = useState(true);
  const [replyLang, setReplyLang] = useState('auto'); // auto | hi | en
  const [forceWebSearch, setForceWebSearch] = useState(false);
  const [checkedDocs, setCheckedDocs] = useState([]);
  const [showAppModal, setShowAppModal] = useState(false);
  const [liveStages, setLiveStages] = useState([]);
  const [moderationNotice, setModerationNotice] = useState(null);
  const [showHistory, setShowHistory] = useState(false); // Hidden by default — opens only when clicked!
  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [activeConvId, setActiveConvId] = useState(() => generateClientConvId());
  const [activeMessages, setActiveMessages] = useState([]);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recognitionRef = useRef(null);
  const liveTranscriptRef = useRef('');
  const abortRef = useRef(null);

  const refreshHistory = async (searchOverride = historySearch) => {
    setHistoryLoading(true);
    try {
      const items = await listConversations(isAuthenticated, searchOverride);
      setHistoryItems(items);
    } catch {
      // ignore transient history read error
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    refreshHistory(historySearch);
  }, [isAuthenticated, historySearch]);

  const persistTurn = async (userQ, resObj) => {
    const nowIso = new Date().toISOString();
    const nextMsgs = [
      ...activeMessages,
      { role: 'user', text: userQ, timestamp: nowIso },
      {
        role: 'assistant',
        text: resObj.assistant_reply_text || '',
        timestamp: nowIso,
        meta: {
          llm_provider: resObj.llm_provider_used || '',
          web_provider: resObj.web_search_provider || '',
          language: resObj.assistant_reply_language || '',
        },
      },
    ];
    setActiveMessages(nextMsgs);
    try {
      const saved = await upsertConversation(isAuthenticated, {
        clientConvId: activeConvId,
        messages: nextMsgs,
        language: lang,
      });
      if (saved?.conv_id && saved.conv_id !== activeConvId && isAuthenticated) {
        setActiveConvId(saved.client_conv_id || activeConvId);
      }
      refreshHistory();
    } catch {
      // Non-fatal: UI still shows answer
    }
  };

  const handleNewChat = () => {
    setActiveConvId(generateClientConvId());
    setActiveMessages([]);
    setResult(null);
    setLiveStages([]);
    setModerationNotice(null);
    setError('');
    setText('');
  };

  const handleSelectConversation = async (convId) => {
    try {
      const rec = await getConversation(isAuthenticated, convId);
      if (!rec) return;
      setActiveConvId(rec.client_conv_id || rec.conv_id);
      setActiveMessages(rec.messages || []);
      setResult(null);
      setLiveStages([]);
      setModerationNotice(null);
      setError('');
    } catch {
      setError('Could not load saved conversation.');
    }
  };

  const handleRenameConversation = async (convId, newTitle) => {
    try {
      await renameConversation(isAuthenticated, convId, newTitle);
      refreshHistory();
    } catch {
      setError('Could not rename conversation.');
    }
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await deleteConversation(isAuthenticated, convId);
      if (convId === activeConvId) handleNewChat();
      refreshHistory();
    } catch {
      setError('Could not delete conversation.');
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearAllConversations(isAuthenticated);
      handleNewChat();
      refreshHistory('');
      setHistorySearch('');
    } catch {
      setError('Could not clear history.');
    }
  };

  const upsertStage = (evt) => {
    setLiveStages((prev) => {
      const idx = prev.findIndex((s) => s.id === evt.id);
      if (idx === -1) return [...prev, evt];
      const next = [...prev];
      next[idx] = { ...next[idx], ...evt };
      return next;
    });
  };

  const cancelActiveRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setVoiceState('idle');
    setError('Request cancelled.');
  };

  const explainMicError = (codeOrMsg) => {
    const m = String(codeOrMsg || '').toLowerCase();
    if (m.includes('not-allowed') || m.includes('permission') || m.includes('service-not-allowed')) {
      return 'Microphone permission block hai (built-in browser pane mein mic restricted ho sakta hai). Google Chrome / Microsoft Edge mein http://localhost:5173 open karke Allow Microphone click karo.';
    }
    if (m.includes('audio-capture')) {
      return 'Koi microphone detect nahi hua. Windows Settings -> Sound -> Input device check karo.';
    }
    if (m.includes('no-speech')) {
      return 'Awaaz detect nahi hui. Mic ke paas thoda zor se bolo aur dobara try karo.';
    }
    if (m.includes('network')) {
      return 'Browser SpeechRecognition network error (internet ya Chrome check karo).';
    }
    return `Microphone error: ${codeOrMsg}`;
  };

  useEffect(() => {
    api.presets().then(setPresets).catch(() => {});
  }, []);

  const runTextQuery = async (inputText, sourceLabel = 'text_input') => {
    const q = (inputText ?? text).trim();
    if (!q) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setVoiceState('thinking');
    setError('');
    setModerationNotice(null);
    setLiveStages([]);
    setCheckedDocs([]);

    const langParam = replyLang === 'auto' ? null : replyLang;
    let streamSucceeded = false;

    try {
      await api.streamTextQuery({
        text: q,
        preferred_language: langParam,
        include_tts: true,
        transcript_source: sourceLabel,
        force_web_search: forceWebSearch,
        signal: controller.signal,
        onStage: upsertStage,
        onBlocked: (payload) => {
          streamSucceeded = true;
          setResult(null);
          setModerationNotice(payload);
          setVoiceState('idle');
        },
        onComplete: (res) => {
          streamSucceeded = true;
          setResult(res);
          persistTurn(q, res);
          if (autoPlayReply) {
            const ttsCode = res.assistant_reply_language === 'English' ? 'en' : 'hi';
            playTtsResponse(res.tts, res.assistant_reply_text, ttsCode, setVoiceState);
          } else {
            setVoiceState('idle');
          }
        },
        onError: (errEvt) => {
          streamSucceeded = true;
          setError(errEvt.message || 'Processing failed. Please retry.');
          setVoiceState('idle');
        },
      });
    } catch (e) {
      if (e.name === 'AbortError') {
        return;
      }
      // Graceful reconnect / fallback to standard non-stream endpoint if SSE drops mid-flight
      if (!streamSucceeded) {
        try {
          const res = await api.textQuery(q, langParam, true, sourceLabel, forceWebSearch);
          setResult(res);
          persistTurn(q, res);
          if (autoPlayReply) {
            const ttsCode = res.assistant_reply_language === 'English' ? 'en' : 'hi';
            playTtsResponse(res.tts, res.assistant_reply_text, ttsCode, setVoiceState);
          } else {
            setVoiceState('idle');
          }
        } catch (fallbackErr) {
          setError(fallbackErr.message || e.message);
          setVoiceState('idle');
        }
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  };

  const startRecording = async () => {
    setError('');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    // Without BHASHINI keys, Browser SpeechRecognition gives real-time transcript directly!
    if (SpeechRecognition) {
      try {
        liveTranscriptRef.current = '';
        const rec = new SpeechRecognition();
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            combined += event.results[i][0].transcript + ' ';
          }
          const clean = combined.trim();
          liveTranscriptRef.current = clean;
          setText(clean);
        };
        rec.onerror = (ev) => {
          setError(explainMicError(ev.error));
          setRecording(false);
        };
        rec.onend = () => {
          setRecording(false);
          const spoken = liveTranscriptRef.current.trim();
          if (spoken) runTextQuery(spoken, 'web_speech');
        };
        recognitionRef.current = rec;
        setRecording(true);
        rec.start();
        return;
      } catch (err) {
        setError(explainMicError(err.message));
        setRecording(false);
        return;
      }
    }

    // Fallback: MediaRecorder audio upload (requires BHASHINI/IndicConformer ASR or typed hint)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setLoading(true);
        try {
          const res = await api.voiceQuery(blob, 'recording.webm', text, true);
          setResult(res);
        } catch (err) {
          setError(explainMicError(err.message));
        } finally {
          setLoading(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (err) {
      setError(explainMicError(err.message));
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current && recording) {
      recognitionRef.current.stop();
      setRecording(false);
      return;
    }
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleAudioUpload = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setVoiceState('thinking');
    setError('');
    setModerationNotice(null);
    setLiveStages([]);
    setCheckedDocs([]);

    let streamSucceeded = false;
    try {
      await api.streamVoiceQuery({
        audioBlob: f,
        filename: f.name,
        transcriptHint: text,
        languageHint: replyLang === 'auto' ? '' : replyLang,
        includeTts: true,
        forceWebSearch,
        signal: controller.signal,
        onStage: upsertStage,
        onBlocked: (payload) => {
          streamSucceeded = true;
          setResult(null);
          setModerationNotice(payload);
          setVoiceState('idle');
        },
        onComplete: (res) => {
          streamSucceeded = true;
          setResult(res);
          const transcribed = res.module1?.asr?.transcript;
          if (transcribed) setText(transcribed);
          if (autoPlayReply) {
            playTtsResponse(res.tts, res.assistant_reply_text, res.tts?.language_code || 'hi', setVoiceState);
          } else {
            setVoiceState('idle');
          }
        },
        onError: (errEvt) => {
          streamSucceeded = true;
          setError(errEvt.message || 'Voice processing failed.');
          setVoiceState('idle');
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (!streamSucceeded) {
        try {
          const res = await api.voiceQuery(f, f.name, text, true);
          setResult(res);
          const transcribed = res.module1?.asr?.transcript;
          if (transcribed) setText(transcribed);
          if (autoPlayReply) {
            playTtsResponse(res.tts, res.assistant_reply_text, res.tts?.language_code || 'hi', setVoiceState);
          } else {
            setVoiceState('idle');
          }
        } catch (fallbackErr) {
          setError(fallbackErr.message || err.message);
          setVoiceState('idle');
        }
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  };

  const topScheme = result?.module4?.matched_schemes?.[0] || null;

  return (
    <div className="grid xl:grid-cols-12 gap-5">
      {/* Left: Toggleable History Sidebar (hidden by default — opens only on click!) */}
      {showHistory && (
        <div className="xl:col-span-3">
          <HistorySidebar
            conversations={historyItems}
            activeConvId={activeConvId}
            isAuthenticated={isAuthenticated}
            loading={historyLoading}
            searchQuery={historySearch}
            onSearchChange={setHistorySearch}
            onNewChat={() => {
              handleNewChat();
              setShowHistory(false);
            }}
            onSelect={(id) => {
              handleSelectConversation(id);
              setShowHistory(false);
            }}
            onRename={handleRenameConversation}
            onDelete={handleDeleteConversation}
            onClearAll={handleClearHistory}
          />
        </div>
      )}

      {/* Center: Conversational Citizen Assistant */}
      <div className={`${showHistory ? 'xl:col-span-5' : 'xl:col-span-7'} space-y-4`}>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t('assistant.title')}</h2>
              <p className="text-xs text-slate-500">
                {t('assistant.subtitle')}
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowHistory((s) => !s)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  showHistory
                    ? 'border-ashoka-blue bg-ashoka-deep/10 dark:bg-ashoka-blue/20 text-ashoka-deep dark:text-ashoka-blue'
                    : 'border-slate-300 dark:border-dark-outline bg-white dark:bg-dark-surface-muted text-slate-700 dark:text-slate-200 hover:border-ashoka-blue'
                }`}
                title="Open / Close Conversation History"
              >
                <History className="h-3.5 w-3.5" />
                <span>{t('nav.history')}</span>
                {historyItems.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-ashoka-deep/15 dark:bg-ashoka-blue/25 px-1.5 text-[9px] font-bold">
                    {historyItems.length}
                  </span>
                )}
              </button>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold border ${
                  recording
                    ? 'bg-red-50 text-red-700 border-red-200 animate-pulse'
                    : voiceState === 'thinking'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : voiceState === 'speaking'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {recording ? 'Listening...' : voiceState === 'thinking' ? 'Thinking...' : voiceState === 'speaking' ? 'Speaking...' : 'Ready'}
              </span>
              <select
                value={replyLang}
                onChange={(e) => setReplyLang(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] max-w-[180px]"
                title="Preferred Reply Language"
              >
                <option value="auto">Reply: Auto</option>
                {LANGUAGE_GROUPS.map((grp) => (
                  <optgroup key={grp} label={grp}>
                    {INDIAN_LANGUAGES.filter((l) => l.group === grp).map((l) => (
                      <option key={l.code} value={l.code}>{l.label.replace(' — quality may vary', '')}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <label className="inline-flex items-center gap-1 text-slate-600 cursor-pointer">
                <input type="checkbox" checked={autoPlayReply} onChange={(e) => setAutoPlayReply(e.target.checked)} />
                Auto-TTS
              </label>
              <label
                className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold cursor-pointer"
                title="Always run live web search (Tavily / Serper when configured in backend/.env)"
              >
                <input type="checkbox" checked={forceWebSearch} onChange={(e) => setForceWebSearch(e.target.checked)} />
                Live Web
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setText(p.text);
                  runTextQuery(p.text, 'demo_preset');
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-700 transition"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  runTextQuery();
                }
              }}
              placeholder='Example: "Mujhe apni beti ki scholarship chahiye, UP mein rehte hain aur income 2 lakh hai"'
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => runTextQuery()}
              disabled={loading || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {loading ? 'Processing...' : 'Ask Jan-Sahayak'}
            </button>

            {!recording ? (
              <button
                onClick={startRecording}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-saffron px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Mic className="h-3.5 w-3.5" /> Record Voice (WebM)
              </button>
            ) : (
              <button
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white voice-listening-ring"
              >
                <Square className="h-3.5 w-3.5" /> Stop & Process
              </button>
            )}

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" /> Upload Audio
              <input type="file" accept=".wav,.webm,.ogg,.mp3,.m4a" onChange={handleAudioUpload} className="hidden" />
            </label>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">{error}</div>
          )}

          {moderationNotice && (
            <div className="rounded-xl border border-amber-warn/50 bg-amber-warn/10 p-3.5 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-warn">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Safety &amp; Moderation Guard ({moderationNotice.moderation?.category})</span>
              </div>
              <p className="text-slate-800 dark:text-slate-100">{moderationNotice.message}</p>
              {moderationNotice.message_hi && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{moderationNotice.message_hi}</p>
              )}
            </div>
          )}

          <LiveStageTracker
            stages={liveStages}
            active={loading}
            onCancel={cancelActiveRequest}
            llmProvider={result?.llm_provider_used || ''}
          />
        </div>

        {/* Assistant Reply Card */}
        {result && (
          <div className="rounded-2xl border border-brand-100 bg-brand-50/50 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-brand-700">
                Grounded Assistant Response
              </div>
              <div className="flex items-center gap-2">
                {result.llm_provider_used && result.llm_provider_used !== 'none' && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border font-mono ${
                      result.llm_provider_used.startsWith('groq:')
                        ? 'bg-amber-warn/15 text-amber-800 border-amber-warn/40'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {result.llm_provider_used.startsWith('groq:') ? 'Backup: Groq' : 'Primary: Gemini'}
                  </span>
                )}
                <ProviderBadge meta={result.tts?.meta} />
                <button
                  onClick={() =>
                    playTtsResponse(
                      result.tts,
                      result.assistant_reply_text,
                      result.assistant_reply_language === 'English' ? 'en' : 'hi',
                      setVoiceState
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Replay
                </button>
                <button
                  onClick={() => {
                    stopTts();
                    setVoiceState('idle');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  title="Stop Speech"
                >
                  <VolumeX className="h-3.5 w-3.5" /> Stop
                </button>
              </div>
            </div>
            <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">{result.assistant_reply_text}</p>

            {/* Citations */}
            {result.module4.citations?.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {result.module4.citations.map((c, idx) => (
                  <a
                    key={idx}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-[11px] text-brand-700 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> {c.scheme} (updated {c.last_updated})
                  </a>
                ))}
              </div>
            )}

            {/* Live Web Search Citations (Tavily / Serper) */}
            {result.web_sources?.length > 0 && (
              <div className="rounded-xl bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-400/30 p-3 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Live Web Sources ({result.web_search_provider})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.web_sources.map((ws, i) => (
                    <a
                      key={i}
                      href={ws.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-white border border-sky-200 px-2.5 py-0.5 text-[11px] text-sky-700 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {ws.is_gov_domain && <span className="font-bold text-emerald-600">[GOV]</span>}
                      {ws.title.slice(0, 42)}{ws.title.length > 42 ? '…' : ''}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Top Scheme Eligibility Details */}
            {topScheme && (
              <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{topScheme.name}</h3>
                    <p className="text-[11px] text-slate-500">{topScheme.department} · {topScheme.state_scope}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                      topScheme.overall_eligibility === 'likely_eligible'
                        ? 'bg-emerald-100 text-emerald-800'
                        : topScheme.overall_eligibility === 'not_eligible'
                        ? 'bg-red-100 text-red-800'
                        : topScheme.overall_eligibility === 'informational'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {topScheme.overall_eligibility.replace('_', ' ')}
                  </span>
                </div>

                <div className="space-y-1 text-xs">
                  {topScheme.eligibility_checks.map((chk, idx) => (
                    <div key={idx} className="flex items-start gap-2 rounded bg-slate-50 px-2.5 py-1.5">
                      <span
                        className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                          chk.status === 'met'
                            ? 'bg-emerald-500'
                            : chk.status === 'not_met'
                            ? 'bg-red-500'
                            : 'bg-amber-500'
                        }`}
                      />
                      <div>
                        <span className="font-semibold text-slate-800">{chk.criterion}:</span>{' '}
                        <span className="text-slate-600">{chk.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-xs text-slate-600">
                  <strong>Benefits:</strong> {topScheme.benefits}
                </div>
                <div className="text-xs text-slate-600">
                  <strong>Limitations:</strong> {topScheme.limitations}
                </div>

                {result.conditional_triggers?.module6_application_automation_available && (
                  <button
                    onClick={() => (isAuthenticated ? setShowAppModal(true) : onRequestAuth?.())}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indiaGreen px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <FileText className="h-3.5 w-3.5" /> {isAuthenticated ? 'Prefill Demo Application & Export PDF (M6)' : 'Sign In to Save Demo Application (M6)'}
                  </button>
                )}
              </div>
            )}

            {result.module4.missing_info_message && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{result.module4.missing_info_message}</span>
              </div>
            )}
          </div>
        )}

        {/* Saved Conversation Thread (when reopening or continuing history) */}
        {activeMessages.length > 0 && !result && (
          <div className="rounded-2xl border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-card/85 p-4 space-y-2.5 max-h-[380px] overflow-y-auto">
            <div className="text-[10px] font-bold uppercase tracking-wider text-ashoka-deep dark:text-ashoka-blue">
              Saved Conversation Thread ({activeMessages.length})
            </div>
            {activeMessages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-brand-600 text-white ml-6'
                    : 'bg-slate-100 dark:bg-dark-surface-deep text-slate-900 dark:text-slate-100 mr-6 border border-light-outline dark:border-dark-outline'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>
        )}

        {/* Conditional Module 5 (Account-protected — friendly Sign-In prompt for Guests) */}
        {result?.conditional_triggers?.module5_document_verification_recommended && (
          isAuthenticated ? (
            <DocumentVerifier
              scheme={topScheme}
              onDocumentChecked={(docRes) => setCheckedDocs((prev) => [docRes, ...prev])}
            />
          ) : (
            <div className="rounded-2xl border border-amber-warn/40 bg-amber-warn/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-amber-800 dark:text-amber-warn">Document Check &amp; Demo Application</div>
                <div className="text-slate-600 dark:text-slate-300">Sign in to run document consistency checks and save demo PDF applications to your account.</div>
              </div>
              {onRequestAuth && (
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="rounded-lg bg-brand-600 dark:bg-ashoka-blue px-3.5 py-2 text-xs font-bold text-white dark:text-dark-surface-deep"
                >
                  {t('guest.signInCta')}
                </button>
              )}
            </div>
          )
        )}
      </div>

      {/* Right: Live 6-Module Pipeline Inspector */}
      <div className={`${showHistory ? 'xl:col-span-4' : 'xl:col-span-5'} space-y-3`}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Live Pipeline Inspector</h3>
          <span className="text-[11px] text-slate-500">M1 → M3 → M2 → M4 → (M5/M6)</span>
        </div>
        <PipelineTrace result={result} />
      </div>

      {showAppModal && topScheme && (
        <ApplicationModal
          scheme={topScheme}
          initialEntities={result.module2.extracted_entities}
          checkedDocs={checkedDocs}
          onClose={() => setShowAppModal(false)}
          onSubmitted={(rec) => onApplicationCreated?.(rec)}
        />
      )}
    </div>
  );
}
