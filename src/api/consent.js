import { supabase } from './supabaseClient'
import { logAction } from './auditLog'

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
  const ext = file.name.split('.').pop()
  const storagePath = `${clinicianId}/${patientDisplayCode}/consent_${Date.now()}.${ext}`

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
