# Jan-Sahayak AI — Complete Part-by-Part Documentation

Welcome to the organized documentation folder for **Jan-Sahayak AI — Your Digital Companion** (Hackathon Problem Statement 1: *AI for Bharat & Vernacular Tech*).

> **Important Prototype Notice:** `DEMO SUBMISSION — NOT SUBMITTED TO GOVERNMENT PORTAL`. Always use synthetic sample data. Never store API keys in frontend files or documentation.

---

## Documentation Folder Map (`jan-sahayak/docs/`)

| File | Purpose |
| :--- | :--- |
| [00_INDEX.md](./00_INDEX.md) | Master table of contents, quick project tree, and pillar mapping |
| [01_SYSTEM_DESIGN_ARCHITECTURE.md](./01_SYSTEM_DESIGN_ARCHITECTURE.md) | Full System Design, Mermaid architecture & sequence diagrams, failover waterfalls, SSE flow |
| [02_BACKEND_PARTS.md](./02_BACKEND_PARTS.md) | Part-by-part FastAPI backend guide (every provider, module, ML script & data store) |
| [03_FRONTEND_PARTS.md](./03_FRONTEND_PARTS.md) | Part-by-part React + Vite + Tailwind + Stitch UI guide (every view, component, i18n) |
| [04_API_REFERENCE.md](./04_API_REFERENCE.md) | Every REST & SSE endpoint grouped by Public, Guest-Testing, and Account-Only auth |
| [05_DATA_SECURITY_PRIVACY.md](./05_DATA_SECURITY_PRIVACY.md) | JSON stores, PII masking, prompt-injection guard, secret handling, cross-user isolation |
| [06_SETUP_RUN_TESTING.md](./06_SETUP_RUN_TESTING.md) | Setup instructions, `.env` variable names (no values), verified accuracy & test reports |

---

## Complete Project Folder Structure

