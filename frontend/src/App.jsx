import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  Database,
  Globe,
  Home,
  LogIn,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import {
  api,
  getAuthToken,
  getGuestSessionId,
  onUnauthorized,
  setAuthToken,
  setGuestSessionId,
} from './api';
import { useI18n } from './i18n/I18nProvider';
import { LanguageSelector } from './components/LanguageSelector';
import { migrateGuestHistoryToAccount } from './historyStore';
import { LandingPage } from './components/LandingPage';
import { HomeView } from './components/HomeView';
import { EligibilityFinder } from './components/EligibilityFinder';
import { CitizenAssistant } from './components/CitizenAssistant';
import { VoiceLab } from './components/VoiceLab';
import { TwoWayTranslator } from './components/TwoWayTranslator';
import { SchemesTracker } from './components/SchemesTracker';
import { RegistrationsView } from './components/RegistrationsView';
import { MultilingualChatbot } from './components/MultilingualChatbot';
import { AuthModal } from './components/AuthModal';

export default function App() {
  const { lang, setLang, t } = useI18n();
  // entryView: 'landing' | 'auth' | 'app'
  const [entryView, setEntryView] = useState('landing');
  const [tab, setTab] = useState('home');
  const [health, setHealth] = useState(null);
  const [trackerRefresh, setTrackerRefresh] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('jan_sahayak_theme');
    return saved ? saved === 'dark' : true;
  });
  const [user, setUser] = useState(null);
  const [guestMode, setGuestMode] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [toast, setToast] = useState('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('jan_sahayak_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    onUnauthorized(() => {
      setUser(null);
      if (!getGuestSessionId()) {
        setEntryView('auth');
      }
    });
    api.health().then(setHealth).catch(() => setHealth({ status: 'offline' }));

    if (getAuthToken()) {
      api
        .me()
        .then((res) => {
          setUser(res.user);
          setGuestMode(false);
          if (res.user?.preferred_language && !localStorage.getItem('jan_sahayak_ui_lang')) {
            setLang(res.user.preferred_language);
          }
          // Always open on Landing Page first as requested; clicking Get Started jumps straight to Dashboard!
          setEntryView('landing');
        })
        .catch(() => {
          setAuthToken('');
          setUser(null);
          if (getGuestSessionId()) {
            setGuestMode(true);
          }
          setEntryView('landing');
        })
        .finally(() => setAuthChecking(false));
    } else if (getGuestSessionId()) {
      setGuestMode(true);
      setEntryView('landing');
      setAuthChecking(false);
    } else {
      setEntryView('landing');
      setAuthChecking(false);
    }
  }, []);

  const handleEnterGuestMode = async () => {
    try {
      let gid = getGuestSessionId();
      if (!gid) {
        const res = await api.createGuestSession();
        gid = res.guest_session_id;
        setGuestSessionId(gid);
      }
      setGuestMode(true);
      setUser(null);
      setTab('assistant'); // Directly open User Testing / AI Assistant!
      setEntryView('app');
    } catch {
      // Fallback client-side opaque format if health check momentarily offline
      setToast('Backend unavailable — please retry starting guest session.');
    }
  };

  const handleAuthenticated = async (u) => {
    setUser(u);
    setGuestMode(false);
    setGuestSessionId('');
    if (u?.preferred_language) {
      setLang(u.preferred_language);
    }
    try {
      const mig = await migrateGuestHistoryToAccount();
      if (mig?.imported > 0) {
        setToast(`${t('auth.migratedToast')} (${mig.imported})`);
      }
    } catch {
      // Do not block login if migration had a transient error
    }
    setTab('home');
    setEntryView('app');
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setAuthToken('');
    setUser(null);
    setGuestMode(false);
    setEntryView('landing');
  };

  const navItems = [
    { id: 'home', label: t('nav.home'), icon: Home },
    { id: 'assistant', label: t('nav.assistant'), icon: MessageSquare },
    { id: 'eligibility', label: t('nav.eligibility'), icon: CheckCircle2 },
    { id: 'registrations', label: t('nav.registrations'), icon: ClipboardList },
    { id: 'translator', label: t('nav.interpreter'), icon: ArrowLeftRight },
    { id: 'voicelab', label: t('nav.voicelab'), icon: Mic },
    { id: 'schemes', label: t('nav.schemes'), icon: Database },
  ];

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        {t('common.loading')}
      </div>
    );
  }

  // 1. First visit (or refresh) -> ALWAYS open clean focused Landing Page first!
  if (entryView === 'landing') {
    return (
      <LandingPage
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onGetStarted={() => setEntryView(user ? 'app' : 'auth')}
      />
    );
  }

  // 2. Authentication Screen (with full 32-language selector + Guest shortcut!)
  if (entryView === 'auth' || (!user && !guestMode)) {
    return (
      <AuthModal
        onAuthenticated={handleAuthenticated}
        onContinueGuest={handleEnterGuestMode}
        onBackToLanding={() => setEntryView('landing')}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  const isAuthenticated = Boolean(user);

  // 3. Main Application Shell (Guest Testing OR Authenticated Account!)
  return (
    <div className="min-h-screen flex flex-col">
      {/* Persistent Honest Prototype Disclosure Strip */}
      <div className="bg-crimson text-on-crimson text-[10px] font-semibold px-4 py-1.5 text-center flex items-center justify-center gap-1.5 tracking-wide">
        <AlertTriangle className="h-3 w-3 shrink-0" />
        {t('brand.banner')}
      </div>

      {/* Non-intrusive Guest Testing Bar */}
      {!isAuthenticated && guestMode && (
        <div className="bg-amber-warn/15 border-b border-amber-warn/30 px-4 py-1.5 text-[11px] flex flex-wrap items-center justify-center gap-3 text-amber-900 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <UserCheck className="h-3.5 w-3.5" />
            <strong>{t('guest.badge')}:</strong> {t('guest.banner')}
          </span>
          <button
            type="button"
            onClick={() => setEntryView('auth')}
            className="inline-flex items-center gap-1 rounded-full bg-brand-600 dark:bg-ashoka-blue px-3 py-0.5 text-[10px] font-bold text-white dark:text-dark-surface-deep hover:opacity-90"
          >
            <LogIn className="h-3 w-3" />
            {t('guest.signInCta')}
          </button>
        </div>
      )}

      {/* Toast Notification (e.g. Guest History Migration Confirmed) */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 rounded-xl border border-india-green/40 bg-india-green-deep text-white px-4 py-2.5 text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* Sleek Glassmorphic Header */}
      <header className="sticky top-0 z-30 border-b border-light-outline dark:border-dark-outline bg-white/90 dark:bg-dark-surface/85 backdrop-blur-xl">
        <div className="max-w-[1360px] mx-auto px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Brand Emblem (clicks back to Landing Overview) */}
          <button onClick={() => setEntryView('landing')} className="flex items-center gap-2.5 text-left shrink-0" title={t('nav.landing')}>
            <div className="h-10 w-10 rounded-xl bg-navy-badge p-1 border border-ashoka-blue/35 flex items-center justify-center overflow-hidden shadow-md">
              <img src="/jan-sahayak-logo.png" alt="Jan-Sahayak AI" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900 dark:text-white leading-none tracking-tight">
                Jan-Sahayak <span className="text-saffron">AI</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-dark-muted-text mt-0.5">
                {t('brand.tagline')}
              </div>
            </div>
          </button>

          {/* Center Nav */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-ashoka-deep/10 dark:bg-ashoka-blue/15 text-ashoka-deep dark:text-ashoka-blue border border-ashoka-deep/25 dark:border-ashoka-blue/35'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-dark-surface-muted border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Live Status + 32-Language Selector + Theme + Account */}
          <div className="flex flex-wrap items-center gap-2">
            {health?.status === 'ok' ? (
              <>
                <span
                  className={`hidden xl:inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                    health.providers.gemini_configured
                      ? 'bg-india-green-deep/10 dark:bg-india-green/15 text-india-green-deep dark:text-india-green border-india-green-deep/30 dark:border-india-green/30'
                      : 'bg-amber-warn/15 text-amber-800 dark:text-amber-warn border-amber-warn/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      health.providers.gemini_configured ? 'bg-india-green animate-pulse' : 'bg-amber-warn'
                    }`}
                  />
                  Gemini: {health.providers.gemini_configured ? 'Live' : 'Fallback'}
                </span>
                {health.providers.web_search_configured && (
                  <span className="hidden 2xl:inline-flex items-center gap-1 rounded-full bg-ashoka-deep/10 dark:bg-ashoka-blue/15 text-ashoka-deep dark:text-ashoka-blue border border-ashoka-deep/25 dark:border-ashoka-blue/30 px-2.5 py-0.5 text-[10px] font-semibold">
                    <Globe className="h-2.5 w-2.5" />
                    Web: {health.providers.web_search_provider}
                  </span>
                )}
              </>
            ) : (
              <span className="rounded-full bg-red-50 text-red-700 border border-red-200 px-2.5 py-0.5 text-[10px] font-semibold">
                Offline
              </span>
            )}

            <LanguageSelector />

            <button
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex items-center gap-1 rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface-muted dark:bg-dark-surface-muted p-1.5 text-slate-700 dark:text-amber-warn hover:border-ashoka-blue"
              title={darkMode ? 'Light Mode' : 'Dark Mode'}
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {isAuthenticated ? (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-warn/15 dark:bg-amber-warn/20 border border-amber-warn/40 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-warn">
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[95px] truncate">{user.name}</span>
                <button
                  onClick={handleLogout}
                  title={t('nav.signOut')}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-amber-warn/25"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setEntryView('auth')}
                className="inline-flex items-center gap-1 rounded-full bg-brand-600 dark:bg-ashoka-blue px-3 py-1 text-xs font-bold text-white dark:text-dark-surface-deep hover:opacity-90"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t('nav.signIn')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 lg:px-6 py-5">
        {tab === 'home' && (
          <HomeView
            uiLang={lang}
            darkMode={darkMode}
            onNavigate={(tId) => setTab(tId)}
            onSelectLang={(code) => setLang(code)}
          />
        )}
        {tab === 'eligibility' && <EligibilityFinder />}
        {tab === 'assistant' && (
          <CitizenAssistant
            isAuthenticated={isAuthenticated}
            onRequestAuth={() => setEntryView('auth')}
            onApplicationCreated={() => setTrackerRefresh((k) => k + 1)}
          />
        )}
        {tab === 'registrations' && <RegistrationsView uiLang={lang} />}
        {tab === 'translator' && <TwoWayTranslator />}
        {tab === 'voicelab' && <VoiceLab />}
        {tab === 'schemes' && <SchemesTracker refreshKey={trackerRefresh} />}
      </main>

      <footer className="border-t border-light-outline dark:border-dark-outline bg-white/70 dark:bg-dark-surface/70 py-3 text-center text-[11px] text-slate-500 dark:text-dark-muted-text">
        {t('brand.footer')}
      </footer>

      <MultilingualChatbot uiLang={lang} />
    </div>
  );
}
