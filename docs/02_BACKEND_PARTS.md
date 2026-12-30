# 02 — Backend Parts (Part-by-Part Guide)

All backend code lives inside `jan-sahayak/backend/` (Python `3.12`, FastAPI, Pydantic v2).

---

## 1. Core Infrastructure
| File | Responsibility |
| :--- | :--- |
| `app/config.py` | Loads `.env` safely via `pydantic-settings`: Gemini, Groq, Tavily, Serper, BHASHINI, Auth secret, audio/dialect thresholds, moderation flag. |
| `app/languages.py` | Single backend source of truth for **32 Indian languages** (`code`, `name`, `native`, `bcp47`, `group`, `quality`). |
| `app/schemas.py` | Strict Pydantic v2 contracts (`LanguageDetectionResult`, `DialectPrediction`, `Module3Result`, `Module2IntentResult`, `Module4RAGResult`, `PipelineResponse`, `DemoApplicationRecord`). |
| `app/main.py` | FastAPI app, CORS, security headers middleware (`nosniff`, `DENY`, `no-referrer`, `no-store`), all REST routes, real SSE generator (`_stream_pipeline_events`), cached UI translator (`POST /api/i18n/translate`). |

---

## 2. External Providers (`app/providers/`)
| File | Status | Key Behavior |
| :--- | :---: | :--- |
| `gemini.py` | **Live (Primary)** | Official `google-genai` SDK; model read from `GEMINI_MODEL`; TTL cache; smart `429` backoff; JSON extraction + retry; automatic Groq backup on `429`/`5xx`/timeout; `validate_llm_output()` scrubbing; multimodal audio transcription & opt-in Vision OCR. |
| `groq_client.py` | **Live (Backup)** | OpenAI-compatible `httpx` client targeting `https://api.groq.com/openai/v1/chat/completions` (`qwen/qwen3.8-27b`, benchmarked fastest & accurate Hindi + JSON). Logs provider/model/latency only (no secrets). |
| `web_search.py` | **Live (Dual)** | `Tavily → Serper` waterfall, 24h TTL cache, `NON_CIVIC_NOISE_RE` & `CIVIC_OR_SCHEME_RE` gates, `urlparse` strict `.gov.in` hostname badge, `format_web_sources_fallback()` so official links are never dropped on LLM outage. |
| `bhashini.py` | Planned Stub | Disabled unless `BHASHINI_USER_ID` & `BHASHINI_API_KEY` are configured; implements official 2-step ULCA → Dhruva contract. |
| `indicconformer.py` | Planned Stub | Optional local/private AI4Bharat IndicConformer adapter stub. |

---

## 3. Feature & AI Modules (`app/modules/`)
| Module File | Pillar | What It Does |
| :--- | :---: | :--- |
| `audio_utils.py` | Pillar 2 | Validates size/format/duration/empty/silence, computes RMS energy & rough SNR, emits noise warnings, converts WebM/Opus → 16 kHz mono WAV via `imageio-ffmpeg`. |
| `voice_m1.py` | Pillar 2 | **Separates** Language Detection (script ratios across Indic scripts + Hinglish detector) from Dialect Identification (`Standard Hindi`, `Bhojpuri`, `Awadhi`, `Braj`). Fuses lexical markers + Gemini contextual guess + optional acoustic ML model. Marks `Uncertain` when top prob `< 0.55` OR top-2 margin `< 0.12`. |
| `number_utils.py` | Pillar 3 | Normalizes Hindi number words (`"pachaas hazaar"`) and Devanagari digits (`"२,५०,०००"`) to integers (`50000`, `250000`). |
| `nlp_m3.py` | Pillar 3 | Understands code-mixed Hindi-English, Roman Hindi & regional dialect vocabulary; preserves original meaning; highlights code-mixed tokens; masks PII before external LLM calls. |
| `intent_m2.py` | Pillar 3 | Classifies intent, category (`Education`, `Healthcare`, `Agriculture`, `Housing`, `Civic Services`, `General`, `Unknown`), required action, confidence, and entities with strict Pydantic validation + deterministic fallback. Fences user text inside `<untrusted_data>`. |
| `rag_m4.py` | Pillar 4 | Loads **3,403 schemes** (`data/schemes.json`), hybrid **BM25 + TF-IDF** retrieval, Devanagari/Hinglish concept bridges (`ABBREVIATION_MAP`), strict named-scheme guard (separating state names from scheme proper nouns so missing schemes trigger Tavily live `.gov.in` instead of wrong local matches), explicit rule-based eligibility checks, hot-reload endpoint. |
| `agent_m4.py` | Pillar 4 | Planner loop managing **8 named tools**: `search_schemes`, `check_eligibility`, `list_required_documents`, `extract_document_fields`, `prefill_form`, `generate_pdf`, `submit_demo_application`, `track_application` + slot-filling prompts & visible Action Log. |
| `docs_m5.py` | Pillar 4 / Privacy | `mask_pii()` (Aadhaar `XXXX-XXXX-1234`, PAN, mobile, bank acct), local EasyOCR check → opt-in Gemini Vision OCR, missing-field detection, `rapidfuzz` name mismatch check, temp-file cleanup. Labeled `"automated consistency check only"`. |
| `auto_m6.py` | Pillar 4 | ReportLab PDF generation (XML-escaped, masked PII, `DEMO SUBMISSION` banner), unique `JS-DEMO-YYYY-NNNNN` tracking IDs, simulated timeline, `owner_user_id` isolation in `applications.json`. |
| `translator.py` | Pillar 1 & 2 | Two-way 32-language speech/text interpreter preserving names, numbers, dates & IDs; safe regex-anchored phrasebook fallback (zero substring corruption). |
| `chatbot.py` | Pillar 1 & 4 | Floating multilingual AI Buddy connected to all 3,403 schemes + live web search + moderation + `<untrusted_data>` fencing + PII masking + live-web fallback when LLMs fail. |
| `registrations.py` | Pillar 4 | **42** All-India Government & Private registration processes catalog across 9 categories + structured Hindi/English/regional Gemini guide generator. |
| `moderation.py` | Security | Multi-signal prompt-injection, secret-exfiltration, abuse & illegal-forgery guard, civic-context discount (only on `harm_score`, never excuses profanity), `<untrusted_data>` XML fencing, secret-scrubbing output validator, SHA-256 privacy-safe logging. |
| `auth.py` | Security | `scrypt` salted password hashing, HMAC-SHA256 Bearer tokens, email + 10-digit mobile registration/dual login, opaque guest sessions (`gst_...`), `require_auth` vs `require_auth_or_guest`, account language sync. |
| `history.py` | Persistence | Owner-isolated conversation CRUD (`conversations.json`), auto-titles, PII masking & secret key stripping on save, search/rename/delete/clear, idempotent `client_conv_id`-deduped Guest → Account migration. |

---

## 4. Offline Scripts & Optional ML (`scripts/`, `ml/`)
- `scripts/import_schemes_csv.py` — Cleans raw `updated_data.csv` (3,400 rows → drops empty col & 3 exact duplicates → 3,397 unique schemes) and merges with 6 flagship schemes = **3,403** total in `data/schemes.json`.
- `scripts/generate_sample_docs.py` — Generates synthetic Aadhaar, income certificate, and marksheet PNG+TXT files into `data/sample_docs/`.
- `ml/ingest_dataset.py` & `ml/train_dialect_model.py` — Optional acoustic dialect baseline (MFCC + spectral features + speaker-wise `GroupShuffleSplit`). Currently reports `insufficient_audio_data` honestly until multi-speaker audio is supplied.
