-- ============================================================
-- Migration 005: Add signature_data to clinician_agreements
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- signature_data is nullable:
--   • PNG data URI (base64)  — when clinician drew or uploaded a signature
--   • NULL                   — when clinician skipped the signature step
-- ============================================================

ALTER TABLE clinician_agreements
  ADD COLUMN IF NOT EXISTS signature_data text;
