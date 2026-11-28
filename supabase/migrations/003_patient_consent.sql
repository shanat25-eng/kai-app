-- ============================================================
-- Migration 003: Patient consent for minors
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Adds is_minor flag + consent file tracking to patients table.
-- Also creates a private Supabase Storage bucket for consent files.
-- ============================================================

-- ── patients: add minor + consent columns ───────────────────
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS is_minor          boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_file_path text,
  ADD COLUMN IF NOT EXISTS consent_file_name text,
  ADD COLUMN IF NOT EXISTS consent_uploaded_at timestamptz;

-- ── Storage bucket: consent-files (private) ─────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'consent-files',
  'consent-files',
  false,
  5242880,  -- 5 MB
  ARRAY['application/pdf','image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Clinicians can upload and read only their own files.
-- File path convention: {clinician_id}/{patient_display_code}/{filename}
DROP POLICY IF EXISTS consent_upload   ON storage.objects;
DROP POLICY IF EXISTS consent_download ON storage.objects;
DROP POLICY IF EXISTS consent_delete   ON storage.objects;

CREATE POLICY consent_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'consent-files' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY consent_download ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'consent-files' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY consent_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'consent-files' AND (storage.foldername(name))[1] = auth.uid()::text);
