import { supabase } from './supabaseClient'

export const AGREEMENT_VERSION = '1.0'

/**
 * Returns the accepted agreement row for this clinician, or null if not yet accepted.
 * Gracefully returns null (not an error) if the table doesn't exist yet.
 */
export async function getAgreement(clinicianId) {
  const { data, error } = await supabase
    .from('clinician_agreements')
    .select('agreed_at, version')
    .eq('clinician_id', clinicianId)
    .maybeSingle()

  if (error) {
    console.warn('kai: clinician_agreements query failed (migration pending?)', error.message)
    return null
  }
  return data
}

/**
 * Records the clinician's acceptance of the current agreement version.
 */
export async function acceptAgreement(clinicianId) {
  const { error } = await supabase
    .from('clinician_agreements')
    .upsert(
      { clinician_id: clinicianId, agreed_at: new Date().toISOString(), version: AGREEMENT_VERSION },
      { onConflict: 'clinician_id' },
    )
  if (error) throw error
}
