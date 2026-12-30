# 06 — Setup, Run Instructions & Verified Testing Report

---

## 1. Environment Variables (`jan-sahayak/backend/.env`)
Copy `backend/.env.example` to `backend/.env` and fill in your own keys (never commit `.env`!):

| Variable | Required? | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Recommended | Primary LLM (model configured by `GEMINI_MODEL=gemini-3.5-flash-lite`) |
| `GROQ_API_KEY` | Optional Backup | Auto-fallback LLM on Gemini `429`/`5xx`/timeout (`GROQ_MODEL=qwen/qwen3.8-27b`) |
| `TAVILY_API_KEY` | Recommended | Primary live `.gov.in` web search (`1,000` free credits/mo) |
| `SERPER_API_KEY` | Optional Failover | Automatic Google SERP failover (`2,500` free trial queries) |
| `SEARCH_PROVIDER` | Default `auto` | `auto \| tavily \| serper \| off` |
| `AUTH_SECRET` | Auto-generated | 64-char random hex secret signing HMAC-SHA256 tokens |
| `ENABLE_MODERATION` | Default `true` | Enables prompt-injection, exfiltration, abuse & forgery guard |
| `BHASHINI_USER_ID` / `BHASHINI_API_KEY` | Optional (Planned) | Enables live BHASHINI adapter (currently disabled stub) |

---

## 2. How to Run
- **One-click Windows launch:** Run `jan-sahayak\START_JAN_SAHAYAK.bat`.
- **Manual launch:**
  ```powershell
  # Terminal 1 — Backend (http://127.0.0.1:8000)
  jan-sahayak\backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir jan-sahayak\backend --host 127.0.0.1 --port 8000

  # Terminal 2 — Frontend (http://localhost:5173)
  npm run dev --prefix jan-sahayak\frontend
  ```
- **Production frontend build:** `npm run build --prefix jan-sahayak\frontend` (latest verified: `1597 modules`, `0` errors).
- **Important Voice Tip:** Open `http://localhost:5173` in **Google Chrome or Microsoft Edge** and click **Allow Microphone** for live `SpeechRecognition` (IDE embedded preview panes often block microphone access).

---

## 3. Verified Accuracy & Test Summary (All Runs Executed Live)

| Test Suite | Score | Key Verified Outcomes |
| :--- | :---: | :--- |
| **24-Question Live Accuracy Benchmark** | **`24 / 24` (`100.0%`)** | Local KB `6/6` (0 Tavily credits), Live Web `4/4` (4 `.gov.in` each), Anti-Hallucination `3/3` (`biryani`/`Mars` 0 credits, fake iPhone rejected), Dialects/Numbers/PII `4/4` (Bhojpuri `0.834`, honest Awadhi `Uncertain 0.515`, Aadhaar masked, `२,५०,००० -> 250000`), Interpreter `4/4`, Multilingual Chatbot `3/3`. Avg latency: `6.96s`. |
| **SSE + Groq + Moderation Upgrade Suite** | **`10 / 10` (`100.0%`)** | Normal Gemini JSON, `429`→Groq failover (skips `400`), dual-outage error, all 9 real SSE stages (`web_skipped=True` honest), disconnect cancellation, 4/4 injections blocked + `<untrusted_data>` fence, EN+HI profanity & forgery blocked + output secret scrubbing, 5/5 civic queries allowed, chatbot injection block, PII masking. |
| **Guest + History + Migration + i18n Suite** | **`11 / 11` (`100.0%`)** | `32` languages API, guest session created, guest allowed on testing (`200`) & blocked on private/admin (`401`), idempotent Guest→Account migration (`imp1=2, imp2=0/skipped=2`), cross-user isolation (`404`), PII masking in saved history, account language sync (`ta`), live Gujarati AI UI translation. |
| **Full Module-by-Module System Audit** | **`24 / 24` (`100.0%`)** | Health, `3,403` KB search/detail/AI explain, `42` Registrations + Hindi GST guide, Voice Lab Bhojpuri ID, **8/8 brand-new unseen scheme SSE queries** (`Sukanya Samriddhi`, `APY`, `Lakhpati Didi`, `Stand-Up India`, `Ujjwala`, `Ayushman 70+`, fake MacBook rejected, IPL 0 credits), Interpreter `3/3`, **live Groq failover fired in production on Kannada + Live Web**, PDF (`%PDF`), synthetic Aadhaar consistency check. |
| **Clean Speech TTS Check** | **PASS** | `cleanTextForSpeech()` strips `*`, `#`, `**`, backticks, bare URLs & `[GOV]` tags (`PASS_NO_SYMBOLS`). |
| **Frontend Browser Visual Verification** | **PASS** | Minimal Landing Page, single Globe 32-language popover, Auth 3-tab card (`Sign In \| Create Account \| User Test`), Dark (`Midnight Voice`) & Light (`Tricolor Clean`) themes, `0` console errors, `0` failed network requests. |

---

## 4. Honest Known Limitations & Future Work
- **BHASHINI / IndicConformer:** Live ULCA/Dhruva keys not yet configured (clean disabled stub ready to plug in).
- **Acoustic Dialect ML Classifier:** Currently `insufficient_audio_data` — needs a multi-speaker labelled dataset (speaker-wise split) before claiming acoustic accuracy.
- **Static Native UI Packs:** Hand-curated for `6` languages (`en`, `hi`, `hi-en`, `bn`, `mr`, `ta`); the other `26` use real cached AI translation (`POST /api/i18n/translate`).
- **Free-Tier LLM Rate Limits:** Rapid back-to-back burst tests (`20+` calls/min) can briefly hit free-tier `429` on both Gemini and Groq; normal citizen traffic stays well inside limits.
- **Demo Submission Disclaimer:** Application PDFs and `JS-DEMO-` tracking IDs are **simulated locally** and never submitted to real government portals.
- **Security Reminder:** Rotate all API keys previously shared in chat after the hackathon.
