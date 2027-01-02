# NavaSrushti'27 — Deployment & Operations Guide

## 1. Runtime Architecture
Deploy **three components** sharing one PostgreSQL 16 database:
1. **Web (`web`)**: Next.js 15 App Router standalone server (`node .next/standalone/server.js` or Docker `runner` stage).
2. **Worker (`worker`)**: Long-running `pg-boss` process (`npm run worker:start`) running:
   - `maintenance.prune-rate-limits` (every 15 min)
   - `payments.reconcile-pending` (every 10 min)
   - `notifications.reminder-tick` (every 15 min)
   - `notifications.dispatch-due` (every 2 min)
3. **Database (`postgres`)**: PostgreSQL 16 with automated daily backups and TLS enforced in production.

## 2. Production Environment Variables
Start from [`.env.example`](../.env.example). Every secret must be uniquely generated with `openssl rand -hex 32`:
- `NODE_ENV=production`
- `HOSTNAME=0.0.0.0` (set in the Docker `runner` stage so Next.js standalone binds to all interfaces on Render/cloud hosts)
- `ALLOW_MOCK_PROVIDERS=false` (startup fails fast if set to `true` in production)
- `APP_URL` and `ALLOWED_ORIGINS` (HTTPS origins only, no trailing slash)
- `DATABASE_URL` (least-privilege app role; run migrations with a separate migration role if preferred)
- `SESSION_SECRET`, `OTP_PEPPER`, `CSRF_SECRET`, `QR_SIGNING_SECRET`, `FILE_SIGNING_SECRET`, `PII_HASH_PEPPER`
- Live provider keys:
  - `UPI_VPA`, `UPI_PAYEE_NAME`
  - `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
  - `EMAIL_PROVIDER=gmail_api`, `EMAIL_FROM=navasrushti@sreenidhi.edu.in`, `GMAIL_SENDER_EMAIL=navasrushti@sreenidhi.edu.in`, `GMAIL_REFRESH_TOKEN` (uses HTTPS Gmail API on port 443, compatible with Render Free; register `https://<domain>/api/auth/gmail/callback` in Google Cloud Console and visit `/api/auth/gmail/start` as `SUPER_ADMIN` to generate the refresh token)
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
  - `GROK_API_KEY`, `GROK_MODEL`, `CHATBOT_DAILY_BUDGET_USD`

> **Never commit `.env` or print secret values in CI logs.**

## 3. Initial Deploy & Migrations
```bash
# 1. Apply Prisma & custom SQL constraints/triggers
npx prisma migrate deploy

# 2. Seed initial events, tracks, flags, rules & FAQs (skips default dev accounts in production)
NODE_ENV=production npx tsx prisma/seed.ts

# 3. Create the first SUPER_ADMIN securely (one-off operator command with strong env password)
# 4. Start web + worker processes behind HTTPS reverse proxy (Caddy/Nginx/ALB)
```

### Automatic Migrations on Every Release (Render)
- **Render Starter+ plans**: Set **Pre-Deploy Command** in Render Dashboard → Settings to:
  ```bash
  npx prisma migrate deploy
  ```
- **Render Free tier** (no Pre-Deploy Command): Either run `npx prisma migrate deploy` locally against `DATABASE_URL` before deploying, or enable `.github/workflows/migrate-prod.yml` in GitHub by setting repository secret `PROD_DATABASE_URL` and repository variable `ENABLE_PROD_MIGRATE=true`. It runs `npx prisma migrate deploy` (never `migrate reset`, `db push`, or `seed`) whenever `prisma/migrations/**` changes on `main`.

### Deploying the Worker Alongside the Web Service (Docker / Render)
Confirmation emails and scheduled reminders are sent only by the worker process (`npm run worker:start`). Deploy a second **Background Worker** service from the same repository with the **exact same environment variables** as the web service:
- **Docker build target:** `--target worker` (builds the `worker` stage in `Dockerfile`, which runs `npm run worker:start`)
- **Non-Docker / Node host:** run `npm run worker:start` with the same `DATABASE_URL`, `BREVO_API_KEY` / `SMTP_*`, `EMAIL_FROM`, `PG_BOSS_SCHEMA`, and `WORKER_CONCURRENCY` env vars.

## 4. Webhook Endpoints to Register
- **WhatsApp Business Cloud API**: `GET/POST https://<domain>/api/webhooks/whatsapp`
  - Verify token: `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
  - App secret (for `X-Hub-Signature-256`): `WHATSAPP_APP_SECRET`

## 5. Backups & Clean Restore Drill
```bash
# Automated daily backup (encrypt at rest with age/KMS and store off-host)
pg_dump --format=custom --no-owner --file="navasrushti-$(date -u +%Y%m%dT%H%M%SZ).dump" "$DATABASE_URL"

# Verify restore in an ISOLATED temporary database before relying on backups
createdb navasrushti_restore_check
pg_restore --no-owner --clean --if-exists --dbname=navasrushti_restore_check navasrushti-YYYYMMDDTHHMMSSZ.dump
psql navasrushti_restore_check -c "SELECT count(*) FROM events; SELECT count(*) FROM teams;"
dropdb navasrushti_restore_check
```

## 6. Post-Event DPDP Data Deletion Runbook
1. Export final accounting summary (anonymized/non-PII totals).
2. On/after the configured `privacy.deletion_date` (placeholder: `2027-04-30`), purge `team_members` personal fields, `sessions`, `otps`, `notification_deliveries` payload references, and private uploaded files outside retention requirements.
3. Preserve anonymized/accounting records as required by SNIST policy.
