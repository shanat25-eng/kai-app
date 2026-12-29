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
    .select('*')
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
 * @param {string} clinicianId
 * @param {string|null} signatureData — PNG data URI, or null if skipped
 */
export async function acceptAgreement(clinicianId, signatureData = null) {
  let error = null
  try {
    const res = await supabase
      .from('clinician_agreements')
      .upsert(
        {
          clinician_id: clinicianId,
          agreed_at: new Date().toISOString(),
          version: AGREEMENT_VERSION,
          signature_data: signatureData,
        },
        { onConflict: 'clinician_id' },
      )
    error = res.error
  } catch (err) {
    error = err
  }
  if (!error) return
  // The browser could not reach the database at all ("Failed to fetch": network, extension or CORS problem).
  // Fall back to our own server, which saves the same row with the clinician's own token.
  if (/failed to fetch|networkerror|load failed/i.test(`${error?.message ?? ''} ${error}`)) {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    const resp = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}/accept-agreement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ version: AGREEMENT_VERSION, signatureData }),
    })
    if (resp.ok) return
    const detail = await resp.json().catch(() => ({}))
    const e = new Error(detail?.error || `שמירה דרך השרת נכשלה (${resp.status})`)
    e.code = detail?.code
    throw e
  }
  throw error
}

/**
 * Updates only the signature on an existing agreement row (for Settings update).
 * @param {string} clinicianId
 * @param {string|null} signatureData — PNG data URI or null to remove
 */
export async function updateSignature(clinicianId, signatureData) {
  const { error } = await supabase
    .from('clinician_agreements')
    .update({ signature_data: signatureData })
    .eq('clinician_id', clinicianId)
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

/**
 * Saves demo agreement acceptance to localStorage.
 * @param {string|null} signatureData
 */
export function acceptDemoAgreement(signatureData = null) {
  localStorage.setItem(
    DEMO_AGREEMENT_KEY,
    JSON.stringify({
      agreed_at: new Date().toISOString(),
      version: AGREEMENT_VERSION,
      signature_data: signatureData,
    }),
  )
}

/** Updates only the signature in the demo localStorage record. */
export function updateDemoSignature(signatureData) {
  const existing = getDemoAgreement() ?? {}
  localStorage.setItem(DEMO_AGREEMENT_KEY, JSON.stringify({ ...existing, signature_data: signatureData }))
}

/** Clears demo agreement from localStorage (called on demo logout). */
export function clearDemoAgreement() {
  localStorage.removeItem(DEMO_AGREEMENT_KEY)
}
