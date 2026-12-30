import React, { useRef, useState } from 'react';
import { ArrowLeftRight, Mic, MicOff, Send, Volume2, Trash2, AlertTriangle } from 'lucide-react';
import { api, BCP47_MAP, hasBrowserVoice, playTtsResponse, stopTts } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { ProviderBadge } from './ProviderBadge';

export function TwoWayTranslator() {
  const [langA, setLangA] = useState('hi');
  const [langB, setLangB] = useState('en');
  const [textA, setTextA] = useState('');
  const [textB, setTextB] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listeningSide, setListeningSide] = useState(null); // 'A' | 'B' | null
  const [busySide, setBusySide] = useState(null);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);

  const recognitionRef = useRef(null);
  const liveTranscriptRef = useRef('');
  const sentFlagRef = useRef(false);

  const explainMicError = (codeOrMsg) => {
    const m = String(codeOrMsg || '').toLowerCase();
    if (m.includes('not-allowed') || m.includes('permission') || m.includes('service-not-allowed')) {
      return 'Mic permission block hai! Built-in browser pane mein microphone blocked ho sakta hai — Google Chrome / Edge mein http://localhost:5173 open karke Allow Microphone click karo.';
    }
    if (m.includes('audio-capture')) {
      return 'Koi microphone detect nahi hua. Laptop ka mic / input device check karo.';
    }
    if (m.includes('no-speech')) {
      return 'Awaaz sunai nahi di. Mic ke paas thoda zor se bolo aur dobara try karo.';
    }
    if (m.includes('network')) {
      return 'Speech recognition network error — internet connection check karo ya Chrome browser use karo.';
    }
    return `Mic recognition error: ${codeOrMsg}`;
  };

  const swapLanguages = () => {
    setLangA(langB);
    setLangB(langA);
  };

  const sendTurn = async (side, spokenText) => {
    const clean = (spokenText ?? (side === 'A' ? textA : textB)).trim();
    if (!clean) return;
    setBusySide(side);
    setError('');
    try {
      const src = side === 'A' ? langA : langB;
      const tgt = side === 'A' ? langB : langA;
      const role = side === 'A' ? 'Person A (Citizen)' : 'Person B (Officer)';
      const res = await api.translateTurn({
        text: clean,
        source_language: src,
        target_language: tgt,
        speaker_role: role,
        include_tts: true,
      });
      setHistory((prev) => [{ id: Date.now() + Math.random(), side, ...res }, ...prev]);
      if (side === 'A') setTextA('');
      else setTextB('');
      if (autoSpeak) {
        if (hasBrowserVoice(tgt)) {
          playTtsResponse(res.tts, res.speakable_text || res.translated_text, tgt);
        } else {
          setError(
            `Text shown only — this browser has no installed TTS voice for '${tgt}'.`
          );
        }
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusySide(null);
    }
  };

  const toggleMic = (side) => {
    setError('');
    if (listeningSide === side) {
      recognitionRef.current?.stop();
      setListeningSide(null);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError(
        'Is browser pane mein SpeechRecognition supported nahi hai. Google Chrome / Microsoft Edge mein http://localhost:5173 kholo (live mic ke liye), ya text type karke Translate & Speak dabao.'
      );
      return;
    }

    try {
      recognitionRef.current?.stop();
      liveTranscriptRef.current = '';
      sentFlagRef.current = false;
      const rec = new SpeechRecognition();
      rec.lang = BCP47_MAP[side === 'A' ? langA : langB] || 'hi-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0].transcript + ' ';
          if (event.results[i].isFinal) hasFinal = true;
        }
        const clean = combined.trim();
        liveTranscriptRef.current = clean;
        if (side === 'A') setTextA(clean);
        else setTextB(clean);
        if (hasFinal && clean && !sentFlagRef.current) {
          sentFlagRef.current = true;
          sendTurn(side, clean);
        }
      };
      rec.onerror = (ev) => {
        setError(explainMicError(ev.error));
        setListeningSide(null);
      };
      rec.onend = () => {
        setListeningSide(null);
        if (!sentFlagRef.current && liveTranscriptRef.current.trim()) {
          sentFlagRef.current = true;
          sendTurn(side, liveTranscriptRef.current.trim());
        }
      };
      recognitionRef.current = rec;
      setListeningSide(side);
      rec.start();
    } catch (e) {
      setError(explainMicError(e.message));
      setListeningSide(null);
    }
  };

  const quickExamples = [
    { side: 'A', label: 'A (Bhojpuri): Beti scholarship', text: 'हमरा बेटी के छात्रवृत्ति चाही, बतावा कइसे आवेदन होई।' },
    { side: 'A', label: 'A (Hinglish): Water supply', text: 'Sir, mere area mein water supply nahi aa rahi.' },
    { side: 'B', label: 'B (EN): Bring documents', text: 'Please bring your Aadhaar card, income certificate, and bank passbook.' },
    { side: 'B', label: 'B (EN): Eligible reply', text: 'Yes, you are eligible to check official portal application steps.' },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Live Two-Way Speech-to-Speech Translator (Person A ↔ Person B)
            </h2>
            <p className="text-xs text-slate-500">
              Person A apni preferred language mein bole → system usse Person B ki language mein convert karke <strong>bol kar</strong> sunayega. Person B jawab de → wapas Person A ki language mein bol kar sunayega!
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
            <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} />
            Auto-Speak Translated Voice
          </label>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong>AI translation, may contain errors. Confirm important details.</strong> Supports 32 Indian languages (Core + all 22 Eighth Schedule + regional varieties) via Gemini. Optional/regional languages may vary in quality; browser voice depends on installed OS voices. No audio or history is saved to disk.
          </span>
        </div>

        {/* Quick demo triggers */}
        <div className="flex flex-wrap gap-1.5">
          {quickExamples.map((ex, i) => (
            <button
              key={i}
              onClick={() => sendTurn(ex.side, ex.text)}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium hover:border-brand-600 hover:bg-brand-50"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">{error}</div>
        )}
      </div>

      {/* Dual Speaker Console */}
      <div className="grid md:grid-cols-11 gap-3 items-stretch">
        {/* Person A */}
        <div className="md:col-span-5 rounded-2xl border-2 border-brand-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-brand-700">Person A (Citizen)</div>
              <div className="text-[11px] text-slate-500">Speaks in preferred language</div>
            </div>
            <select
              value={langA}
              onChange={(e) => setLangA(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium max-w-[200px]"
            >
              {LANGUAGE_GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {INDIAN_LANGUAGES.filter((l) => l.group === grp).map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendTurn('A');
              }
            }}
            placeholder="Speak with Mic or type here (Enter to translate)..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => toggleMic('A')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition ${
                listeningSide === 'A' ? 'bg-red-600 voice-listening-ring' : 'bg-saffron hover:opacity-90'
              }`}
            >
              {listeningSide === 'A' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {listeningSide === 'A' ? 'Listening... Stop' : 'Citizen speaks'}
            </button>
            <button
              onClick={() => sendTurn('A')}
              disabled={busySide === 'A' || !textA.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {busySide === 'A' ? 'Translating...' : `Translate → ${langB.toUpperCase()} & Speak`}
            </button>
          </div>
        </div>

        {/* Center Swap */}
        <div className="md:col-span-1 flex items-center justify-center">
          <button
            onClick={swapLanguages}
            title="Swap Person A and Person B languages"
            className="rounded-full border border-slate-300 bg-white p-2.5 shadow-sm hover:bg-slate-100 text-slate-700"
          >
            <ArrowLeftRight className="h-5 w-5" />
          </button>
        </div>

        {/* Person B */}
        <div className="md:col-span-5 rounded-2xl border-2 border-emerald-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">Person B (Officer / Listener)</div>
              <div className="text-[11px] text-slate-500">Replies in their preferred language</div>
            </div>
            <select
              value={langB}
              onChange={(e) => setLangB(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium max-w-[200px]"
            >
              {LANGUAGE_GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {INDIAN_LANGUAGES.filter((l) => l.group === grp).map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendTurn('B');
              }
            }}
            placeholder="Speak with Mic or type reply (Enter to translate)..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => toggleMic('B')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition ${
                listeningSide === 'B' ? 'bg-red-600 voice-listening-ring' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {listeningSide === 'B' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {listeningSide === 'B' ? 'Listening... Stop' : 'Other person speaks'}
            </button>
            <button
              onClick={() => sendTurn('B')}
              disabled={busySide === 'B' || !textB.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {busySide === 'B' ? 'Translating...' : `Translate → ${langA.toUpperCase()} & Speak`}
            </button>
          </div>
        </div>
      </div>

      {/* Live Bidirectional Transcript */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Live Translated Conversation ({history.length})</h3>
          {history.length > 0 && (
            <button
              onClick={() => setHistory([])}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            Click a quick example above or press <strong>Speak (Person A / B)</strong> to test live two-way voice translation!
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((turn) => (
              <div
                key={turn.id}
                className={`rounded-xl border p-4 space-y-2 ${
                  turn.side === 'A'
                    ? 'border-brand-200 bg-brand-50/40'
                    : 'border-emerald-200 bg-emerald-50/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-slate-900">
                    {turn.speaker_role}: {turn.source_language_label} → {turn.target_language_label}
                    {turn.detected_dialect && turn.detected_dialect !== 'Uncertain' && (
                      <span className="ml-2 rounded bg-orange-100 text-orange-800 px-1.5 py-0.5 text-[10px] font-medium">
                        Dialect: {turn.detected_dialect}
                      </span>
                    )}
                  </div>
                  <ProviderBadge meta={turn.meta} />
                </div>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] uppercase font-semibold text-slate-400">Original Spoken ({turn.source_language})</div>
                    <div className="text-slate-800 mt-0.5">{turn.original_text}</div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-brand-600">Translated for Listener ({turn.target_language})</div>
                      <div className="text-slate-900 font-semibold mt-0.5">{turn.translated_text}</div>
                    </div>
                    <button
                      onClick={() => playTtsResponse(turn.tts, turn.speakable_text || turn.translated_text, turn.target_language)}
                      className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-2 hover:bg-brand-50 text-brand-700"
                      title="Play translated voice"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