```text
jan-sahayak/
├── START_JAN_SAHAYAK.bat                 # Launches backend + frontend on Windows
├── docs/                                 # This part-by-part documentation folder
├── backend/
│   ├── .env                              # PRIVATE secrets (never commit/share)
│   ├── .env.example                      # Safe template with blank keys
│   ├── requirements.txt                  # Python 3.12 dependencies
│   ├── app/
│   │   ├── main.py                       # FastAPI app, routes, SSE streamer, security headers
│   │   ├── config.py                     # Pydantic Settings (.env loader)
│   │   ├── languages.py                  # Authoritative 32 Indian languages catalog
│   │   ├── schemas.py                    # Strict Pydantic v2 request/response schemas
│   │   ├── providers/                    # External AI & Search Adapters
│   │   │   ├── gemini.py                 # Primary LLM (TTL cache, retry, JSON mode, Groq failover)
│   │   │   ├── groq_client.py            # Backup LLM (qwen/qwen3.8-27b on Gemini 429/5xx/timeout)
│   │   │   ├── web_search.py             # Dual Live Search (Tavily -> Serper, 24h cache, strict .gov.in)
│   │   │   ├── bhashini.py               # Disabled stub ("planned") — ULCA/Dhruva 2-step contract
│   │   │   └── indicconformer.py         # Disabled stub ("planned") — local adapter
│   │   └── modules/                      # Core PS1 Pillars & Features
│   │       ├── voice_m1.py               # Module 1: Language detection, Dialect ID + uncertainty, TTS
│   │       ├── audio_utils.py            # Audio validation, WebM/WAV conversion, RMS/SNR check
│   │       ├── intent_m2.py              # Module 2: Strict-JSON intent & entity detection
│   │       ├── nlp_m3.py                 # Module 3: Code-mixed Indic NLP & regional normalization
│   │       ├── number_utils.py           # Hindi words & Devanagari digits -> integers
│   │       ├── rag_m4.py                 # Module 4: Hybrid BM25 + TF-IDF across 3,403 schemes
│   │       ├── agent_m4.py               # Tool-using agent planner (8 named tools, HITL log)
│   │       ├── docs_m5.py                # Module 5: PII masking + opt-in OCR + rapidfuzz match
│   │       ├── auto_m6.py                # Module 6: ReportLab PDF + simulated tracking IDs
│   │       ├── translator.py             # Two-Way 32-language Interpreter + safe phrase fallback
│   │       ├── chatbot.py                # Floating RAG-grounded multilingual chatbot
│   │       ├── registrations.py          # 42 Govt + Private registration catalog & AI guide
│   │       ├── moderation.py             # Prompt-injection, exfiltration, abuse & output scrubber
│   │       ├── auth.py                   # Scrypt + HMAC-SHA256 auth + opaque guest sessions
│   │       └── history.py                # Owner-isolated persistent history + deduped migration
│   ├── data/
│   │   ├── schemes.json                  # 3,403 schemes (6 flagship + 3,397 cleaned CSV)
│   │   ├── cleaned_schemes.csv           # Cleaned copy of updated_data.csv
│   │   ├── demo_presets.json             # Demo scenarios for Citizen Assistant & Voice Lab
│   │   ├── dialects/dialect_phrases.json # Lexical markers (NEEDS_NATIVE_SPEAKER_REVIEW)
│   │   ├── users.json                    # Registered user accounts (scrypt salted hashes)
│   │   ├── conversations.json            # Owner-isolated authenticated chat histories
│   │   ├── applications.json             # Simulated demo submissions (masked PII)
│   │   ├── ui_i18n_cache.json            # Cached AI UI translations for non-static languages
│   │   └── sample_docs/                  # Synthetic Aadhaar / income / marksheet PNG+TXT
│   ├── ml/                               # Optional acoustic dialect baseline pipeline
│   │   ├── ingest_dataset.py
│   │   ├── train_dialect_model.py
│   │   └── artifacts/dialect_evaluation.json
│   ├── scripts/
│   │   ├── import_schemes_csv.py
│   │   └── generate_sample_docs.py
│   └── tests/test_pipeline.py
└── frontend/
    ├── index.html                        # Google Fonts (Inter, Noto Sans Devanagari, JetBrains Mono)
    ├── tailwind.config.js                # Stitch "Midnight Voice & Tricolor Clean" tokens
    ├── public/                           # jan-sahayak-logo.png, hero-brain-dark/light.jpg
    └── src/
        ├── main.jsx                      # React root wrapped in I18nProvider
        ├── App.jsx                       # Visitor -> Landing -> Auth/Guest -> App shell
        ├── api.js                        # REST + SSE client, guest header, cleanTextForSpeech
        ├── historyStore.js               # Dual Guest (localStorage) + Cloud history & migration
        ├── languages.js                  # 32 Indian languages (mirrors backend languages.py)
        ├── index.css                     # Dark/Light themes, glassmorphism, voice pulse ring
        ├── i18n/                         # I18nProvider.jsx + translations.js
        └── components/                   # 16 modular UI components
```

## Mapping to Hackathon PS1 Pillars
| PS1 Pillar | Implemented Modules |
| :--- | :--- |
| **1. Multilingual LLMs** | `gemini.py`, `groq_client.py`, `chatbot.py`, `registrations.py`, `i18n/` (32 Indian languages) |
| **2. Speech-to-Speech in Regional Dialects** | `voice_m1.py`, `audio_utils.py`, `translator.py`, `VoiceLab.jsx`, `TwoWayTranslator.jsx`, Web Speech API + `MediaRecorder` + `cleanTextForSpeech()` |
| **3. Indic NLP** | `nlp_m3.py`, `number_utils.py`, `intent_m2.py`, `dialect_phrases.json` |
| **4. AI Agents Automating Citizen Workflows** | `agent_m4.py` (8 tools), `rag_m4.py` (3,403 schemes), `web_search.py` (Tavily -> Serper), `docs_m5.py`, `auto_m6.py` |
