import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Filter,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  AlertCircle,
} from 'lucide-react';
import { api, BCP47_MAP, playTtsResponse, stopTts } from '../api';
import { useI18n } from '../i18n/I18nProvider';

const EMPTY_PROFILE = {
  age: '',
  gender: 'any',
  state: 'All India / Any',
  residence: 'any',
  social_category: 'any',
  annual_income_inr: '',
  occupation: 'any',
  education_level: 'any',
  is_bpl: false,
  has_disability: false,
  has_girl_child: false,
  owns_land: false,
  no_pucca_house: false,
};

const QUICK_PROFILES = [
  {
    label: 'UP OBC Student (₹1.8L)',
    text: 'Main UP ki 19 saal ki OBC female college student hoon, annual family income 1.8 lakh hai.',
  },
  {
    label: 'BPL Farmer (2 Acres)',
    text: 'Main Bihar ka 42 saal ka kisan hoon, mere paas zameen aur BPL ration card hai, income 90000 hai.',
  },
  {
    label: 'Senior Citizen (70+)',
    text: 'Mere pita ji 72 saal ke senior citizen hain, UP mein rehte hain, annual income 1 lakh hai.',
  },
  {
    label: 'Girl Child Parent (Housing)',
    text: 'Meri beti 8 saal ki hai, hamara kaccha ghar hai aur income 1.5 lakh hai, Uttar Pradesh.',
  },
];

