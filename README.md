# Jan-Sahayak — Voice-First Multilingual AI Citizen Assistant

Hackathon Problem Statement 1 prototype covering all 4 pillars (**Multilingual LLM**, **Regional Voice Interface**, **Indic NLP**, and **AI Agents Automating Citizen Workflows**) plus **Interpreter (Two-Way Translator)** mode, built cleanly inside `jan-sahayak/` (the existing `Amibugz/` loan project is untouched).

> **Important Disclosures**
> - `DEMO SUBMISSION - NOT SUBMITTED TO GOVERNMENT PORTAL`
> - Automated document checks perform **automated consistency checks only** — NOT official verification.
> - Use **synthetic sample documents** only (`python scripts/generate_sample_docs.py`).
> - `GEMINI_API_KEY` lives **exclusively** in git-ignored `backend/.env` (`GEMINI_MODEL` read from `.env`, never hardcoded).
> - Production startup requires independent 32+ character `AUTH_SECRET` and `ADMIN_API_KEY` values, HTTPS-only `ALLOWED_ORIGINS`, and moderation enabled.

## Quick Start (Windows)

```powershell
# Double-click START_JAN_SAHAYAK.bat
# OR run manually:
cd jan-sahayak\backend && .venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
cd jan-sahayak\frontend && npm run dev
```

Open **http://localhost:5173** in **Google Chrome** or **Microsoft Edge** (for live microphone `SpeechRecognition` permissions).

## Architecture (End-to-End)

1. Voice / Audio Upload / Text / Demo Preset
2. **Audio Preprocessing** (`audio_utils.py`): WebM/WAV validation, size/duration/empty/silence, RMS & rough SNR, 16 kHz mono conversion via `imageio-ffmpeg`/`ffmpeg`
3. **STT**: Browser Web Speech API (`hi-IN` / `en-IN`) · Gemini audio transcription for uploaded clips · text/preset fallback (always shows `transcript_source`)
4. **Language Detection** (`Hindi` / `English` / `Hinglish` — separate from Dialect ID)
5. **Dialect ID** (`Standard Hindi`, `Bhojpuri`, `Awadhi`, `Braj`): Lexical scorer (marked `NEEDS_NATIVE_SPEAKER_REVIEW`) + Gemini contextual guess + optional acoustic ML model + `UNCERTAIN` fallback (`confidence < 0.55` or `margin < 0.12`)
6. **Indic NLP** (`nlp_m3.py` + `number_utils.py`): Code-mixed token highlighting, regional normalization, Hindi number words & Devanagari digits (`"pachaas hazaar"` / `"५०,०००"` → `50000`)
7. **Strict JSON Intent & Entities** (`intent_m2.py`, Pydantic v2 validated, `unknown` intent, malformed-JSON retry)
8. **Tool-Using Agent & Verified RAG** (`agent_m4.py` + `rag_m4.py`): `search_schemes`, `check_eligibility`, `list_required_documents`, `extract_document_fields`, `prefill_form`, `generate_pdf`, `submit_demo_application`, `track_application`, slot filling, human-in-the-loop confirmation, visible Agent Action Log, BM25 + TF-IDF over 3,403 schemes (`POST /api/schemes/reload`)
9. **Privacy-First Document Check** (`docs_m5.py`): Pre-external PII masking (`XXXX-XXXX-1234`), opt-in Gemini Vision OCR, rapidfuzz name match, missing fields, immediate temp-file deletion
10. **Demo Automation** (`auto_m6.py`): Editable prefill form → ReportLab PDF → `JS-DEMO-YYYY-XXXXX` local tracker
11. **Interpreter View** (`TwoWayTranslator.jsx`): Two-way spoken translation preserving names/numbers/dates/IDs, session-only history, no audio stored

## Honest Implementation Status Table

| Feature | Status | Notes |
| --- | --- | --- |
| Gemini provider (env model, TTL cache, retries, malformed-JSON retry, fallback) | **Implemented** | Active on `GEMINI_MODEL` in `backend/.env` |
| BHASHINI / IndicConformer adapters | **Partially implemented (planned stubs)** | Adapter code ready; disabled when keys/endpoint unset |
| Language Detection vs Dialect ID + Uncertainty | **Implemented** | Lexical (`NEEDS_NATIVE_SPEAKER_REVIEW`) + Gemini fusion |
| Hindi number words & Devanagari digits normalization | **Implemented** | Tested (`pachaas hazaar`, `५०,०००` → `50000`) |
| 6-Scheme RAG (BM25 + TF-IDF) + `POST /api/schemes/reload` | **Implemented** | Official URLs included; re-verify sub-scheme rules manually |
| Tool-using Agent + slot filling + action log + HITL gates | **Implemented** | Explicit planner loop with 8 named tools |
| Synthetic doc generator + PII masking + fuzzy name check | **Implemented** | Optional `easyocr` not installed by default |
| Prefill form + ReportLab PDF + simulated tracker | **Implemented** | Prominent `DEMO SUBMISSION` banner everywhere |
| 4 Views (`Citizen Assistant`, `Interpreter`, `Voice Lab`, `Schemes KB & Tracker`) + Dark Mode + HI/EN toggle | **Implemented** | Responsive React + Vite + Tailwind |
| Local prototype Auth (`scrypt` + HMAC token) | **Implemented** | Not official DigiLocker / Aadhaar auth |
| Acoustic dialect ML classifier | **Partially implemented** | Trainer ready (`train_dialect_model.py`); no multi-speaker dataset loaded yet |
| Live official government portal submission | **Not implemented** | Intentionally simulated for hackathon safety |

## Known Limitations & Future Work

- Built-in IDE browser panes often block microphone permissions; use Chrome/Edge for live Web Speech API input.
- Dialect marker lexicon needs native-speaker review and real multi-speaker audio (`IndicVoices` / `Kathbath` / `Vaani`) before claiming acoustic model accuracy.
- Optional languages (Marathi/Bengali/Tamil) in Interpreter rely on Gemini quality and installed OS/browser TTS voices.
- Replace `data/schemes.json` `TO_VERIFY` notes after final official portal checks.


## Large data files

The large scheme JSON and cleaned CSV are stored as ordered text shards under `backend/data/.split-assets/` to keep individual Git objects manageable. On first backend import, `app.config` automatically reconstructs `backend/data/schemes.json` and `backend/data/cleaned_schemes.csv` from those shards.

## Origin and licensing

This repository is a personal copy with hardening changes based on [the original Jan Sahayak AI repository](https://github.com/tanusharma97538-sketch/jan-sahayak-ai). The source repository did not expose a LICENSE file when copied. Confirm permission and applicable rights with the original maintainer before redistributing or using this copy commercially.
