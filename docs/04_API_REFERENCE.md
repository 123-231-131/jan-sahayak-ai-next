# 04 — API Reference (`http://127.0.0.1:8000`)

All APIs are proxied from the frontend via Vite `/api` → `http://127.0.0.1:8000`.

---

## 1. Authentication Tiers
| Tier | Header Required | Behavior When Missing |
| :--- | :--- | :--- |
| **Public** | None | Always accessible |
| **Guest or Auth (`require_auth_or_guest`)** | `Authorization: Bearer <token>` **OR** `X-Guest-Session: gst_<24hex>` | `401 Unauthorized` |
| **Account-Only (`require_auth`)** | `Authorization: Bearer <token>` ONLY | `401 Unauthorized` (blocks guests!) |

---

## 2. Public Endpoints
| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Status, active models (`gemini`, `groq`), `web_search_provider`, `moderation_enabled`, `sse_streaming`, `schemes_loaded` (`3403`). |
| `GET /api/languages` | Authoritative catalog of **32** Indian languages. |
| `POST /api/guest/session` | Issues an opaque `gst_<24hex>` guest session ID. |
| `POST /api/i18n/translate` | Cached batch UI translation into any of the 32 languages (`ui_i18n_cache.json`). |
| `POST /api/auth/register` | Create account (requires `name`, `email`, `phone`, `password`, optional `preferred_language`). |
| `POST /api/auth/login` | Login with **Email OR 10-digit Mobile** + `password`. |
| `POST /api/auth/logout` | Stateless logout acknowledgment (client clears token). |

---

## 3. Guest-Testing Endpoints (`require_auth_or_guest`)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/presets` | Returns demo scenarios for Citizen Assistant & Voice Lab. |
| `POST /api/assistant/query` | Full JSON pipeline (M1 → M3 → M2 → M4 + conditional live web + moderation). |
| `POST /api/assistant/stream` | **Real SSE live stage stream** for text queries (`stage`, `blocked`, `complete`, `error`). |
| `POST /api/assistant/voice-query` | Full JSON pipeline for uploaded audio (`multipart/form-data`). |
| `POST /api/assistant/voice-stream` | **Real SSE live stage stream** for uploaded audio (`multipart/form-data`). |
| `POST /api/voice/analyze` | Module 1 audio/transcript language, dialect, uncertainty & code-mixed NLP analysis. |
| `POST /api/voice/tts` | Server TTS wrapper (browser `SpeechSynthesis` primary fallback). |
| `GET /api/voice/dialect-evaluation` | Acoustic ML classifier evaluation status (`insufficient_audio_data` until trained). |
| `GET /api/voice/languages` | Supported translation language codes map. |
| `POST /api/voice/translate` | Two-way interpreter turn translation (`text`, `source_language`, `target_language`). |
| `POST /api/voice/translate-audio` | Audio upload → ASR → two-way translation. |
| `GET /api/voice/run-tests` | One-click Module 1 live self-test runner for judges. |
| `GET /api/schemes` | Search/filter/paginate all **3,403** schemes (`q`, `category`, `level`, `page`, `page_size`). |
| `GET /api/schemes/{scheme_id}` | Full scheme record & citations. |
| `POST /api/schemes/{scheme_id}/explain` | Gemini/Groq simplified step-by-step scheme explanation in chosen language. |
| `GET /api/registrations/catalog` | Browse **42** Govt + Private registration services (`type_filter`, `category`, `q`). |
| `POST /api/registrations/guide` | Generates structured registration guide (`{"query": "...", "language": "hi"}`). |
| `POST /api/chat` | Floating multilingual RAG + live-web + moderation chatbot. |
| `POST /api/search/live` | Direct live web search (`Tavily → Serper`, `.gov.in` prioritized). |

---

## 4. Strictly Account-Only Endpoints (`require_auth`)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/auth/me` | Returns authenticated user profile (no password hash/salt). |
| `PUT /api/auth/language` | Persists `preferred_language` (any of 32 codes) to `users.json`. |
| `GET /api/history?q=` | Lists ONLY the signed-in user's conversations (searchable, newest first). |
| `POST /api/history` | Creates/upserts conversation (PII masked; deduped by `client_conv_id`). |
| `POST /api/history/migrate` | Idempotent Guest → Account bulk history migration. |
| `GET /api/history/{conv_id}` | Returns full conversation messages (`404` if not owned by user). |
| `PUT /api/history/{conv_id}` | Renames conversation (`404` if not owned by user). |
| `DELETE /api/history/{conv_id}` | Deletes single conversation (`404` if not owned by user). |
| `DELETE /api/history` | Clears ONLY the signed-in user's conversations. |
| `POST /api/documents/verify` | Module 5 document consistency check (local/opt-in external OCR, temp file deleted). |
| `POST /api/applications/pdf` | Module 6 ReportLab PDF download (`%PDF`, `DEMO SUBMISSION` banner). |
| `POST /api/applications/submit` | Module 6 simulated submission → returns `JS-DEMO-YYYY-NNNNN` tracking record. |
| `GET /api/applications` | Lists ONLY the signed-in user's demo submissions. |
| `GET /api/applications/{tracking_id}` | Single demo submission status timeline (`404` if not owned by user). |
| `POST /api/schemes/update` | Updates/adds a scheme entry in `schemes.json` & reloads index. |
| `POST /api/schemes/reload` | Hot-reloads `schemes.json` BM25 + TF-IDF index. |

---

## 5. SSE Event Contract (`POST /api/assistant/stream`)
- `event: stage` → `{"id", "label", "status": "running|done|skipped|blocked|error", "detail", "elapsed_ms"}`
- `event: blocked` → `{"request_id", "moderation": {...}, "message", "message_hi"}`
- `event: complete` → Full `PipelineResponse` JSON (including `llm_provider_used`, `moderation`, `web_sources`, `module1..4`)
- `event: error` → `{"request_id", "message", "detail"}`


## 6. Production admin protection

`POST /api/schemes/update` and `POST /api/schemes/reload` require a valid Bearer token plus `X-Admin-Key: <ADMIN_API_KEY>` when `APP_ENV=production`. In local development, an authenticated account remains sufficient. A missing production admin key disables these operations (`503`); an incorrect or missing request key is rejected (`403`).
