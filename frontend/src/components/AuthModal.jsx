import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  LogIn,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSelector } from './LanguageSelector';

export function AuthModal({ onAuthenticated, onContinueGuest, onBackToLanding, darkMode, onToggleDarkMode }) {
  const { t, lang } = useI18n();
  // Clean 3-tab auth card: Sign In | Create Account | User Test (Guest!)
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'guest'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res =
        mode === 'register'
          ? await api.register({
              name,
              email,
              phone,
              password,
              preferred_language: lang,
            })
          : await api.login({ identifier, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || t('auth.errorGeneric'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden">
      {/* Persistent Disclosure Strip */}
      <div className="bg-crimson text-on-crimson text-[10px] font-semibold px-4 py-1.5 text-center tracking-wide">
        {t('brand.banner')}
      </div>

      {/* Top Auth Bar: Back + Sleek Globe Icon Language Picker + Theme */}
      <div className="max-w-6xl w-full mx-auto px-4 pt-4 flex items-center justify-between gap-2 relative z-20">
        {onBackToLanding ? (
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-white/85 dark:bg-dark-surface-card/80 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-ashoka-blue"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('auth.backLanding')}
          </button>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2">
          <LanguageSelector />
          {onToggleDarkMode && (
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="inline-flex items-center justify-center h-9 w-9 rounded-full border border-light-outline dark:border-dark-outline bg-white/85 dark:bg-dark-surface-card/80 text-slate-600 dark:text-amber-warn"
              title="Toggle Dark / Light Mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Subtle Soundwave Arcs */}
      <svg aria-hidden="true" className="pointer-events-none fixed -left-20 top-14 w-96 h-96 opacity-15 text-saffron" viewBox="0 0 200 200" fill="none">
        <path d="M160 30 A90 90 0 0 0 30 140" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M150 52 A70 70 0 0 0 52 135" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="30" cy="140" r="4" fill="currentColor" />
      </svg>
      <svg aria-hidden="true" className="pointer-events-none fixed -right-16 bottom-12 w-96 h-96 opacity-15 text-india-green" viewBox="0 0 200 200" fill="none">
        <path d="M40 170 A90 90 0 0 0 170 60" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M55 150 A70 70 0 0 0 150 68" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="170" cy="60" r="4" fill="currentColor" />
      </svg>

      <div className="flex-1 flex items-center justify-center p-4 lg:p-8 relative z-10">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 items-center">
          {/* Left Branding Panel */}
          <div className="lg:col-span-6 text-center lg:text-left space-y-4">
            <div className="inline-flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-navy-badge p-1 border border-ashoka-blue/35 flex items-center justify-center overflow-hidden shadow-lg">
                <img src="/jan-sahayak-logo.png" alt="Jan-Sahayak AI" className="h-full w-full object-contain" />
              </div>
              <div className="text-left">
                <div className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                  Jan-Sahayak <span className="text-saffron">AI</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-dark-muted-text mt-0.5">
                  {t('brand.tagline')}
                </div>
              </div>
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight text-slate-900 dark:text-white">
              {t('landing.title')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto lg:mx-0">
              {t('auth.subtitle')}
            </p>

            <img
              src={darkMode ? '/hero-brain-dark.jpg' : '/hero-brain-light.jpg'}
              alt="Jan-Sahayak AI Brain"
              className={`hero-art-mask w-full max-w-md mx-auto lg:mx-0 object-contain select-none pointer-events-none ${
                darkMode ? 'mix-blend-screen' : 'mix-blend-multiply'
              }`}
            />
          </div>

          {/* Right Auth Card: [ Sign In | Create Account | User Test ] */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto rounded-2xl border border-light-outline dark:border-dark-outline bg-white/95 dark:bg-dark-surface-card/90 backdrop-blur-xl shadow-2xl overflow-hidden">
            <div className="border-b border-light-outline dark:border-dark-outline px-5 py-3.5">
              <h1 className="text-sm font-bold text-slate-900 dark:text-white">
                {mode === 'login'
                  ? t('auth.signInTitle')
                  : mode === 'register'
                  ? t('auth.registerTitle')
                  : t('guest.badge')}
              </h1>
              <p className="text-[10px] text-slate-500 dark:text-dark-muted-text mt-0.5">
                {mode === 'guest' ? t('landing.guestNote') : t('auth.infoBanner')}
              </p>
            </div>

            <div className="p-5 space-y-4">
              {/* 3-Tab Switcher right inside Login/Sign Up card! */}
              <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-[11px] font-semibold gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`rounded-lg py-1.5 transition ${
                    mode === 'login'
                      ? 'bg-white dark:bg-ashoka-blue/20 text-brand-700 dark:text-ashoka-blue shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('auth.tabSignIn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`rounded-lg py-1.5 transition ${
                    mode === 'register'
                      ? 'bg-white dark:bg-ashoka-blue/20 text-brand-700 dark:text-ashoka-blue shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('auth.tabRegister')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('guest');
                    setError('');
                  }}
                  className={`rounded-lg py-1.5 transition ${
                    mode === 'guest'
                      ? 'bg-india-green-deep/15 dark:bg-india-green/20 text-india-green-deep dark:text-india-green shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  User Test
                </button>
              </div>

              {mode === 'guest' ? (
                <div className="space-y-4 py-2">
                  <div className="rounded-xl border border-india-green-deep/30 dark:border-india-green/35 bg-india-green/10 p-4 space-y-2.5 text-xs text-slate-800 dark:text-slate-100">
                    <div className="font-bold text-india-green-deep dark:text-india-green flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 shrink-0" />
                      <span>{t('nav.tryGuest')}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {t('guest.banner')}
                    </p>
                    <ul className="space-y-1 text-[11px]">
                      <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-india-green" /> AI Assistant &amp; Voice Lab</li>
                      <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-india-green" /> 3,403 Govt Schemes &amp; Live .gov.in Search</li>
                      <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-india-green" /> 32-Language Two-Way Interpreter</li>
                      <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-india-green" /> Local Chat History (auto-migrates on Sign Up!)</li>
                    </ul>
                  </div>

                  {onContinueGuest && (
                    <button
                      type="button"
                      onClick={onContinueGuest}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-india-green-deep dark:bg-india-green py-3 text-xs font-bold text-white dark:text-dark-surface-deep hover:opacity-90 transition"
                    >
                      <UserCheck className="h-4 w-4" />
                      <span>{t('auth.guestBtn')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 rounded-lg bg-brand-50 border border-brand-200 px-3 py-2 text-[11px] text-brand-700">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>{t('auth.infoBanner')}</span>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-3 text-xs">
                    {mode === 'register' ? (
                      <>
                        <label className="block">
                          <span className="font-medium text-slate-700">{t('auth.fullName')}</span>
                          <input
                            required
                            minLength={2}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder={t('auth.fullNamePlaceholder')}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="font-medium text-slate-700">{t('auth.email')}</span>
                          <input
                            required
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder={t('auth.emailPlaceholder')}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="font-medium text-slate-700">{t('auth.phone')}</span>
                          <input
                            required
                            type="tel"
                            minLength={10}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder={t('auth.phonePlaceholder')}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                          />
                        </label>
                      </>
                    ) : (
                      <label className="block">
                        <span className="font-medium text-slate-700">{t('auth.identifier')}</span>
                        <input
                          required
                          minLength={4}
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder={t('auth.identifierPlaceholder')}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                        />
                      </label>
                    )}

                    <label className="block">
                      <span className="font-medium text-slate-700">{t('auth.password')}</span>
                      <input
                        required
                        type="password"
                        minLength={mode === 'register' ? 6 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? t('auth.passwordPlaceholderReg') : t('auth.passwordPlaceholderLogin')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                      />
                    </label>

                    {error && (
                      <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-red-700">{error}</div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="cta-voice-btn w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {mode === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                      {loading ? t('auth.loading') : mode === 'login' ? t('auth.submitSignIn') : t('auth.submitRegister')}
                    </button>
                  </form>
                </>
              )}

              <p className="text-[10px] text-slate-500 text-center flex items-center justify-center gap-1">
                <Lock className="h-3 w-3" />
                {t('auth.localNotice')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
