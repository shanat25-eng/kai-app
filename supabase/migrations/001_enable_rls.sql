-- ============================================================
-- Migration 001: Row Level Security — each clinician sees only
-- their own patients, sessions, documents and audit log entries.
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--   Or: supabase db push (if using CLI with linked project).
--
-- IMPORTANT: existing rows with clinician_id = NULL will become
-- invisible after RLS is enabled. For a fresh pilot this is fine.
-- If you need to assign existing rows to a clinician, run:
--   UPDATE patients SET clinician_id = '<your-user-uuid>' WHERE clinician_id IS NULL;
--   (same for sessions, documents)
-- ============================================================

-- ── patients ────────────────────────────────────────────────
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS clinician_id uuid REFERENCES auth.users(id);

ALTER TABLE patients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinicians_own_patients ON patients;
CREATE POLICY clinicians_own_patients ON patients
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());

-- ── sessions ────────────────────────────────────────────────
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS clinician_id uuid REFERENCES auth.users(id);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinicians_own_sessions ON sessions;
CREATE POLICY clinicians_own_sessions ON sessions
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());

-- ── documents ───────────────────────────────────────────────
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS clinician_id uuid REFERENCES auth.users(id);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinicians_own_documents ON documents;
CREATE POLICY clinicians_own_documents ON documents
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());

-- ── audit_log ───────────────────────────────────────────────
-- clinician_id already exists as TEXT, so cast auth.uid() to match.
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinicians_own_audit_log ON audit_log;
CREATE POLICY clinicians_own_audit_log ON audit_log
  USING  (clinician_id = auth.uid()::text)
  WITH CHECK (clinician_id = auth.uid()::text);
