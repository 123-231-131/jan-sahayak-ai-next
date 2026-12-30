import React from 'react';
import {
  Mic,
  MessageSquare,
  Building2,
  FileText,
  Gift,
  Headphones,
  Globe2,
  ShieldCheck,
  Lock,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { LanguageSelector } from './LanguageSelector';

export function HomeView({ uiLang, darkMode, onNavigate, onSelectLang }) {
  const isHi = uiLang === 'hi';

  const services = [
    {
      icon: MessageSquare,
      accent: 'text-indigo-500 bg-indigo-500/15 border-indigo-400/30',
      title: isHi ? 'AI चैट सहायक' : 'AI Chat Assistant',
      desc: isHi ? 'तुरंत जवाब और मार्गदर्शन' : 'Instant grounded guidance',
      target: 'assistant',
    },
    {
      icon: Mic,
      accent: 'text-amber-500 bg-amber-500/15 border-amber-400/30',
      title: isHi ? 'आवाज़ आधारित सहायता' : 'Voice Assistant',
      desc: isHi ? 'बोलें और अपना काम करें' : 'Speak in regional dialects',
      target: 'voicelab',
    },
    {
      icon: Building2,
      accent: 'text-sky-500 bg-sky-500/15 border-sky-400/30',
      title: isHi ? 'सभी पंजीकरण' : 'All Registrations',
      desc: isHi ? 'सरकारी व प्राइवेट प्रक्रियाएँ' : 'Govt & private guides',
      target: 'registrations',
    },
    {
      icon: FileText,
      accent: 'text-emerald-500 bg-emerald-500/15 border-emerald-400/30',
      title: isHi ? 'आवेदन ट्रैकिंग' : 'Demo Tracking',
      desc: isHi ? 'आवेदन की स्थिति देखें' : 'Track simulated applications',
      target: 'schemes',
    },
    {
      icon: Gift,
      accent: 'text-orange-500 bg-orange-500/15 border-orange-400/30',
      title: isHi ? 'मेरी पात्रता जाँचें' : 'Check My Eligibility',
      desc: isHi ? 'अपनी स्थिति से योग्य योजनाएँ जानें' : 'Find all eligible schemes',
      target: 'eligibility',
    },
    {
      icon: Headphones,
      accent: 'text-purple-500 bg-purple-500/15 border-purple-400/30',
      title: isHi ? 'इंटरप्रेटर (A ↔ B)' : 'Live Interpreter',
      desc: isHi ? '32 भारतीय भाषाओं में अनुवाद' : 'Two-way 32-language voice',
      target: 'translator',
    },
  ];

  const stats = [
    { icon: Globe2, value: '32', label: isHi ? 'भारतीय भाषाएँ' : 'Languages' },
    { icon: CheckCircle2, value: '3,403', label: isHi ? 'सरकारी योजनाएँ' : 'Govt Schemes' },
    { icon: Sparkles, value: '4', label: isHi ? 'बोली पहचान' : 'Dialect Classes' },
    { icon: Clock, value: '24×7', label: isHi ? 'AI सहायता उपलब्ध' : 'AI Support' },
  ];

  return (
    <div className="relative overflow-hidden py-4 lg:py-8">
      {/* Stitch Concentric Soundwave Circuit-Node Motif */}
      <svg aria-hidden="true" className="pointer-events-none absolute -left-24 top-0 w-96 h-96 opacity-10 text-saffron" viewBox="0 0 200 200" fill="none">
        <path d="M160 30 A90 90 0 0 0 30 140" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M150 52 A70 70 0 0 0 52 135" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="30" cy="140" r="4" fill="currentColor" />
        <circle cx="52" cy="135" r="3.5" fill="currentColor" />
      </svg>
      <svg aria-hidden="true" className="pointer-events-none absolute -right-24 bottom-0 w-96 h-96 opacity-10 text-india-green" viewBox="0 0 200 200" fill="none">
        <path d="M40 170 A90 90 0 0 0 170 60" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M55 150 A70 70 0 0 0 150 68" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="170" cy="60" r="4" fill="currentColor" />
        <circle cx="150" cy="68" r="3.5" fill="currentColor" />
      </svg>

      {/* Main 3-Zone Hero matching Stitch Midnight Voice & Tricolor Clean */}
      <div className="grid lg:grid-cols-12 gap-6 items-center relative z-10">
        {/* LEFT: Headline, CTAs, Language Chips, Stats */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-1.5">
            <p className="text-lg sm:text-xl font-bold tracking-tight text-saffron dark:text-saffron">
              {isHi ? 'भारत की हर भाषा' : 'Every Language of India'}
            </p>
            <p className="text-lg sm:text-xl font-bold tracking-tight text-slate-800 dark:text-slate-100">
              {isHi ? 'हर नागरिक के लिए' : 'For Every Citizen'}
            </p>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-none pt-1">
              <span className="text-slate-900 dark:text-white">Jan-Sahayak </span>
              <span className="text-saffron">AI</span>
            </h1>
            <p className="text-base sm:text-lg font-semibold text-slate-700 dark:text-slate-200 pt-1">
              {isHi ? 'आपका डिजिटल साथी' : 'Your Digital Companion'}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md pt-1">
              {isHi
                ? 'सरकारी जानकारी, पात्रता जांच, दस्तावेज़ सहायता और लाइव अनुवाद — अब आपकी अपनी भाषा में, आवाज़ या टेक्स्ट से।'
                : 'Verified government scheme guidance, eligibility checks, document consistency, and live voice translation in your own language.'}
            </p>
          </div>

          {/* Primary CTAs */}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => onNavigate('translator')}
              className="cta-voice-btn inline-flex items-center gap-2.5 rounded-xl px-5 py-3 text-left text-white transition hover:scale-[1.02]"
            >
              <Mic className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-xs font-bold leading-tight">
                  {isHi ? 'आवाज़ से बात करें' : 'Voice Assistant'}
                </div>
                <div className="text-[10px] opacity-85">
                  {isHi ? 'Voice Interpreter' : 'आवाज़ से बात करें'}
                </div>
              </div>
            </button>

            <button
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-slate-300 dark:border-sky-400/35 bg-white/80 dark:bg-slate-900/60 px-5 py-3 text-left text-slate-900 dark:text-white backdrop-blur hover:border-brand-600 transition hover:scale-[1.02]"
            >
              <MessageSquare className="h-5 w-5 shrink-0 text-brand-600 dark:text-sky-400" />
              <div>
                <div className="text-xs font-bold leading-tight">
                  {isHi ? 'चैट शुरू करें' : 'Start Chat'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isHi ? 'Citizen Assistant' : 'चैट शुरू करें'}
                </div>
              </div>
            </button>
          </div>

          {/* Sleek Single Globe Icon Language Picker (32 languages popover) */}
          <div className="pt-1 flex items-center gap-2.5">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {isHi ? 'भाषा चुनें:' : 'Choose Language:'}
            </span>
            <LanguageSelector showLabel />
          </div>

          {/* Honest Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {stats.map((st, idx) => {
              const Icon = st.icon;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white/85 dark:bg-slate-900/65 px-2.5 py-2.5 backdrop-blur flex items-center gap-2"
                >
                  <Icon className="h-4 w-4 shrink-0 text-indiaGreen dark:text-sky-400" />
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white leading-none">
                      {st.value}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {st.label}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CENTER: AI Brain + Ashoka Chakra + Indian Skyline Artwork */}
        <div className="lg:col-span-3 flex items-center justify-center relative">
          <img
            src={darkMode ? '/hero-brain-dark.jpg' : '/hero-brain-light.jpg'}
            alt="Jan-Sahayak AI Brain with Ashoka Chakra and Indian Skyline"
            className={`hero-art-mask w-full max-w-md lg:max-w-none lg:scale-125 object-contain select-none pointer-events-none ${
              darkMode ? 'mix-blend-screen' : 'mix-blend-multiply'
            }`}
          />
        </div>

        {/* RIGHT: What We Provide (6 cards) + Trust Banner */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-sky-400/20 bg-white/85 dark:bg-[#081226]/80 backdrop-blur-md p-4 shadow-lg">
            <h2 className="text-sm font-bold text-center text-slate-900 dark:text-white mb-3">
              {isHi ? 'हम क्या प्रदान करते हैं' : 'What We Provide'}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {services.map((svc, idx) => {
                const Icon = svc.icon;
                return (
                  <button
                    key={idx}
                    onClick={() => onNavigate(svc.target)}
                    className="glass-service-card rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/70 p-3 text-center flex flex-col items-center gap-1.5"
                  >
                    <div className={`h-9 w-9 rounded-xl border flex items-center justify-center ${svc.accent}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">
                      {svc.title}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                      {svc.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-sky-400/20 bg-white/85 dark:bg-[#081226]/80 backdrop-blur-md p-4 shadow-lg">
            <h3 className="text-xs font-bold text-center text-slate-900 dark:text-white mb-3">
              {isHi ? 'विश्वसनीय. सुरक्षित. आपके लिए.' : 'Trusted. Secure. Built for You.'}
            </h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="space-y-1">
                <Lock className="h-4 w-4 mx-auto text-amber-500" />
                <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100">
                  {isHi ? 'PII मास्क सुरक्षा' : 'PII Masking'}
                </div>
                <div className="text-[9px] text-slate-500">
                  {isHi ? 'आधार स्वतः मास्क' : 'Auto-masked IDs'}
                </div>
              </div>
              <div className="space-y-1">
                <CheckCircle2 className="h-4 w-4 mx-auto text-emerald-500" />
                <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100">
                  {isHi ? 'सत्यापित स्रोत' : 'Verified Sources'}
                </div>
                <div className="text-[9px] text-slate-500">
                  {isHi ? 'आधिकारिक URL' : 'Official portals'}
                </div>
              </div>
              <div className="space-y-1">
                <ShieldCheck className="h-4 w-4 mx-auto text-sky-500" />
                <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100">
                  {isHi ? 'गोपनीयता नियंत्रण' : 'Privacy First'}
                </div>
                <div className="text-[9px] text-slate-500">
                  {isHi ? 'टेम्प फ़ाइल डिलीट' : 'Zero doc retention'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
