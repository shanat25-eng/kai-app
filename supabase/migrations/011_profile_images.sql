-- ============================================================
-- Migration 011: move the logo and stamp images out of the sign-in token
--
-- WHY: images were stored in auth user_metadata. Everything in user_metadata is copied into the access token
-- (JWT) that is sent with EVERY request. A few hundred KB of image made the token too large, so requests were
-- refused (HTTP 494 on Vercel, "Failed to fetch" on Supabase) and the clinician could not sign in or save.
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste and run this whole file once.
-- It is safe to run twice. Order matters: add columns, copy the images, THEN remove them from the token data.
-- ============================================================

ALTER TABLE clinician_agreements ADD COLUMN IF NOT EXISTS logo_data  text;
ALTER TABLE clinician_agreements ADD COLUMN IF NOT EXISTS stamp_data text;

-- 1. Keep existing images: copy them to the new columns (only for clinicians who already have an agreement row).
UPDATE clinician_agreements ca
SET logo_data  = COALESCE(ca.logo_data,  u.raw_user_meta_data ->> 'logo_data'),
    stamp_data = COALESCE(ca.stamp_data, u.raw_user_meta_data ->> 'stamp_data')
FROM auth.users u
WHERE u.id = ca.clinician_id
  AND (u.raw_user_meta_data ? 'logo_data' OR u.raw_user_meta_data ? 'stamp_data');

-- 2. Remove them from the token data, but only where the copy succeeded (no image is lost).
UPDATE auth.users u
SET raw_user_meta_data = u.raw_user_meta_data - 'logo_data' - 'stamp_data'
FROM clinician_agreements ca
WHERE ca.clinician_id = u.id
  AND (u.raw_user_meta_data ? 'logo_data' OR u.raw_user_meta_data ? 'stamp_data')
  AND ((u.raw_user_meta_data ->> 'logo_data')  IS NULL OR ca.logo_data  IS NOT NULL)
  AND ((u.raw_user_meta_data ->> 'stamp_data') IS NULL OR ca.stamp_data IS NOT NULL);

-- 3. Clinicians who have NOT accepted the agreement yet have no row to copy the images into. Their images are
--    removed from the token data anyway (otherwise they stay locked out); they can upload them again in Settings.
UPDATE auth.users u
SET raw_user_meta_data = u.raw_user_meta_data - 'logo_data' - 'stamp_data'
WHERE (u.raw_user_meta_data ? 'logo_data' OR u.raw_user_meta_data ? 'stamp_data')
  AND NOT EXISTS (SELECT 1 FROM clinician_agreements ca WHERE ca.clinician_id = u.id);

-- Check afterwards (should show small numbers, a few KB at most):
--   select email, length(raw_user_meta_data::text) as metadata_chars from auth.users order by 2 desc;
