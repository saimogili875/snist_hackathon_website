# NavaSrushti'27 — Specification

## 1. Event
- NavaSrushti'27, SNIST Hyderabad, organised by CSE, Cyber Security and IT
- Theme: Where Ideas Take Root
- Podcast & Launch: 29 Jan 2027 | Ideathon: 19 Feb 2027 | 36-Hour National Hackathon: 27-28 Feb 2027
- Always list in this order: Podcast, Ideathon, Hackathon
- Help: 9441714975 | navasrushti@sreenidhi.edu.in | Chatbot: Grok
- All times in Asia/Kolkata; store UTC

## 2. Design
Plain black background. Elegant gold serif for **NavaSrushti'27** (capital S). Circuit-tree emblem (placeholder until supplied). Muted teal, emerald, mustard, burnt orange and maroon. No neon. A hand-designed, Canva-like look, professional enough for sponsors. Mobile responsive, sidebar dashboards, readable contrast, keyboard accessible.

## 3. Student features
**Register**
- Choose Hackathon or Ideathon. Each is a separate team record and dashboard.
- Team name, password for the lead's email, and for every member: name, phone, college, academic year, roll number, email.
- OTP verification for the team-lead email only.
- Save the team first. Unpaid teams show **Incomplete** with a warning to pay.
- The Pay panel is enabled only after saving for paid events (`feePaise > 0`). Payment via server-generated UPI QR and manual Super Admin UTR verification. Free events (`feePaise <= 0`) auto-confirm.
- Only after server-verified payment, show the WhatsApp community link (placeholder).

**Login**
- Email + password; forgot password by email OTP.
- "Login with OTP instead" (`LOGIN_OTP`) for team-leader (`STUDENT`) accounts only (admin and volunteer accounts use password); 6-digit hashed OTP, 10m expiry, 5 attempts, resend cooldown, one-time use, uniform response regardless of email registration.
- Continue with Google only for an already registered email, otherwise show Register.

**Hackathon dashboard, in this exact order**
1. Team Details
2. Registration Status
3. Registration Desk Team QR
4. Problem Statements & Themes (AI Agents for Bharat, Cyber Safety, Smart Campus/City, Health & Accessibility, Open Innovation; select and lock one)
5. Event Schedule
6. Countdown Checkpoints (Coming Soon)
7. Submissions (idea, PPT, GitHub, demo, with status)
8. Mentor Allotted
9. Food Coupons QR
10. Venue & Hall Allotment
11. Live Announcements (Coming Soon)
12. Ask a Doubt (9441714975, Grok)
13. Rules & Code of Conduct
14. Certificate (Coming Soon)
15. Feedback (Coming Soon)

Plus Payment Status, Pay Now and receipt.

**Ideathon dashboard (built separately, not a copy):** team details, status, QR, problem cards/tracks, schedule, submissions (idea, PPT, prototype), announcements, certificate, feedback, payment status.

Every "Coming Soon" item is an admin toggle stored in the database.

## 4. Admin features
**Roles**
- SUPER_ADMIN: everything.
- ORGANISER / VOLUNTEER: QR scan, check-in and food coupons only. Never exports, payments or bulk messaging.

**Features**
- Saved-but-unpaid teams; paid teams; date-wise payments with team name
- Search by team name or ID showing full details
- Table with Team ID, Team Name, Team-Lead Name, Status, Team-Lead Mobile, Team-Lead Email; sorting, group by status, Excel/CSV export
- Send payment link by email or WhatsApp to pending teams
- Manage and edit teams and status
- QR scanner with a checkbox per member
- Problem statements CRUD with team limits; schedule CRUD; countdown management
- Submission review and export; mentor and venue allotment
- Food coupon scanning and usage; announcements
- Certificate and feedback toggles; Ask-a-Doubt settings; rules editing
- Reports, statistics, export

Admin changes show in student dashboards immediately (next fetch, with live refresh for announcements and status). One shared database. Students see only their own teams.

**Approval (default):** a verified payment confirms the team automatically. A Super Admin may put a team On Hold or Reject it, with a reason.

## 5. Data model
UUID primary keys, separate readable team code (`NS27-HK-0001`), foreign keys, check constraints, `created_at`/`updated_at`.

- `users`: unique lower-cased email, `password_hash` nullable, `google_sub` unique nullable, role
- `sessions`, `otps`: hashed token or code, expiry, attempts
- `events`: type (`PODCAST`, `IDEATHON`, `HACKATHON`), fee in paise, team size min/max, registration deadline
- `teams`: `event_id`, `leader_user_id`, code, name, status, `problem_statement_id`, `locked_at`
- `team_members`: `team_id`, `event_id`, name, email, phone (E.164), college, year, `roll_number`, `is_lead`
- `consents`: member or user, channel, `granted_at`, `withdrawn_at`
- `payment_submissions`, `payment_screenshots`: amount in paise (copied from `events.fee_paise`), unique active 12-digit UTR, screenshot bytes, reviewer, status (`SUBMITTED | APPROVED | REJECTED`)
- `webhook_events`: unique provider event ID, raw payload, `processed_at`
- `problem_statements`: `event_id`, track, `team_limit`, `is_published`
- `submissions`: `team_id`, type, URL or file key, version, review status
- `mentors`, `mentor_assignments`, `venues`, `venue_allotments`, `schedule_items`, `announcements`
- `qr_tokens`: `team_id`, token hash, `revoked_at`
- `check_ins`: unique `(member_id, checkpoint)`
- `meals`, `coupon_redemptions`: unique `(member_id, meal_id)`
- `feature_flags`, `settings`, `rules`
- `message_templates`, `campaigns`: channel, provider template name, filter JSON
- `notification_deliveries`: unique `dedupe_key`, recipient, channel, status, attempts, provider ID
- `audit_logs`: append-only: actor, action, target, before/after, IP, time

