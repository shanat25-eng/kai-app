import { supabase } from './supabaseClient'

export const AGREEMENT_VERSION = '1.0'

// ── Supabase-backed (real accounts) ─────────────────────────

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

// ── localStorage-backed (demo mode — no Supabase account) ───

const DEMO_AGREEMENT_KEY = `kai:demo:agreement:${AGREEMENT_VERSION}`

/** Returns the locally stored demo agreement, or null. */
export function getDemoAgreement() {
  try {
    const raw = localStorage.getItem(DEMO_AGREEMENT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** Saves demo agreement acceptance to localStorage. */
export function acceptDemoAgreement() {
  localStorage.setItem(
    DEMO_AGREEMENT_KEY,
    JSON.stringify({ agreed_at: new Date().toISOString(), version: AGREEMENT_VERSION }),
  )
}

/** Clears demo agreement from localStorage (called on demo logout). */
export function clearDemoAgreement() {
  localStorage.removeItem(DEMO_AGREEMENT_KEY)
}
