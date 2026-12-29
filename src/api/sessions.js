import { assertDraftAllowed } from './consentGate'
import { supabase } from './supabaseClient'
import { logAction } from './auditLog'
import { redactForAi } from '../utils/redact'

// Names and other identifiers are removed in the browser BEFORE free text is saved to the cloud database.
const clean = (t) => (typeof t === 'string' ? redactForAi(t).text : t)

function toApp(row) {
  if (!row) return null
  return {
    id: row.id,
    patientId: row.patient_id,
    sessionDate: row.session_date,
    inputMethod: row.input_method,
    sourceText: row.source_text,
    createdAt: row.created_at,
  }
}

/** @returns {Promise<import('../types/entities').Session[]>} */
export async function listSessionsByPatient(patientId) {
  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('patient_id', patientId)
    .order('created_at')
  if (error) throw error
  return data.map(toApp)
}

/** Updates the stored notes (and date) of an existing session. */
export async function updateSessionSourceText(id, { sourceText, sessionDate }) {
  const patch = { source_text: clean(sourceText) }
  if (sessionDate) patch.session_date = sessionDate
  const { data, error } = await supabase.from('sessions').update(patch).eq('id', id).select().single()
  if (error) throw error
  return toApp(data)
}

/** @returns {Promise<import('../types/entities').Session|null>} */
export async function getSession(id) {
  const { data, error } = await supabase.from('sessions').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return toApp(data)
}

/**
 * @param {{patientId: string, sessionDate: string, inputMethod: import('../types/entities').InputMethod, sourceText: string}} data
 * @param {string} clinicianId
 */
export async function listTodaySessions() {
  const today = new Date().toISOString().split('T')[0]
  const { data, error } = await supabase
    .from('sessions')
    .select('*, patient:patient_id(id, display_code, treatment_area)')
    .eq('session_date', today)
    .order('created_at')
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...toApp(row),
    patientCode: row.patient?.display_code ?? null,
    treatmentArea: row.patient?.treatment_area ?? null,
  }))
}

export async function createSession(data, clinicianId) {
  await assertDraftAllowed(data.patientId)
  const { data: row, error } = await supabase
    .from('sessions')
    .insert({
      patient_id: data.patientId,
      session_date: data.sessionDate,
      input_method: data.inputMethod,
      source_text: clean(data.sourceText),
      clinician_id: clinicianId,
    })
    .select()
    .single()
  if (error) throw error
  const session = toApp(row)
  await logAction({ clinicianId, actionType: 'created', entityType: 'Session', entityId: session.id })
  return session
}
