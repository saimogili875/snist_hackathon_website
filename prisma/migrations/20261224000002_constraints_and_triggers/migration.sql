-- =============================================================================
-- NavaSrushti'27 — Custom PostgreSQL Integrity Constraints, Partial Indexes,
-- and Append-Only Audit Trigger (beyond Prisma DSL).
-- =============================================================================

-- 1. Case-insensitive unique team name per event
CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_event_name_ci
  ON teams (event_id, LOWER(BTRIM(name)));

-- 2. Normalized lower-case email & E.164 phone checks
ALTER TABLE users
  ADD CONSTRAINT chk_users_email_lower CHECK (email = LOWER(BTRIM(email)));

ALTER TABLE team_members
  ADD CONSTRAINT chk_members_email_lower CHECK (email = LOWER(BTRIM(email)));

ALTER TABLE team_members
  ADD CONSTRAINT chk_members_phone_e164 CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$');

-- 3. Exactly one team lead (is_lead = true) per team
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_single_lead
  ON team_members (team_id)
  WHERE is_lead = true;

-- 4. At most one active (CREATED or ATTEMPTED) payment order per team
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_single_active
  ON orders (team_id)
  WHERE status IN ('CREATED', 'ATTEMPTED');

-- 5. At most one active (non-revoked) QR token per (team_id, purpose)
CREATE UNIQUE INDEX IF NOT EXISTS uq_qr_tokens_single_active
  ON qr_tokens (team_id, purpose)
  WHERE revoked_at IS NULL;

-- 6. Domain check constraints
ALTER TABLE events
  ADD CONSTRAINT chk_events_fee_nonneg CHECK (fee_paise >= 0),
  ADD CONSTRAINT chk_events_team_size CHECK (min_team_size >= 1 AND max_team_size >= min_team_size),
  ADD CONSTRAINT chk_events_time_order CHECK (ends_at >= starts_at);

ALTER TABLE orders
  ADD CONSTRAINT chk_orders_amount_pos CHECK (amount_paise > 0);

ALTER TABLE payments
  ADD CONSTRAINT chk_payments_amount_pos CHECK (amount_paise > 0);

ALTER TABLE problem_statements
  ADD CONSTRAINT chk_problems_limit_pos CHECK (team_limit IS NULL OR team_limit > 0);

ALTER TABLE schedule_items
  ADD CONSTRAINT chk_schedule_time_order CHECK (ends_at >= starts_at);

ALTER TABLE countdown_checkpoints
  ADD CONSTRAINT chk_countdown_order CHECK (display_order >= 0);

ALTER TABLE meals
  ADD CONSTRAINT chk_meals_time_order CHECK (ends_at >= starts_at);

ALTER TABLE venues
  ADD CONSTRAINT chk_venues_capacity_pos CHECK (capacity > 0);

ALTER TABLE otps
  ADD CONSTRAINT chk_otps_attempts_bounds CHECK (attempts >= 0 AND attempts <= max_attempts);

ALTER TABLE consents
  ADD CONSTRAINT chk_consents_subject_present CHECK (user_id IS NOT NULL OR team_member_id IS NOT NULL);

ALTER TABLE submissions
  ADD CONSTRAINT chk_submissions_content_present CHECK (
    url IS NOT NULL OR file_key IS NOT NULL OR description IS NOT NULL
  );

ALTER TABLE teams
  ADD CONSTRAINT chk_teams_status_reason_required CHECK (
    status NOT IN ('ON_HOLD', 'REJECTED')
    OR (status_reason IS NOT NULL AND LENGTH(BTRIM(status_reason)) > 0)
  );

-- 7. Append-only enforcement on audit_logs (blocks UPDATE and DELETE)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are forbidden', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();
