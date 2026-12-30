# 01 — System Design & Architecture

This document explains the complete end-to-end architecture, failover strategies, security boundaries, and real-time streaming pipeline of **Jan-Sahayak AI**.

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    User["Citizen (Browser: Chrome / Edge)"] --> UI["React + Vite + Tailwind (Stitch UI)"]
    UI --> I18N["32-Language I18nProvider + Globe Popover"]
    UI --> TTS["Clean Browser SpeechSynthesis (No Markdown Symbols)"]
    UI --> STT["Web Speech API / MediaRecorder Fallback"]

    UI -- "HTTPS/HTTP + Bearer or X-Guest-Session" --> API["FastAPI Backend (app/main.py)"]
    API --> SEC["Security Headers + Auth / Guest Guard"]
    SEC --> MOD["Moderation & Prompt-Injection Guard"]

    MOD -- "Blocked" --> SSE_BLK["SSE event: blocked (0 LLM/Search calls)"]
    MOD -- "Allowed" --> PIPE["End-to-End Orchestrator (M1 -> M3 -> M2 -> M4)"]

    PIPE --> M1["Module 1: Lang Detection + Dialect ID + Uncertainty"]
    M1 --> M3["Module 3: Indic NLP + Code-Mix + Devanagari Digits"]
    M3 --> M2["Module 2: Strict-JSON Intent & Entity Detection"]
    M2 --> M4["Module 4: Hybrid RAG (BM25 + TF-IDF, 3,403 Schemes)"]

    M4 -- "KB Miss / Live Keywords" --> WEB["Dual Live Web Search Waterfall"]
    WEB --> TAV["Tavily Primary (24h Cache)"]
    TAV -- "Error / Empty" --> SERP["Serper.dev Google SERP Failover"]

    M4 --> LLM["Dual LLM Waterfall (TTL Cache)"]
    WEB --> LLM
    LLM --> GEM["Gemini Primary (gemini-3.5-flash-lite)"]
    GEM -- "429 / 5xx / Timeout Only" --> GROQ["Groq Backup (qwen/qwen3.8-27b)"]

    LLM --> OUTVAL["Output Secret Scrubber (validate_llm_output)"]
    OUTVAL --> SSE["SSE Live Stages (POST /api/assistant/stream)"]
    SSE --> UI

    PIPE -. "Conditional (Authenticated)" .-> M5["Module 5: PII-Masked Doc Consistency Check"]
    M5 -. "User Confirmed" .-> M6["Module 6: ReportLab PDF + Demo Tracking ID"]
```

---

## 2. User Journey & Access Flow

```mermaid
flowchart LR
    Open["Open Website (/)"] --> Landing["Clean Landing Page (No Clutter)"]
    Landing --> GS["Get Started"]
    GS --> AuthCard["Auth Card: Sign In | Create Account | User Test"]
    AuthCard -- "User Test Tab" --> Guest["POST /api/guest/session (gst_...)"]
    Guest --> Testing["AI Assistant, Voice Lab, Schemes, Interpreter, Chatbot"]
    Testing --> GHist["Guest History (Browser localStorage)"]

    AuthCard -- "Sign In / Sign Up" --> Acct["Bearer HMAC Token + scrypt Auth"]
    GHist -. "Auto-Migrate (Deduped)" .-> CloudHist["Account History (conversations.json)"]
    Acct --> Dash["Home Dashboard + Full Access (incl. M5/M6)"]
    Dash --> CloudHist
```

---

## 3. Real-Time SSE Streaming Pipeline (`POST /api/assistant/stream`)

Every stage emits a genuine backend event (zero fake delays / simulated timers):

```mermaid
sequenceDiagram
    participant C as CitizenAssistant.jsx
    participant A as FastAPI SSE Stream
    participant M as Moderation Guard
    participant R as RAG (3,403 KB)
    participant W as Tavily / Serper
    participant L as Gemini -> Groq

    C->>A: POST /api/assistant/stream (AbortController)
    A-->>C: stage: request_received (done)
    A->>M: moderate_input(text)
    alt Malicious / Abuse / Secret Exfiltration
        M-->>A: blocked (category, risk_score)
        A-->>C: stage: moderation_check (blocked) + event: blocked
    else Clean Input
        A-->>C: stage: moderation_check (done, elapsed_ms)
        A-->>C: stage: language_detection (done, lang, conf)
        A-->>C: stage: dialect_identification (done, dialect, status)
        A->>L: understand_code_mixed + detect_citizen_intent
        A-->>C: stage: query_understanding (done, intent, category)
        A->>R: BM25 + TF-IDF + concept bridges
        A-->>C: stage: scheme_search (done, matched scheme)
        alt KB miss or live keyword & civic query
            A->>W: search(.gov.in priority, 24h cache)
            A-->>C: stage: source_verification (done, N .gov.in)
        else Local KB answered or non-civic noise
            A-->>C: stage: source_verification (skipped)
        end
        A->>L: Synthesize grounded reply (untrusted_data fenced)
        A-->>C: stage: response_generation (done, provider used)
        A-->>C: stage: final_ready + event: complete (full JSON)
    end
```

---

## 4. Dual Redundancy Waterfalls

### A. LLM Reliability Waterfall (`app/providers/gemini.py`)
1. **TTL/LRU In-Memory Cache** (`128` entries, `600s` TTL) — serves identical calls instantaneously with zero quota cost.
2. **Primary — Gemini (`gemini-3.5-flash-lite`)** — strict JSON mode with 1 extra malformed-JSON retry.
3. **Backup — Groq (`qwen/qwen3.8-27b`)** — triggered **strictly** on HTTP `429`, `5xx`/unavailable, or genuine timeout (never on `400`/invalid user input!).
4. **Honest Local / Live-Web Fallback** — if both LLMs fail, returns deterministic rules or raw live `.gov.in` Tavily/Serper snippets (never drops official URLs!).

### B. Live Web Search Waterfall (`app/providers/web_search.py`)
1. **Trigger Gate (`should_trigger_live_search`)**:
   - Skips obvious non-civic noise (`biryani`, `IPL`, `Mars rocket`).
   - Skips when `intent_category == "Unknown"` and zero civic/scheme keywords exist.
   - Runs automatically when Local KB misses a valid scheme (`Sukanya Samriddhi`, `Subhadra Yojana`, `CM Kamal Yojana`) OR when live keywords appear (`latest`, `2026`, `deadline`, `update`).
2. **24-Hour TTL Cache** (`256` entries) — repeat queries cost `0` credits.
3. **Primary — Tavily** (`search_depth: "basic"`, `include_domains`: `gov.in`, `nic.in`, `myscheme.gov.in`, `pib.gov.in`, `india.gov.in`; auto-retries without domain restriction if 0 official hits).
4. **Failover — Serper.dev** (Google SERP `gl=in`) if Tavily fails or errors.
5. **Strict Hostname Verification (`urlparse`)** — only genuine official hostnames earn the `[GOV]` badge (blocks substring spoofing like `evil.com/?u=pib.gov.in`).

---

## 5. Scalability & Production Migration Path (Post-Hackathon)
- Replace local JSON stores (`users.json`, `conversations.json`, `applications.json`) with **PostgreSQL** (+ Row-Level Security matching current `owner_user_id` isolation).
- Replace in-memory TTL caches with **Redis** for multi-worker horizontal scaling.
- Replace browser `SpeechRecognition` / `SpeechSynthesis` with live **BHASHINI ULCA/Dhruva** keys (adapter contract already written in `app/providers/bhashini.py`).
- Upgrade `ui_i18n_cache.json` with native-speaker reviewed packs for all 32 languages.
