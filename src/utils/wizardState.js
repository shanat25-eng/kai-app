// Autosave for the step-by-step report flow ("wizard").
//
// Privacy: everything is kept ONLY in this browser (localStorage), under the "kai:" prefixes that are wiped on logout.
//   • progress per patient (which step, which draft document) — no personal details at all;
//   • the new-patient form: the anonymous fields as plain JSON, the identifying fields (name / ID / birth date …) and
//     the free-text session notes ENCRYPTED with the per-tab session key, so they cannot be read after the tab is closed.
import { encryptForStorage, decryptFromStorage } from './localEncryption'

export const WIZARD_PREFIX = 'kai:wizard:'
const NEW_DRAFT_KEY = 'kai:localdetails:__wizard_new_patient__' // "kai:localdetails:" is wiped on logout already

// The short step flows. Each opens from the patient screen (or "new patient") and has its own few steps:
//   doc     = pick a document from the computer (read locally, optional)   details = patient details (new patient only)
//   create  = the screen that builds the draft (summary / assessment / report request)   approve = edit, approve, download
export const FLOWS = {
  new_patient: { title: 'מטופל חדש', steps: [{ key: 'doc', label: 'מסמך' }, { key: 'details', label: 'פרטי מטופל' }] },
  session: { title: 'סיכום מפגש', steps: [{ key: 'create', label: 'סיכום מפגש' }, { key: 'approve', label: 'אישור והורדה' }] },
  assessment: { title: 'אבחון ראשוני', steps: [{ key: 'doc', label: 'מסמך' }, { key: 'create', label: 'אבחון' }, { key: 'approve', label: 'אישור והורדה' }] },
  series: { title: 'סיכום מפגשים / בקשה', steps: [{ key: 'doc', label: 'מסמכים' }, { key: 'create', label: 'בקשה לסיכום' }, { key: 'approve', label: 'אישור והורדה' }] },
}
export function flowForDocumentType(type) {
  if (type === 'initial_assessment') return 'assessment'
  if (type === 'series_summary' || type === 'continuation_request') return 'series'
  return 'session'
}

function readJson(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null } catch { return null }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full / blocked: autosave is best-effort */ }
}

// ---- progress per patient (no personal data) ----
export function loadProgress(patientId) { return patientId ? readJson(`${WIZARD_PREFIX}progress:${patientId}`) : null }
export function saveProgress(patientId, patch) {
  if (!patientId) return
  writeJson(`${WIZARD_PREFIX}progress:${patientId}`, { ...(loadProgress(patientId) ?? {}), ...patch, at: Date.now() })
}
export function clearProgress(patientId) { try { localStorage.removeItem(`${WIZARD_PREFIX}progress:${patientId}`) } catch { /* ignore */ } }

// ---- step-4 input (session date + what happened) per patient, encrypted ----
const inputKey = (patientId) => `${WIZARD_PREFIX}input:${patientId}`
export async function saveSessionInput(patientId, data) {
  if (!patientId) return
  try { localStorage.setItem(inputKey(patientId), await encryptForStorage(JSON.stringify(data))) } catch { /* best effort */ }
}
export async function loadSessionInput(patientId) {
  try {
    const raw = localStorage.getItem(inputKey(patientId))
    return raw ? JSON.parse(await decryptFromStorage(raw)) : null
  } catch { return null } // key gone (tab was closed) → nothing to restore
}
export function clearSessionInput(patientId) { try { localStorage.removeItem(inputKey(patientId)) } catch { /* ignore */ } }

// ---- new-patient form (before the patient exists) ----
export async function saveNewPatientDraft({ form, localForm, step }) {
  try {
    const identifying = await encryptForStorage(JSON.stringify(localForm))
    localStorage.setItem(NEW_DRAFT_KEY, JSON.stringify({ step, form, identifying, at: Date.now() }))
  } catch { /* best effort */ }
}
export async function loadNewPatientDraft() {
  const d = readJson(NEW_DRAFT_KEY)
  if (!d) return null
  let localForm = null
  try { localForm = JSON.parse(await decryptFromStorage(d.identifying)) } catch { /* tab was closed: identifying part is unreadable */ }
  return { step: d.step, form: d.form, localForm, at: d.at }
}
export function clearNewPatientDraft() { try { localStorage.removeItem(NEW_DRAFT_KEY) } catch { /* ignore */ } }
