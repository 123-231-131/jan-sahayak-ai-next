import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Upload, Volume2, AlertTriangle, BarChart3, Play } from 'lucide-react';
import { api, playTtsResponse } from '../api';
import { INDIAN_LANGUAGES, LANGUAGE_GROUPS } from '../languages';
import { ProviderBadge } from './ProviderBadge';

const TOKEN_COLORS = {
  hi: 'bg-blue-100 text-blue-800 border-blue-200',
  en: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  regional: 'bg-orange-100 text-orange-800 border-orange-200',
  num: 'bg-purple-100 text-purple-800 border-purple-200',
  other: 'bg-slate-100 text-slate-500 border-slate-200',
};

export function VoiceLab() {
  const [transcript, setTranscript] = useState('हमरा बेटी के छात्रवृत्ति चाही, बतावा कइसे आवेदन होई।');
  const [presets, setPresets] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [evalReport, setEvalReport] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [ttsText, setTtsText] = useState('नमस्ते, जन-सहायक में आपका स्वागत है।');
  const [ttsLang, setTtsLang] = useState('hi');
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const mrRef = useRef(null);
  const chunksRef = useRef([]);
  const recRef = useRef(null);
  const liveRef = useRef('');

  const explainMicErr = (codeOrMsg) => {
    const m = String(codeOrMsg || '').toLowerCase();
    if (m.includes('not-allowed') || m.includes('permission') || m.includes('service-not-allowed')) {
      return 'Microphone permission block hai (built-in browser pane mein mic restricted ho sakta hai). Google Chrome / Edge mein http://localhost:5173 open karke Allow Microphone click karo.';
    }
    if (m.includes('audio-capture')) return 'Koi microphone detect nahi hua. Input device check karo.';
    if (m.includes('no-speech')) return 'Awaaz detect nahi hui. Mic ke paas bolkar dobara try karo.';
    return `Microphone error: ${codeOrMsg}`;
  };

  useEffect(() => {
    api.presets().then(setPresets).catch(() => {});
    api.dialectEvaluation().then(setEvalReport).catch(() => {});
  }, []);

  const runAnalysis = async ({ audioBlob = null, filename = 'recording.webm', textOverride = null } = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.analyzeVoice({
        audioBlob,
        filename,
        transcript: textOverride ?? transcript,
      });
      setAnalysis(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const startRec = async () => {
    setError('');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        liveRef.current = '';
        const rec = new SpeechRecognition();
        rec.lang = 'hi-IN';
        rec.interimResults = true;
        rec.continuous = false;
        rec.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            combined += event.results[i][0].transcript + ' ';
          }
          const clean = combined.trim();
          liveRef.current = clean;
          setTranscript(clean);
        };
        rec.onerror = (ev) => {
          setError(explainMicErr(ev.error));
          setRecording(false);
        };
        rec.onend = () => {
          setRecording(false);
          if (liveRef.current.trim()) {
            runAnalysis({ textOverride: liveRef.current.trim() });
          }
        };
        recRef.current = rec;
        setRecording(true);
        rec.start();
        return;
      } catch (e) {
        setError(explainMicErr(e.message));
        setRecording(false);
        return;
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        runAnalysis({ audioBlob: blob, filename: 'mic.webm' });
      };
      mrRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (e) {
      setError(explainMicErr(e.message));
    }
  };

  const stopRec = () => {
    if (recRef.current && recording) {
      recRef.current.stop();
      setRecording(false);
      return;
    }
    mrRef.current?.stop();
    setRecording(false);
  };

  const testTts = async () => {
    setError('');
    try {
      const res = await api.tts(ttsText, ttsLang);
      playTtsResponse(res, ttsText);
    } catch (e) {
      setError(e.message);
    }
  };

  const m1 = analysis?.module1;
  const m3 = analysis?.module3;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Module 1 · Regional Voice Intelligence Lab</h2>
          <p className="text-xs text-slate-500">
            Strictly separates <strong>Language Detection</strong> (Hindi/English/Hinglish) from{' '}
            <strong>Dialect Identification</strong> (Standard Hindi/Bhojpuri/Awadhi/Braj) with uncertainty handling.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                setTranscript(p.text);
                runAnalysis({ textOverride: p.text });
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium hover:bg-brand-50 hover:border-brand-600"
            >
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          rows={2}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          placeholder="Type or paste a Hindi, English, Hinglish, Bhojpuri, Awadhi, or Braj utterance..."
        />

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => runAnalysis()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> {loading ? 'Analyzing...' : 'Analyze Utterance'}
          </button>

          {!recording ? (
            <button
              onClick={startRec}
              className="inline-flex items-center gap-1.5 rounded-xl bg-saffron px-4 py-2 text-xs font-semibold text-white"
            >
              <Mic className="h-3.5 w-3.5" /> Record Mic Audio
            </button>
          ) : (
            <button
              onClick={stopRec}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white animate-pulse"
            >
              <Square className="h-3.5 w-3.5" /> Stop Recording
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium cursor-pointer hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" /> Upload WAV / WebM / MP3
            <input
              type="file"
              accept=".wav,.webm,.ogg,.mp3,.m4a"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) runAnalysis({ audioBlob: f, filename: f.name });
              }}
            />
          </label>
        </div>

        {error && <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-700">{error}</div>}
      </div>

      {m1 && (
        <div className="grid md:grid-cols-2 gap-4">
          {/* Audio & Language Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">1A/1B · Audio & Language Detection</h3>
              <ProviderBadge meta={m1.language.meta} />
            </div>

            <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1">
              <div>
                <strong>Detected Language:</strong> {m1.language.detected_language} ({m1.language.language_code})
              </div>
              <div>
                <strong>Code-Mixed:</strong> {m1.language.is_code_mixed ? 'Yes' : 'No'} ·{' '}
                <strong>Score:</strong> {Math.round(m1.language.confidence * 100)}%
              </div>
              {m1.language.script_breakdown && Object.keys(m1.language.script_breakdown).length > 0 && (
                <div className="text-slate-500">
                  Script ratio — Devanagari: {Math.round((m1.language.script_breakdown.devanagari || 0) * 100)}%,
                  Latin: {Math.round((m1.language.script_breakdown.latin || 0) * 100)}%
                </div>
              )}
            </div>

            {m1.audio && (
              <div className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                <div className="font-semibold text-slate-700">Audio Preprocessing Diagnostics</div>
                <div>
                  Format: {m1.audio.original_format} → WAV converted: {m1.audio.converted_to_wav ? 'Yes' : 'No'} ·{' '}
                  Duration: {m1.audio.duration_sec}s · SR: {m1.audio.sample_rate}Hz
                </div>
                <div>
                  RMS: {m1.audio.rms_energy} · Silence: {Math.round(m1.audio.silence_ratio * 100)}% ·{' '}
                  Est. SNR: {m1.audio.estimated_snr_db ?? 'N/A'} dB
                </div>
                {m1.audio.warnings?.map((w, i) => (
                  <div key={i} className="text-amber-700">⚠ {w}</div>
                ))}
              </div>
            )}

            {/* Code-mixed token highlighter */}
            {m3 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">Code-Mixed Token Highlighting</div>
                <div className="flex flex-wrap gap-1.5">
                  {m3.code_mixed_tokens.map((t, i) => (
                    <span
                      key={i}
                      className={`rounded border px-2 py-0.5 text-xs ${TOKEN_COLORS[t.tag] || TOKEN_COLORS.other}`}
                      title={t.normalized ? `Normalized: ${t.normalized}` : t.tag}
                    >
                      {t.token} <span className="opacity-60 text-[10px]">({t.tag})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Dialect ID Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">1D · Custom Dialect Identification</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  m1.dialect.status === 'uncertain'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {m1.dialect.predicted_dialect}
              </span>
            </div>

            {m1.dialect.status === 'uncertain' && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{m1.dialect.user_message}</span>
              </div>
            )}

            <div className="space-y-2">
              {Object.entries(m1.dialect.probabilities).map(([cls, prob]) => (
                <div key={cls} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{cls}</span>
                    <span className="font-mono text-slate-600">{Math.round(prob * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        cls === m1.dialect.top_candidate ? 'bg-brand-600' : 'bg-slate-400'
                      }`}
                      style={{ width: `${Math.max(2, Math.round(prob * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="text-[11px] text-slate-500">
              Top-2 margin: {Math.round(m1.dialect.top2_margin * 100)}% (min {Math.round(m1.dialect.margin_threshold_used * 100)}%) ·{' '}
              Threshold: {Math.round(m1.dialect.threshold_used * 100)}% · Gemini fused:{' '}
              <strong>{m1.dialect.gemini_evidence_used ? 'Yes' : 'No'}</strong> · Acoustic ML:{' '}
              {m1.dialect.acoustic_model_available ? 'Loaded' : 'Not trained yet'}
            </div>
            <div className="text-[11px] italic text-slate-400">{m1.dialect.model_note}</div>
          </div>
        </div>
      )}

      {/* TTS Tester + Model Evaluation Dashboard */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900">1E · Text-to-Speech Tester</h3>
          <p className="text-[11px] text-slate-500">
            Browser SpeechSynthesis (active) · BHASHINI TTS adapter is marked planned. Dialect-specific voices are not claimed unless supported by active OS/provider.
          </p>
          <input
            value={ttsText}
            onChange={(e) => setTtsText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <div className="flex items-center gap-2">
            <select
              value={ttsLang}
              onChange={(e) => setTtsLang(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs max-w-[240px]"
            >
              {LANGUAGE_GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {INDIAN_LANGUAGES.filter((l) => l.group === grp).map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button
              onClick={testTts}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Volume2 className="h-3.5 w-3.5" /> Play Speech
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4 text-brand-600" /> Dialect Model Evaluation (Speaker-Wise)
          </h3>
          {evalReport?.model_trained ? (
            <div className="text-xs space-y-1">
              <div>Model: <strong>{evalReport.selected_model}</strong> · Clips: {evalReport.total_clips} · Speakers: {evalReport.unique_speakers}</div>
              <div>
                Accuracy: <strong>{evalReport.metrics.accuracy}</strong> · Macro F1:{' '}
                <strong>{evalReport.metrics.f1_macro}</strong> · Precision:{' '}
                {evalReport.metrics.precision_macro} · Recall: {evalReport.metrics.recall_macro}
              </div>
              {evalReport.warning && <div className="text-amber-700">⚠ {evalReport.warning}</div>}
            </div>
          ) : (
            <div className="text-xs text-slate-600 space-y-1.5">
              <div className="inline-block rounded bg-amber-100 text-amber-800 px-2 py-0.5 font-medium text-[11px]">
                Status: {evalReport?.status || 'lexical_baseline_only'}
              </div>
              <p>{evalReport?.message}</p>
              <p className="text-[11px] text-slate-400">{evalReport?.note}</p>
            </div>
          )}
        </div>
      </div>

      {/* One-Click Module 1 Self-Test Runner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Module 1 Automated Test Suite (One-Click)</h3>
            <p className="text-[11px] text-slate-500">Tests Hindi, English, Hinglish code-mixing, Bhojpuri, Awadhi, Braj, and Uncertainty fallback.</p>
          </div>
          <button
            onClick={async () => {
              try {
                const res = await api.runVoiceTests();
                setTestResults(res);
              } catch (e) {
                setError(e.message);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Play className="h-3.5 w-3.5" /> Run Module 1 Tests
          </button>
        </div>
        {testResults && (
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-emerald-700">
              Result: {testResults.passed} / {testResults.total} passed
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 pr-3">Test</th>
                    <th className="py-1.5 pr-3">Expected</th>
                    <th className="py-1.5 pr-3">Actual</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {testResults.results.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="py-1.5 pr-3 font-medium text-slate-800">{r.test}</td>
                      <td className="py-1.5 pr-3">{r.expected}</td>
                      <td className="py-1.5 pr-3">{r.actual}</td>
                      <td className={`py-1.5 font-semibold ${r.passed ? 'text-emerald-600' : 'text-red-600'}`}>
                        {r.passed ? 'PASS' : 'FAIL'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
