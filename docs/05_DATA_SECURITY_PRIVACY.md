# 05 — Data Stores, Security & Privacy

---

## 1. Local Data Stores (`backend/data/`)
| File | Size / Role | Security Handling |
| :--- | :--- | :--- |
| `schemes.json` | **3,403** schemes (6 flagship + 3,397 cleaned CSV) | Read-only for guests; reload/update require authenticated Bearer token. |
| `users.json` | Registered accounts | Passwords hashed with `hashlib.scrypt` (`n=16384, r=8, p=1`) + unique 16-byte random salt. Never exposed via API. |
| `conversations.json` | Authenticated chat history | Scoped strictly by `owner_user_id`; cross-user access returns `404`; `mask_pii()` & `validate_llm_output()` run before save; sensitive meta keys stripped. |
| `applications.json` | Simulated demo submissions | Scoped by `owner_user_id`; Aadhaar/phone/bank fields masked before save; clearly marked `DEMO SUBMISSION`. |
| `ui_i18n_cache.json` | Cached AI UI translation packs | Non-personal UI labels only (no user data). |
| `dialect_phrases.json` | Lexical dialect markers | Tagged `NEEDS_NATIVE_SPEAKER_REVIEW`. |
| `sample_docs/` | Synthetic Aadhaar / income / marksheet PNG+TXT | Fake demo data only — no real citizen documents. |

Browser-side storage:
- `jan_sahayak_token` — HMAC-signed Bearer token (authenticated session).
- `jan_sahayak_guest_session_id` — Opaque `gst_<24hex>` guest ID.
- `jan_sahayak_guest_history_v1` — Guest assistant history (cleared only after successful account migration).
- `jan_sahayak_chatbot_history_v1` — Floating chatbot drawer saved sessions.
- `jan_sahayak_ui_lang` & `jan_sahayak_theme` — Language & Dark/Light preferences.

---

## 2. Defense-in-Depth Security Layers
1. **HTTP Security Headers Middleware (`app/main.py`)**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`.
2. **Pre-External PII Masking (`docs_m5.py`):** Masks Aadhaar (`XXXX-XXXX-1234`), PAN, 10-digit mobile numbers, and bank account numbers **before** sending text to Gemini/Groq or persisting history/PDFs.
3. **Prompt-Injection & Moderation Guard (`moderation.py`)**:
   - Multi-signal structural + semantic scoring across **prompt injection** (English + Devanagari override, role hijack, delimiter breakout, encoded directives), **secret exfiltration** (`.env`, API keys, system prompts), **abuse** (English/Hindi/Hinglish), and **illegal forgery/harm**.
   - **Civic-context discount** reduces false positives on legitimate queries (`cybercrime scam complaint`, `domestic violence helpline`) — **never** excuses severe profanity!
   - **Untrusted Data Fencing (`wrap_untrusted_data`):** Wraps retrieved KB data, external web snippets, and user inputs inside `<untrusted_data>` tags (stripping nested closing tags).
   - **Output Validation (`validate_llm_output`):** Scrubs accidental credential patterns (`AIza...`, `AQ....`, `tvly-...`, `gsk_...`, `sk-...`, env assignments) before returning any reply.
   - **Privacy-Safe Security Logs:** Logs only event type, category, risk score, signals, and a 12-char SHA-256 hash prefix — never raw sensitive text or secrets.
4. **Strict Official Domain Check (`web_search.py`):** Uses `urllib.parse.urlparse(url).hostname` so only true `gov.in`, `nic.in`, `myscheme.gov.in`, `pib.gov.in`, and `india.gov.in` hostnames receive the `[GOV]` badge (blocks substring spoofing).
5. **Credential Hygiene:** API keys exist **exclusively** in `jan-sahayak/backend/.env` (never in React, Vite env, docs, or logs). *(Rotate any API keys previously pasted in chat after the hackathon!)*


## 6. Production administrative boundary

Knowledge-base mutation and reload are not ordinary citizen operations. In production, both endpoints require a valid account token and a separate `X-Admin-Key` secret configured as `ADMIN_API_KEY`. Keep that secret exclusively in the backend hosting environment. Production startup also requires a 32+ character `AUTH_SECRET`, explicit HTTPS CORS origins, and moderation enabled.
