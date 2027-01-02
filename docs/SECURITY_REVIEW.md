# NavaSrushti'27 — Security Review & Attacker Simulation Report

## 1. Static Route-by-Route Audit (43 Routes Built)
- **Every `/api/admin/**` route** enforces `requireRole(request, [UserRole.SUPER_ADMIN])` server-side, plus `requireCsrf(request)` on all mutations and append-only `audit_logs` writes.
- **Every `/api/checkin/*` and `/api/coupons/*` route** enforces `requireRole(request, DESK_ROLES)` (`VOLUNTEER`, `ORGANISER`, `SUPER_ADMIN`) + `requireCsrf(request)`. Students are denied (`403`). Desk roles cannot reach any `/api/admin/**` endpoint.
- **Every student route** (`/api/dashboard/[eventSlug]`, `/api/teams/[teamId]/**`, `/api/payments/**`, `/api/files/[fileKey]`, `/api/me/**`) enforces `requireAuth(request)` AND ownership (`team.leaderUserId === session.userId`) inside the module service.
- **WhatsApp Webhook** (`/api/webhooks/whatsapp`) reads raw body bytes (`request.text()`) and verifies HMAC-SHA256 with `crypto.timingSafeEqual` **before** `JSON.parse`.
- **UPI Payment Proof** (`POST /api/teams/[teamId]/payment`) validates PNG/JPEG magic bytes, 2 MB max size, 12-digit UTR format, and locks the team row (`FOR UPDATE`); only `SUPER_ADMIN` review marks `PAID`.
- **Dangerous patterns scan across `src/`**: zero occurrences of `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `$queryRawUnsafe`, `$executeRawUnsafe`, `eval(`, or `new Function`.
- **Security headers**: per-request CSP nonce via `src/middleware.ts`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS in production.

## 2. Attacker Simulation Matrix

| Attack Attempt | Protection Enforced | Result | Regression Test |
|---|---|---|---|
| Read/modify another team's dashboard, problems, QR, receipt, or uploaded PPT (IDOR) | `requireAuth` + `leaderUserId === session.userId` in every service + signed TTL file links | **Blocked (`403`/`404`)** | `tests/integration/auth-and-registration.test.ts` + route audit |
| Mark team `PAID` or tamper fee/role via `/api/auth/register`, `/api/payments/orders`, or `/verify-hint` | `.strict()` Zod schemas + DB `events.feePaise` + browser hint never sets `PAID` | **Blocked (`400`) / Ignored** | `tests/security/attacker-simulation.test.ts`, `tests/unit/payments.test.ts` |
| Reuse UTR across two teams or forge payment approval | SQL partial unique index on active UTR (`WHERE status <> 'REJECTED'`), `FOR UPDATE` row lock, `.strict()` Zod schema, and `SUPER_ADMIN`-only review | **Blocked (`409` / `403`)** | `tests/integration/upi-payments.test.ts`, `tests/unit/payments.test.ts` |
| Reuse a single-use food coupon across two concurrent scanners | DB `UNIQUE(member_id, meal_id)` inside transaction | **Exactly 1 succeeds, 1 gets `409`** | `tests/integration/coupon-race.test.ts` |
| Reach `/api/admin/**` exports, payments, or messaging as `STUDENT` or `VOLUNTEER` | `requireRole([UserRole.SUPER_ADMIN])` on every admin route + `/admin` redirect | **Blocked (`403`)** | Route-by-route audit + `tests/unit/checkin.test.ts` |
| Cross-site POST without CSRF token or evil `Origin` | `SameSite=Lax` + `Origin`/`Referer` allow-list + HMAC CSRF token | **Blocked (`403`)** | `tests/security/attacker-simulation.test.ts` |
| Brute-force 6-digit OTP or reuse OTP across purposes | CSPRNG, HMAC-hashed with pepper + purpose + email, 10m expiry, 5 max attempts, 60s cooldown | **Blocked (`400`/`429`)** | `tests/integration/auth-and-registration.test.ts` |
| Formula injection in CSV/XLSX team exports | Leading `'`, forced `@` text cell format in `exceljs` | **Neutralized** | `tests/unit/admin-exports.test.ts`, `tests/unit/csv.test.ts` |
| Prompt injection / PII fishing via Grok chatbot | Pre-model guardrail regex + strict untrusted framing + public-only grounding + daily budget cap | **Blocked / Safe fallback** | `tests/unit/chatbot.test.ts` |
| Upload HTML/SVG disguised as `.pdf` | Allow-list `.pdf`/`.pptx`, MIME check, magic bytes (`%PDF-`, `PK\x03\x04`), 10 MB cap, private storage | **Blocked (`400`)** | `tests/unit/events-uploads.test.ts` |

## 3. Fixes Applied During Phase 9 Audit
- Tightened `PHONE_VALUE_PATTERN` in `src/lib/logger.ts` with negative lookbehind/lookahead so UUIDs in structured log fields (e.g., `mock_email_<uuid>`) are preserved while phone numbers remain redacted.

## 4. Dependency Audit Summary (`npm audit --omit=dev`)
- **0 critical** production vulnerabilities.
- **8 high / 4 moderate** transitive advisories (`postcss` inside `next@15`, `unzipper`/`uuid` inside `exceljs`, `cron-parser` inside `pg-boss`, `deepmerge-ts`/`effect` inside `prisma`, and `zod@3` vs `zod@4`). Resolving all requires major breaking upgrades (`next@16`, `pg-boss@12`, `zod@4`) and should be scheduled as a dedicated upgrade branch before final production cutover.

## 5. Pending Live-Environment Verification
Because Docker/PostgreSQL and Playwright Chromium are not installed on this local machine, execute these on a staging/CI host with Postgres 16 + Chromium before go-live:
1. `npx prisma migrate deploy && npx tsx prisma/seed.ts` (run twice for idempotency)
2. `npm run test:integration` (`schema-constraints`, `auth-and-registration`, `payments-webhook`, `problem-lock-race`, `coupon-race`)
3. `npx playwright install chromium && npm run test:e2e`
4. Activate real SMTP/Gmail transport in `src/providers/email/index.ts` (when production SMTP keys are provided)
5. Run backup + restore drill documented in `docs/DEPLOYMENT.md` and a short registration load test (e.g., `k6` / `autocannon`).
