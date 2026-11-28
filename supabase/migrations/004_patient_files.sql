-- ============================================================
-- Migration 004: Patient Files — general document storage
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Replaces the per-category consent flow with a unified files table.
-- Categories: הסכמת הורים, אבחון, בדיקות, סיכום טיפול, אחר
--
-- Future: parent_link_token column is reserved for the upcoming
-- parent-facing upload/sign link feature (currently unused).
-- ============================================================

CREATE TABLE IF NOT EXISTS patient_files (
  id           uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  patient_id   uuid        NOT NULL REFERENCES patients(id)  ON DELETE CASCADE,
  clinician_id uuid        NOT NULL REFERENCES auth.users(id),
  file_name    text        NOT NULL,
  file_path    text        NOT NULL,
  category     text        NOT NULL,
  file_size    bigint,
  mime_type    text,
  source       text        NOT NULL DEFAULT 'clinician',  -- 'clinician' | 'parent' (future)
  uploaded_at  timestamptz NOT NULL DEFAULT now()
);

-- Reserved for future parent-upload-link feature (nullable until implemented)
ALTER TABLE patient_files
  ADD COLUMN IF NOT EXISTS parent_link_token text;

ALTER TABLE patient_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS own_patient_files ON patient_files;
CREATE POLICY own_patient_files ON patient_files
  USING  (clinician_id = auth.uid())
  WITH CHECK (clinician_id = auth.uid());

-- ── Storage bucket: patient-files (private) ─────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'patient-files',
  'patient-files',
  false,
  10485760,  -- 10 MB
  ARRAY['application/pdf','image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Path convention: {clinician_id}/{patient_display_code}/{timestamp}_{filename}
DROP POLICY IF EXISTS pf_upload   ON storage.objects;
DROP POLICY IF EXISTS pf_download ON storage.objects;
DROP POLICY IF EXISTS pf_delete   ON storage.objects;

CREATE POLICY pf_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'patient-files' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY pf_download ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'patient-files' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY pf_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'patient-files' AND (storage.foldername(name))[1] = auth.uid()::text);
