-- ============================================================
-- Migration 006: Patient Recording Consent
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Stores per-patient informed consent for audio recording and
-- AI processing. Each row is an active consent; withdrawn_at
-- marks revocation without deleting the audit trail.
-- ============================================================

CREATE TABLE IF NOT EXISTS patient_recording_consents (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  clinician_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signed_at       timestamptz NOT NULL DEFAULT now(),
  signature_data  text,            -- base64 PNG data URI of patient signature
  consent_version text        NOT NULL DEFAULT '1.0',
  withdrawn_at    timestamptz,     -- NULL = consent is active
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recording_consents_patient
  ON patient_recording_consents (patient_id, withdrawn_at);

ALTER TABLE patient_recording_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS own_recording_consents ON patient_recording_consents;
CREATE POLICY own_recording_consents ON patient_recording_consents
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());
