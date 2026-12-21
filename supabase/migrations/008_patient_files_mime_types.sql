-- ============================================================
-- Migration 008: allow DOCX / DOC / TXT in the patient-files bucket
--
-- HOW TO RUN:
--   Supabase dashboard → SQL Editor → paste and run this file.
--
-- Migration 004 created the bucket with PDF + images only, so uploading a
-- Word/text document under "מסמכי המטופל" is rejected by Storage itself.
-- The app (src/api/patientFiles.js) already allows these types.
-- ============================================================
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp'
]
WHERE id = 'patient-files';
