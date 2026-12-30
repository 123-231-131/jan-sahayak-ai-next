# Production hardening and operational contract

This project remains a prototype for civic-service guidance. The changes in this release tighten configuration and administrative access; they do **not** make the app an official government service or make local JSON persistence suitable for a multi-instance production deployment.

## Required production environment

Set these values in the backend hosting provider (never in React/Vite variables or Git):

| Variable | Requirement | Purpose |
|---|---|---|
| `APP_ENV` | `production` | Enables production validation and admin-key enforcement. |
| `AUTH_SECRET` | At least 32 random characters | Stable HMAC signing key; do not rotate casually because existing sessions will become invalid. |
| `ADMIN_API_KEY` | At least 32 random characters | Separate secret for knowledge-base maintenance endpoints. |
| `ALLOWED_ORIGINS` | Comma-separated HTTPS origins only | Restricts browser origins to deployed frontend domains. |
| `ENABLE_MODERATION` | `true` | Production startup fails if moderation is disabled. |

Generate independent secrets; do not reuse the authentication signing key as the admin key.

## Administrative endpoints

`POST /api/schemes/update` and `POST /api/schemes/reload` require both:
1. A valid user `Authorization: Bearer <token>` header.
2. `X-Admin-Key: <ADMIN_API_KEY>`.

The second check is enforced only when `APP_ENV=production`; local development continues to allow a signed-in developer account to use these endpoints. In production, missing server-side admin configuration returns `503` and a missing/incorrect key returns `403`.

Do not place `ADMIN_API_KEY` in the frontend, browser local storage, source control, screenshots, or client-side logs.

## CI checks

The added GitHub Actions workflow runs Python compilation, the backend pytest suite, `npm ci`, and the Vite production build on pushes and pull requests. It deliberately runs without paid external provider credentials; provider-dependent tests should use deterministic fallbacks or mocks.

## Remaining production work (not solved by this hardening patch)

- Replace `users.json`, `conversations.json`, and `applications.json` with PostgreSQL (or another transactional database) before running multiple workers or storing real citizen data.
- Add email/phone verification, password reset, rate limiting, account lockout, CSRF strategy for cookie auth (if introduced), and an auditable admin-user model.
- Add deployment secret rotation procedures, structured monitoring, alerting, backups, retention policies, and a data-protection impact assessment.
- Complete native-speaker evaluation and multi-speaker training before marketing dialect classification as a validated ML model.
- Configure and validate BHASHINI/IndicConformer before claiming live Indian-language ASR coverage.
- Keep all application submissions clearly marked as demonstrations until an official, authorised integration exists.

## Local verification

From the repository root:

```bash
cd backend
python -m compileall -q app
python -m pytest -q
cd ../frontend
npm ci
npm run build
```
