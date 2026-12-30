# 03 — Frontend Parts (Part-by-Part Guide)

All frontend code lives inside `jan-sahayak/frontend/` (React 18, Vite 5, Tailwind CSS 3, Lucide icons, Stitch **"Midnight Voice & Tricolor Clean"** theme).

---

## 1. Core App & Utilities (`src/`)
| File | Responsibility |
| :--- | :--- |
| `main.jsx` | Mounts React root wrapped inside `<I18nProvider>`. |
| `App.jsx` | Controls view flow: always opens **Landing Page** first → `Get Started` opens **Auth Card** (`Sign In \| Create Account \| User Test`) or Dashboard (if already logged in) → Main App shell with 6 tabs (`Home`, `AI Assistant`, `Registrations`, `Interpreter`, `Voice Lab`, `Schemes`), guest banner, migration toast, live status pills (`Gemini: Live`, `Web: tavily`), Globe language picker, Dark/Light toggle. |
| `api.js` | Centralized REST & SSE client (`consumeSseStream`), Bearer + `X-Guest-Session` header injection, `401` handler, **`cleanTextForSpeech()`** (strips `*`, `#`, `**`, backticks, bare URLs, `[GOV]` tags before browser TTS speaks!). |
| `historyStore.js` | Dual-mode persistence: `localStorage` (`jan_sahayak_guest_history_v1`) for Guests, backend `/api/history` for Authenticated users, plus `migrateGuestHistoryToAccount()` on login/signup. |
| `languages.js` | Authoritative frontend catalog of all **32 Indian languages** grouped into `Core` (3), `8th Schedule` (21), and `Regional` (8) with BCP-47 voice codes. |
| `index.css` | Stitch Midnight Voice dark (`#06101c`, `#0b1529`, `#1e3a5f`, `#38bdf8`, `#f97316`, `#22c55e`) & Tricolor Clean light (`#f8fafc`, `#15803d`) glassmorphism, `voice-listening-ring` pulse animation (`prefers-reduced-motion` safe). |

---

## 2. Internationalization (`src/i18n/`)
| File | Responsibility |
| :--- | :--- |
| `translations.js` | Hand-curated static UI dictionaries for **`en`, `hi`, `hi-en`, `bn`, `mr`, `ta`** + `BASE_STRINGS` template for dynamic cached translation of the remaining **26** languages. |
| `I18nProvider.jsx` | Manages `lang`, persists to `localStorage` (`jan_sahayak_ui_lang`), sets `<html lang>` & RTL `dir` (`ur`, `sd`), loads cached/live `/api/i18n/translate` packs, syncs to account via `PUT /api/auth/language` when signed in. |

---

## 3. Modular UI Components (`src/components/`)
| Component | View / Role | Key Features |
| :--- | :--- | :--- |
| `LandingPage.jsx` | First Screen | Minimal header (Brand, Globe icon, Theme, `Get Started`), Hero with AI Brain visual, 6 Core Capability cards, 5-step How It Works, clean Accessibility card with Globe picker, Footer. Zero clutter/drawers. |
| `AuthModal.jsx` | Auth Gate | **3-Tab Card (`Sign In \| Create Account \| User Test`)** + top Globe language picker translating the entire auth UI BEFORE login! `User Test` tab gives 1-click guest testing access. |
| `LanguageSelector.jsx` | Global | Sleek single **Globe (`🌐`) icon** button opening a searchable popover listing all **32 Indian languages** in native script. Used on Landing, Auth, Home, and App Header. |
| `HomeView.jsx` | Dashboard | 3-zone Stitch showcase: quick CTAs, single Globe picker, honest stats (`32`, `3,403`, `4`, `24×7`), AI Brain hero visual, 6 clickable service cards, trust strip. |
| `CitizenAssistant.jsx` | AI Assistant | Text + live Web Speech mic + audio upload, **real SSE live stage streaming**, `Cancel` button, `Live Web` toggle, clickable `[GOV]` citations, **toggleable History button (hidden by default)**, clean clean-speech TTS replay/stop, sign-in prompt for account-only M5/M6 actions. |
| `LiveStageTracker.jsx` | SSE UI | Displays real backend pipeline stages (`running`/`done`/`skipped`/`blocked`/`error`), actual `elapsed_ms`, active LLM badge (`GEMINI` / `GROQ`), and `Cancel` button. |
| `HistorySidebar.jsx` | History Panel | `New Chat`, `Search`, timestamps, inline `Rename`, `Delete`, `Clear All` (with confirmation), honest `Saved in this browser` vs `Synced to your account` badge. |
| `PipelineTrace.jsx` | Inspector | Live 6-module inspector (M1 language/dialect, M3 code-mixed token highlights & normalized numbers, M2 intent JSON, M4 schemes & rules, agent Action Log). |
| `DocumentVerifier.jsx` | Module 5 | Upload synthetic doc, opt-in Gemini Vision OCR toggle with privacy disclosure, masked PII preview, missing fields, `rapidfuzz` name mismatch indicator. |
| `ApplicationModal.jsx` | Module 6 | Editable prefilled form (no hard defaults), validation, ReportLab PDF download, simulated submission with `JS-DEMO-` tracking ID & `DEMO SUBMISSION` banner. |
| `MultilingualChatbot.jsx` | Global Buddy | Floating 32-language RAG-grounded chatbot (`KB:` & `[GOV]` `WEB:` chips), fixed mic with **`MediaRecorder` + Gemini transcription fallback**, separate **`History` icon button (hidden by default)**, `New Chat`, clean-speech TTS play/stop. |
| `TwoWayTranslator.jsx` | Interpreter | Two-way Citizen ↔ Officer live voice translator (Saffron vs Green accents), swap button, 32 languages, session-only history, voice-availability check, clean-speech TTS. |
| `VoiceLab.jsx` | Voice Lab | Judge workbench: recorder, upload, demo presets, language vs dialect probability bars, uncertainty alert, code-mixed highlighter, TTS tester, one-click live test runner, evaluation status panel. |
| `SchemesTracker.jsx` | Schemes & Tracker | Search/filter/paginate all **3,403** schemes, full detail drawer, AI Hindi/English explainer, demo application status timeline tracker. |
| `RegistrationsView.jsx` | Registrations | Browse **42** Govt + Private registration processes + generate structured step-by-step AI guides (fees, documents, steps, mistakes). |
| `ProviderBadge.jsx` | Honesty Pill | Displays transparent provider/fallback/demo labels across the UI. |
