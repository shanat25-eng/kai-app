-- ============================================================
-- Migration 002: Clinician Agreements — track first-login consent
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Each clinician has at most one row (clinician_id is PK).
-- If terms are ever revised, bump AGREEMENT_VERSION and all
-- clinicians will be prompted again on next login.
-- ============================================================

CREATE TABLE IF NOT EXISTS clinician_agreements (
  clinician_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  agreed_at    timestamptz NOT NULL DEFAULT now(),
  version      text        NOT NULL DEFAULT '1.0'
);

ALTER TABLE clinician_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS own_agreement ON clinician_agreements;
CREATE POLICY own_agreement ON clinician_agreements
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());