**Integrity rules**
- unique `(leader_user_id, event_id)` on `teams`
- unique `(event_id, email)` on `team_members`
- Same email may join both Ideathon and Hackathon
- unique `(event_id, name)` on `teams`
- Second-event registration requires signing in. Never overwrite an existing password.
- Problem selection runs in one transaction with a row lock so the team limit cannot be exceeded.
- Index team status, event, `created_at`, payment date, college.

## 6. Payments
- Free events (`feePaise <= 0`) auto-confirm and show no payment UI.
- Paid events display a server-generated UPI QR (`upi://pay?pa=<VPA>&pn=<name>&am=<amount>&cu=INR&tn=<teamCode>`) plus a plain no-amount fallback QR.
- Status flow: `INCOMPLETE` -> `PAYMENT_PENDING` (UTR + screenshot submitted) -> `PAID` (Super Admin approved). Also `ON_HOLD`, `REJECTED`, `REFUNDED`.
- A UTR or screenshot from a student is a claim, never proof. **Only a `SUPER_ADMIN`, after checking the money in the bank statement, marks `PAID`.**
- SQL constraints enforce 12-digit UTR format, positive amount, unique active UTR (`WHERE status <> 'REJECTED'`), and at most one `SUBMITTED` and one `APPROVED` row per team.
- Approval locks the team row (`SELECT ... FOR UPDATE`), marks `PAID`, issues the food QR, queues confirmation email once, and writes an audit log. Rejection returns the team to `INCOMPLETE` with a reason so the student can resubmit.

## 7. QR, check-in and coupons
- QR holds only an opaque signed token, never personal data.
- Scanning requires a signed-in volunteer or admin; only then are details shown.
- One coupon per member per meal, single use. DB unique constraint stops two scanners redeeming it at once.
- Admin can revoke and reissue a QR.

## 8. Notifications
**Automated payment reminders (WhatsApp only) to unpaid teams**
- Email payment reminders are disabled (existing queued email reminders are skipped without sending). WhatsApp reminders and admin campaigns remain active.
- At registration, +6h, +24h, daily, then 6h and 1h before the deadline
- Nothing between 22:00 and 08:00 IST; delayed messages go after 08:00, and ones that are then pointless are dropped
- Maximum 2 WhatsApp and 1 email per person per day, except deadline day. The cap wins over the schedule.
- Re-check the payment status immediately before each send; stop once paid

**Targeted messaging**
- Select individual people or teams, or filter by event, payment status, track, college
- Show recipient count and message preview, then require confirmation
- Editable templates, instant reminder to one or all pending, delivery log
- Queue every send, with retries, backoff and a dedupe key so nobody gets a message twice
- Handle provider delivery webhooks; show sent, delivered, failed

**Channel rules**
- WhatsApp Business Platform (Cloud API) only, with approved templates and recorded opt-in.
- Messages go to individual numbers. The community link is shared inside a message.
- Email from `navasrushti@sreenidhi.edu.in` using a black and gold template via Nodemailer SMTP (supporting Gmail App Password and unauthenticated local Mailpit, with mock fallback in dev/test when `SMTP_HOST` is unset), with provider quota limits respected.
- **Payment confirmation email:** Queued in the same DB transaction when a server-verified payment marks a team `PAID` (unique dedupe key `payconf:<teamId>`, sent once to the team leader only via the worker). Includes team name, team ID, amount paid, and the event's WhatsApp community link when configured (placeholders are never sent). Skips quiet hours and the daily email cap.

## 9. Chatbot
- Grok API called from the server only, with rate and spend limits.
- Answers only from published event information (schedule, rules, FAQs).
- No database access, no other team's data, no admin actions. Treat user text as untrusted.
- If unsure, give `9441714975` and the event email.

## 10. Privacy
Collect only the fields above. Show a consent notice and privacy policy, record consent, allow WhatsApp opt-out, and set a data deletion date after the event. Design with India's DPDP Act in mind.

## 11. Configuration placeholders
Fees per event, team sizes, registration deadlines, community link, UPI VPA and payee name (`UPI_VPA`, `UPI_PAYEE_NAME`), WhatsApp token and phone ID, Gmail credentials, Google OAuth client, Grok key, QR signing secret.
