-- ============================================================
-- Migration 007: Data Retention — last_activity_at + auto-delete
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Adds last_activity_at to patients, updated automatically
-- whenever a session or document is inserted/updated.
-- Includes a pg_cron scheduled job (commented out — requires
-- enabling the pg_cron extension from the Supabase dashboard
-- before activating it).
-- ============================================================

-- ── 1. Add column ───────────────────────────────────────────
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;

-- Seed from created_at so existing patients have a value
UPDATE patients
  SET last_activity_at = created_at
  WHERE last_activity_at IS NULL;

ALTER TABLE patients
  ALTER COLUMN last_activity_at SET NOT NULL,
  ALTER COLUMN last_activity_at SET DEFAULT now();

-- ── 2. Function called by triggers ──────────────────────────
CREATE OR REPLACE FUNCTION update_patient_last_activity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE patients
    SET last_activity_at = now()
    WHERE id = NEW.patient_id;
  RETURN NEW;
END;
$$;

-- ── 3. Trigger on sessions ───────────────────────────────────
DROP TRIGGER IF EXISTS tg_sessions_last_activity ON sessions;
CREATE TRIGGER tg_sessions_last_activity
  AFTER INSERT OR UPDATE ON sessions
  FOR EACH ROW EXECUTE FUNCTION update_patient_last_activity();

-- ── 4. Trigger on documents ──────────────────────────────────
DROP TRIGGER IF EXISTS tg_documents_last_activity ON documents;
CREATE TRIGGER tg_documents_last_activity
  AFTER INSERT OR UPDATE ON documents
  FOR EACH ROW EXECUTE FUNCTION update_patient_last_activity();

-- ── 5. Auto-delete via pg_cron (opt-in) ─────────────────────
-- To activate:
--   a) Enable the pg_cron extension in Supabase dashboard:
--      Database → Extensions → pg_cron → Enable
--   b) Uncomment the block below and run this file again.
--
-- WARNING: This permanently deletes patients and all cascaded
-- data (sessions, documents, consents). Make sure you have
-- reviewed the retention policy with your legal advisor before
-- enabling this.
--
-- SELECT cron.schedule(
--   'kai-delete-inactive-patients',   -- job name (unique)
--   '0 3 * * *',                       -- daily at 03:00 UTC
--   $$
--     DELETE FROM patients
--     WHERE last_activity_at < now() - INTERVAL '6 months';
--   $$
-- );
