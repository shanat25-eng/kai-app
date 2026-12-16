import { supabase } from './supabaseClient'
import { logAction } from './auditLog'

// ── Recording consent (all patients) ────────────────────────

export const RECORDING_CONSENT_VERSION = '1.0'

/**
 * Returns the active recording consent for a patient, or null.
 * Falls back to null on error (migration not yet run).
 */
export async function getRecordingConsent(patientId) {
  const { data, error } = await supabase
    .from('patient_recording_consents')
    .select('*')
    .eq('patient_id', patientId)
    .is('withdrawn_at', null)
    .order('signed_at', { ascending: false })
    .maybeSingle()

  if (error) {
    console.warn('kai: recording consent check failed', error.message)
    return null
  }
  return data
}

/**
 * Saves a new recording consent (and withdraws any prior active consent for this patient).
 * @param {string} patientId
 * @param {string} clinicianId
 * @param {string|null} signatureData — PNG data URI, or null if skipped
 */
export async function saveRecordingConsent(patientId, clinicianId, signatureData = null) {
  // Withdraw any existing active consents for this patient
  await supabase
    .from('patient_recording_consents')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('patient_id', patientId)
    .eq('clinician_id', clinicianId)
    .is('withdrawn_at', null)

  const { data, error } = await supabase
    .from('patient_recording_consents')
    .insert({
      patient_id: patientId,
      clinician_id: clinicianId,
      signature_data: signatureData,
      consent_version: RECORDING_CONSENT_VERSION,
    })
    .select()
    .single()

  if (error) throw error

  await logAction({
    clinicianId,
    actionType: 'recording_consent_signed',
    entityType: 'Patient',
    entityId: patientId,
  })

  return data
}

/**
 * Withdraws the active recording consent for a patient.
 */
export async function withdrawRecordingConsent(patientId, clinicianId) {
  const { error } = await supabase
    .from('patient_recording_consents')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('patient_id', patientId)
    .eq('clinician_id', clinicianId)
    .is('withdrawn_at', null)

  if (error) throw error

  await logAction({
    clinicianId,
    actionType: 'recording_consent_withdrawn',
    entityType: 'Patient',
    entityId: patientId,
  })
}

// ── Minor consent (file upload) ──────────────────────────────

/**
 * Returns true when the patient is a minor AND has no uploaded consent file.
 * Falls back to false on error (migration not yet run).
 */
export async function isConsentRequired(patientId) {
  const { data, error } = await supabase
    .from('patients')
    .select('is_minor, consent_file_path')
    .eq('id', patientId)
    .maybeSingle()

  if (error) {
    console.warn('kai: consent check failed', error.message)
    return false
  }
  return !!(data?.is_minor && !data?.consent_file_path)
}

/**
 * Returns consent metadata for a patient, or null if not a minor / not found.
 */
export async function getConsentStatus(patientId) {
  const { data, error } = await supabase
    .from('patients')
    .select('is_minor, consent_file_path, consent_file_name, consent_uploaded_at')
    .eq('id', patientId)
    .maybeSingle()

  if (error) return null
  return data
}

/**
 * Uploads a consent file and records its path on the patient row.
 * @param {string} patientId
 * @param {string} patientDisplayCode
 * @param {string} clinicianId
 * @param {File} file
 */
export async function uploadConsentFile(patientId, patientDisplayCode, clinicianId, file) {
  const ext = file.name.split('.').pop().toLowerCase()
  const storagePath = `${clinicianId}/${patientId}/consent_${crypto.randomUUID()}.${ext}`

  const { error: uploadErr } = await supabase.storage
    .from('consent-files')
    .upload(storagePath, file, { upsert: true })
  if (uploadErr) throw uploadErr

  const now = new Date().toISOString()
  const { error: updateErr } = await supabase
    .from('patients')
    .update({
      consent_file_path: storagePath,
      consent_file_name: file.name,
      consent_uploaded_at: now,
    })
    .eq('id', patientId)
  if (updateErr) throw updateErr

  await logAction({
    clinicianId,
    actionType: 'consent_uploaded',
    entityType: 'Patient',
    entityId: patientId,
  })
}

/**
 * Sets or clears the is_minor flag on a patient.
 */
export async function setPatientMinorFlag(patientId, isMinor) {
  const { error } = await supabase
    .from('patients')
    .update({ is_minor: isMinor })
    .eq('id', patientId)
  if (error) throw error
}