export function EligibilityFinder() {
  const { lang } = useI18n();
  const [states, setStates] = useState(['All India / Any', 'Uttar Pradesh', 'Bihar', 'Madhya Pradesh', 'Maharashtra', 'Tamil Nadu', 'West Bengal', 'Gujarat', 'Karnataka', 'Odisha', 'Jharkhand', 'Rajasthan']);
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [conditionText, setConditionText] = useState('');
  const [focusCat, setFocusCat] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [parseProvider, setParseProvider] = useState('');

  const recRef = useRef(null);
  const liveRef = useRef('');

  useEffect(() => {
    api.eligibilityStates().then((d) => {
      if (d?.states?.length) setStates(d.states);
    }).catch(() => {});
  }, []);

  const buildPayload = (p, catFilter = focusCat) => ({
    age: p.age === '' || p.age === null ? null : Number(p.age),
    gender: p.gender || 'any',
    state: p.state || 'All India / Any',
    residence: p.residence || 'any',
    social_category: p.social_category || 'any',
    annual_income_inr: p.annual_income_inr === '' || p.annual_income_inr === null ? null : Number(p.annual_income_inr),
    occupation: p.occupation || 'any',
    education_level: p.education_level || 'any',
    is_bpl: Boolean(p.is_bpl),
    has_disability: Boolean(p.has_disability),
    has_girl_child: Boolean(p.has_girl_child),
    owns_land: Boolean(p.owns_land),
    no_pucca_house: Boolean(p.no_pucca_house),
    focus_category: catFilter || '',
    max_results: 30,
    language: lang === 'en' ? 'en' : 'hi',
  });

  const runMatch = async (overrideProfile = profile, catFilter = focusCat) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.matchEligibility(buildPayload(overrideProfile, catFilter));
      setResult(res);
    } catch (e) {
      setError(e.message || 'Eligibility scan failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAutoParseAndCheck = async (rawTextOverride) => {
    const q = (rawTextOverride ?? conditionText).trim();
    if (!q) return;
    setParsing(true);
    setError('');
    setFocusCat('');
    try {
      const parsedRes = await api.parseEligibilityProfile(q, lang);
      const p = parsedRes?.profile || {};
      const next = {
        ...EMPTY_PROFILE,
        ...p,
        age: p.age ?? '',
        annual_income_inr: p.annual_income_inr ?? '',
      };
      setProfile(next);
      setParseProvider(parsedRes?.provider || '');
      await runMatch(next, '');
    } catch (e) {
      setError(e.message || 'Could not parse your condition.');
    } finally {
      setParsing(false);
    }
  };

  const toggleMic = () => {
    setError('');
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Use Chrome/Edge for live voice input, or type your condition below.');
      return;
    }
    try {
      liveRef.current = '';
      const rec = new SpeechRecognition();
      rec.lang = BCP47_MAP[lang] || 'hi-IN';
      rec.interimResults = true;
      rec.onresult = (ev) => {
        let txt = '';
        for (let i = 0; i < ev.results.length; i += 1) txt += ev.results[i][0].transcript + ' ';
        liveRef.current = txt.trim();
        setConditionText(liveRef.current);
      };
      rec.onerror = (ev) => {
        setError(`Mic error: ${ev.error}`);
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        const spoken = liveRef.current.trim();
        if (spoken) handleAutoParseAndCheck(spoken);
      };
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch (e) {
      setError(e.message);
      setListening(false);
    }
  };

  const updateField = (k, v) => setProfile((prev) => ({ ...prev, [k]: v }));

  const resetAll = () => {
    setProfile(EMPTY_PROFILE);
    setConditionText('');
    setFocusCat('');
    setResult(null);
    setParseProvider('');
    setError('');
    stopTts();
  };

  const isHi = lang === 'hi' || lang === 'hi-en';

  return (
    <div className="space-y-5">
      {/* Header + Natural Language / Voice Condition Box */}
      <div className="rounded-2xl border border-light-outline dark:border-dark-outline bg-white/95 dark:bg-dark-surface-card/90 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-india-green-deep dark:text-india-green" />
              {isHi ? 'मेरी पात्रता जाँचें (Check My Eligibility)' : 'Check My Eligibility — Multi-Scheme Finder'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-dark-muted-text mt-0.5">
              {isHi
                ? 'अपनी स्थिति बोलें या लिखें (या नीचे फॉर्म भरें) — हम सभी 3,403 योजनाओं व छात्रवृत्तियों में से आपके योग्य विकल्प दिखाएँगे!'
                : 'Describe your situation in voice/text (or fill the form) to scan all 3,403 schemes & scholarships you may qualify for.'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1 rounded-lg border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-ashoka-blue"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>

        {/* One-Click Example Conditions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Try:</span>
          {QUICK_PROFILES.map((qp, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setConditionText(qp.text);
                handleAutoParseAndCheck(qp.text);
              }}
              className="rounded-full border border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-ashoka-blue"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Speak or Type Your Condition */}
        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            rows={2}
            value={conditionText}
            onChange={(e) => setConditionText(e.target.value)}
            placeholder={
              isHi
                ? 'उदाहरण: "मैं UP की 19 साल की OBC छात्र हूँ, परिवार की सालाना आय 1.8 लाख है, किन योजनाओं के लिए योग्य हूँ?"'
                : 'e.g., "I am a 19-year-old OBC female student from UP with ₹1.8 lakh annual family income. What schemes am I eligible for?"'
            }
            className="flex-1 rounded-xl border border-slate-300 dark:border-dark-outline px-3 py-2 text-xs focus:border-ashoka-blue focus:outline-none"
          />
          <div className="flex sm:flex-col gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleAutoParseAndCheck()}
              disabled={parsing || loading || !conditionText.trim()}
              className="cta-voice-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {parsing ? 'Reading…' : isHi ? 'ऑटो-चेक करें' : 'Auto-Fill & Check'}
            </button>
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white ${
                listening ? 'bg-red-600 voice-listening-ring' : 'bg-saffron hover:opacity-90'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {listening ? 'Stop' : isHi ? 'बोलें' : 'Speak'}
            </button>
          </div>
        </div>

        {parseProvider && (
          <div className="text-[10px] text-india-green-deep dark:text-india-green font-semibold">
            Profile auto-filled via <span className="font-mono">{parseProvider}</span> — adjust any field below and click Find Matching Schemes.
          </div>
        )}

        {/* Structured Profile Form */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pt-2 border-t border-light-outline dark:border-dark-outline text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">State / राज्य</span>
            <select value={profile.state} onChange={(e) => updateField('state', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              {states.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Age / उम्र</span>
            <input type="number" min={0} max={115} value={profile.age} onChange={(e) => updateField('age', e.target.value)} placeholder="e.g. 19" className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs" />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Gender / लिंग</span>
            <select value={profile.gender} onChange={(e) => updateField('gender', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              <option value="any">Any</option>
              <option value="female">Female / महिला</option>
              <option value="male">Male / पुरुष</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Category / वर्ग</span>
            <select value={profile.social_category} onChange={(e) => updateField('social_category', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              <option value="any">Any</option>
              <option value="general">General</option>
              <option value="obc">OBC</option>
              <option value="sc">SC</option>
              <option value="st">ST</option>
              <option value="minority">Minority</option>
              <option value="ews">EWS</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Annual Income (₹)</span>
            <input type="number" min={0} step={5000} value={profile.annual_income_inr} onChange={(e) => updateField('annual_income_inr', e.target.value)} placeholder="e.g. 180000" className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs" />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Occupation / पेशा</span>
            <select value={profile.occupation} onChange={(e) => updateField('occupation', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              <option value="any">Any</option>
              <option value="student">Student / छात्र</option>
              <option value="farmer">Farmer / किसान</option>
              <option value="worker">Worker / Artisan</option>
              <option value="unemployed">Unemployed</option>
              <option value="business">Business / MSME</option>
              <option value="senior_citizen">Senior Citizen (60+)</option>
              <option value="homemaker">Homemaker</option>
              <option value="pregnant_woman">Pregnant Woman</option>
              <option value="salaried">Salaried</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Education</span>
            <select value={profile.education_level} onChange={(e) => updateField('education_level', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              <option value="any">Any</option>
              <option value="school">School (1–9)</option>
              <option value="class_10">Class 10</option>
              <option value="class_12">Class 12</option>
              <option value="diploma_iti">Diploma / ITI</option>
              <option value="ug">College / UG</option>
              <option value="pg">Post-Grad / PG</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Area / क्षेत्र</span>
            <select value={profile.residence} onChange={(e) => updateField('residence', e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-dark-outline px-2.5 py-1.5 text-xs">
              <option value="any">Any</option>
              <option value="rural">Rural / ग्रामीण</option>
              <option value="urban">Urban / शहरी</option>
            </select>
          </label>
        </div>

        {/* Toggle Flags */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            ['is_bpl', 'BPL / Ration Card'],
            ['has_girl_child', 'Girl Child / Daughter'],
            ['has_disability', 'Disability (PwD)'],
            ['owns_land', 'Owns Farm Land'],
            ['no_pucca_house', 'No Pucca House'],
          ].map(([key, label]) => (
            <label
              key={key}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 cursor-pointer font-medium transition ${
                profile[key]
                  ? 'border-india-green bg-india-green/15 text-india-green-deep dark:text-india-green'
                  : 'border-light-outline dark:border-dark-outline bg-slate-50 dark:bg-dark-surface-deep text-slate-600 dark:text-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={profile[key]}
                onChange={(e) => updateField(key, e.target.checked)}
                className="sr-only"
              />
              {label}
            </label>
          ))}

          <button
            type="button"
            onClick={() => runMatch(profile, focusCat)}
            disabled={loading}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-india-green-deep dark:bg-india-green px-5 py-2 text-xs font-bold text-white dark:text-dark-surface-deep hover:opacity-90 disabled:opacity-50"
          >
            <Filter className="h-3.5 w-3.5" />
            {loading ? 'Scanning 3,403 schemes…' : isHi ? 'योग्य योजनाएँ खोजें' : 'Find Matching Schemes'}
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
        )}
      </div>

      {/* Results Section */}
      {result && (
        <div className="space-y-4">
          {/* Summary Banner */}
          <div className="rounded-2xl border border-india-green/35 bg-india-green/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {result.total_matched} {isHi ? 'संभावित योग्य योजनाएँ मिलीं' : 'Potential Matching Schemes Found'}
                <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-300">
                  (scanned {result.total_scanned} · excluded {result.excluded_summary.wrong_state} other-state, {result.excluded_summary.income_above_cap} over-income)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => playTtsResponse(null, result.summary_note, isHi ? 'hi' : 'en')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-dark-surface-card border border-india-green/30 px-2.5 py-1 text-[11px] font-semibold text-india-green-deep dark:text-india-green"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Listen
                </button>
                <button
                  type="button"
                  onClick={stopTts}
                  className="rounded-lg bg-white dark:bg-dark-surface-card border border-slate-200 dark:border-dark-outline p-1 text-slate-500"
                  title="Stop"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-800 dark:text-slate-100">{result.summary_note}</p>
            <p className="text-[10px] text-amber-800 dark:text-amber-warn flex items-center gap-1">
              <AlertCircle className="h-3 w-3 shrink-0" />
              {result.disclaimer}
            </p>
          </div>

          {/* Category Filter Chips */}
          {Object.keys(result.by_category || {}).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFocusCat('');
                  runMatch(profile, '');
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  focusCat === ''
                    ? 'bg-ashoka-deep dark:bg-ashoka-blue text-white dark:text-dark-surface-deep border-transparent'
                    : 'bg-white dark:bg-dark-surface-card text-slate-700 dark:text-slate-200 border-light-outline dark:border-dark-outline'
                }`}
              >
                All ({result.total_matched})
              </button>
              {Object.entries(result.by_category).slice(0, 8).map(([cat, cnt]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setFocusCat(cat);
                    runMatch(profile, cat);
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold border ${
                    focusCat === cat
                      ? 'bg-ashoka-deep dark:bg-ashoka-blue text-white dark:text-dark-surface-deep border-transparent'
                      : 'bg-white dark:bg-dark-surface-card text-slate-700 dark:text-slate-200 border-light-outline dark:border-dark-outline'
                  }`}
                >
                  {cat} ({cnt})
                </button>
              ))}
            </div>
          )}

          {/* Scheme Match Cards */}
          <div className="grid md:grid-cols-2 gap-4">
            {result.schemes.map((sc) => (
              <div
                key={sc.scheme_id}
                className="rounded-2xl border border-light-outline dark:border-dark-outline bg-white/95 dark:bg-dark-surface-card/90 p-4 flex flex-col gap-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{sc.name}</h3>
                    <div className="text-[10px] text-slate-500 dark:text-dark-muted-text mt-0.5">
                      {sc.category} · {sc.level}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                      sc.match_level === 'strong_match'
                        ? 'bg-india-green/15 text-india-green-deep dark:text-india-green border-india-green/35'
                        : sc.match_level === 'likely_match'
                        ? 'bg-ashoka-deep/10 dark:bg-ashoka-blue/15 text-ashoka-deep dark:text-ashoka-blue border-ashoka-blue/35'
                        : 'bg-amber-warn/15 text-amber-800 dark:text-amber-warn border-amber-warn/35'
                    }`}
                  >
                    {sc.match_level === 'strong_match'
                      ? 'Strong Match'
                      : sc.match_level === 'likely_match'
                      ? 'Likely Match'
                      : 'Check Criteria'}
                  </span>
                </div>

                {/* Why You Matched Pills */}
                <div className="flex flex-wrap gap-1">
                  {sc.matched_reasons.map((r, ri) => (
                    <span
                      key={ri}
                      className="rounded-full bg-slate-100 dark:bg-dark-surface-deep border border-light-outline dark:border-dark-outline px-2 py-0.5 text-[9px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      ✓ {r}
                    </span>
                  ))}
                </div>

                {sc.summary && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                    {sc.summary}
                  </p>
                )}

                {sc.required_documents?.length > 0 && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Docs: </span>
                    {sc.required_documents.slice(0, 3).join(', ')}
                  </div>
                )}

                <div className="mt-auto pt-2 border-t border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
                  <a
                    href={sc.official_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-ashoka-deep dark:text-ashoka-blue hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Official Portal
                  </a>
                  <span className="text-[10px] font-mono text-slate-400">Score: {sc.match_score}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
