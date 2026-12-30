import React from 'react';
import {
  ArrowRight,
  FileCheck2,
  MessageSquare,
  Mic,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSelector } from './LanguageSelector';

export function LandingPage({ darkMode, onToggleDarkMode, onGetStarted }) {
  const { t } = useI18n();

  const features = [
    { icon: MessageSquare, color: 'text-ashoka-deep dark:text-ashoka-blue bg-ashoka-deep/10 dark:bg-ashoka-blue/15 border-ashoka-blue/30', title: t('landing.feat1Title'), desc: t('landing.feat1Desc') },
    { icon: Mic, color: 'text-saffron bg-saffron/10 border-saffron/30', title: t('landing.feat2Title'), desc: t('landing.feat2Desc') },
    { icon: Search, color: 'text-india-green-deep dark:text-india-green bg-india-green/10 border-india-green/30', title: t('landing.feat3Title'), desc: t('landing.feat3Desc') },
    { icon: ShieldCheck, color: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-400/30', title: t('landing.feat4Title'), desc: t('landing.feat4Desc') },
    { icon: FileCheck2, color: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-400/30', title: t('landing.feat5Title'), desc: t('landing.feat5Desc') },
    { icon: Sparkles, color: 'text-amber-600 dark:text-amber-warn bg-amber-warn/10 border-amber-warn/30', title: t('landing.feat6Title'), desc: t('landing.feat6Desc') },
  ];

  const steps = [
    { title: t('landing.step1Title'), desc: t('landing.step1Desc') },
    { title: t('landing.step2Title'), desc: t('landing.step2Desc') },
    { title: t('landing.step3Title'), desc: t('landing.step3Desc') },
    { title: t('landing.step4Title'), desc: t('landing.step4Desc') },
    { title: t('landing.step5Title'), desc: t('landing.step5Desc') },
  ];

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-hidden">
      {/* Persistent Civic Disclosure Strip */}
      <div className="bg-crimson text-on-crimson text-[10px] font-semibold px-4 py-1.5 text-center tracking-wide">
        {t('brand.banner')}
      </div>

      {/* Minimal, Clutter-Free Landing Header (only Brand + Globe Icon + Theme + Get Started) */}
      <header className="sticky top-0 z-30 border-b border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface/85 backdrop-blur-xl">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="h-10 w-10 rounded-xl bg-navy-badge p-1 border border-ashoka-blue/35 overflow-hidden">
              <img src="/jan-sahayak-logo.png" alt="Jan-Sahayak AI" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900 dark:text-white leading-none">
                Jan-Sahayak <span className="text-saffron">AI</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-dark-muted-text mt-0.5">
                {t('brand.tagline')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSelector />
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="inline-flex items-center justify-center h-9 w-9 rounded-full border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-muted text-slate-700 dark:text-amber-warn hover:border-ashoka-blue transition"
              title={darkMode ? 'Light Mode' : 'Dark Mode'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="cta-voice-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white hover:opacity-95 transition"
            >
              <span>{t('landing.ctaPrimary')}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Subtle Soundwave Arcs */}
      <svg aria-hidden="true" className="pointer-events-none fixed -left-24 top-20 w-96 h-96 opacity-10 text-saffron" viewBox="0 0 200 200" fill="none">
        <path d="M160 30 A90 90 0 0 0 30 140" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M150 52 A70 70 0 0 0 52 135" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="30" cy="140" r="4" fill="currentColor" />
      </svg>
      <svg aria-hidden="true" className="pointer-events-none fixed -right-24 bottom-16 w-96 h-96 opacity-10 text-india-green" viewBox="0 0 200 200" fill="none">
        <path d="M40 170 A90 90 0 0 0 170 60" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M55 150 A70 70 0 0 0 150 68" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="170" cy="60" r="4" fill="currentColor" />
      </svg>

      {/* CLEAN HERO SECTION (no side panels, no extra drawers, single focused CTA) */}
      <section className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-8 items-center relative z-10">
        <div className="lg:col-span-7 space-y-6">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('landing.title')}
          </h1>

          <p className="text-base font-bold text-ashoka-deep dark:text-ashoka-blue">
            Jan-Sahayak <span className="text-saffron">AI</span> — {t('brand.tagline')}
          </p>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            {t('landing.subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGetStarted}
              className="cta-voice-btn inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold text-white transition hover:scale-[1.02]"
            >
              <span>{t('landing.ctaPrimary')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 max-w-xl">
            {[
              { val: '32', lbl: 'Indian Languages' },
              { val: '3,403', lbl: 'Govt Schemes' },
              { val: '4', lbl: 'Dialect Classes' },
              { val: 'Live', lbl: '.gov.in Search' },
            ].map((s, i) => (
              <div
                key={i}
                className="rounded-xl border border-light-outline dark:border-dark-outline bg-white/85 dark:bg-dark-surface-card/80 p-3 text-center"
              >
                <div className="text-lg font-extrabold text-slate-900 dark:text-white font-mono">{s.val}</div>
                <div className="text-[10px] text-slate-500 dark:text-dark-muted-text">{s.lbl}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 flex items-center justify-center">
          <img
            src={darkMode ? '/hero-brain-dark.jpg' : '/hero-brain-light.jpg'}
            alt="Jan-Sahayak AI"
            className={`hero-art-mask w-full max-w-md object-contain select-none pointer-events-none ${
              darkMode ? 'mix-blend-screen' : 'mix-blend-multiply'
            }`}
          />
        </div>
      </section>

      {/* CORE CAPABILITIES */}
      <section id="features" className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 py-10 space-y-6">
        <div className="text-center space-y-1.5 max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('landing.featuresTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-dark-muted-text">
            {t('landing.featuresSubtitle')}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((f, idx) => {
            const Icon = f.icon;
            return (
              <div
                key={idx}
                className="glass-service-card rounded-2xl border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-card/85 p-5 space-y-2.5"
              >
                <div className={`h-10 w-10 rounded-xl border flex items-center justify-center ${f.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 py-10 space-y-6">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-center text-slate-900 dark:text-white">
          {t('landing.howTitle')}
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {steps.map((st, i) => (
            <div
              key={i}
              className="rounded-xl border border-light-outline dark:border-dark-outline bg-white/85 dark:bg-dark-surface-card/80 p-4 space-y-1.5"
            >
              <div className="text-xs font-extrabold text-ashoka-deep dark:text-ashoka-blue">{st.title}</div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ACCESSIBILITY — Clean single Globe Icon Picker (no inline cluttered language list!) */}
      <section id="accessibility" className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 py-10">
        <div className="rounded-2xl border border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface-card/85 p-8 text-center space-y-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('landing.accessTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
            {t('landing.accessDesc')}
          </p>
          <div className="flex justify-center pt-1">
            <LanguageSelector showLabel />
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="mt-auto border-t border-light-outline dark:border-dark-outline bg-white/80 dark:bg-dark-surface/85 py-6">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-dark-muted-text">
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            <a href="#features" className="hover:text-ashoka-blue">{t('landing.footerAbout')}</a>
            <a href="#features" className="hover:text-ashoka-blue">{t('landing.footerFeatures')}</a>
            <a href="#accessibility" className="hover:text-ashoka-blue">{t('landing.footerPrivacy')}</a>
          </div>
          <div className="text-[11px] text-center sm:text-right">{t('brand.footer')}</div>
        </div>
      </footer>
    </div>
  );
}
