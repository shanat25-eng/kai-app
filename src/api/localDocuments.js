// Patient documents are NOT stored by the app. The clinician picks a file from her computer, it is read
// in this browser (Word / text / text-PDF only), and the text is kept in MEMORY of this tab only:
//   • never uploaded, never written to localStorage / the database;
//   • gone when she removes it, logs out, or closes/reloads the tab.
// The original file itself is never kept at all (only the text extracted from it).
import { extractTextLocally, NeedsManualEntry } from '../utils/localText'

export const LOCAL_DOC_EXTENSIONS = ['docx', 'txt', 'pdf']
export const LOCAL_DOC_ACCEPT = LOCAL_DOC_EXTENSIONS.map((e) => `.${e}`).join(',')
const MAX_BYTES = 10 * 1024 * 1024

const tray = new Map() // patientId -> [{ id, fileName, category, uploadedAt, text, fileSize, _local: true }]
const listeners = new Set()
const notify = () => listeners.forEach((fn) => fn())
export function subscribeLocalDocuments(fn) { listeners.add(fn); return () => listeners.delete(fn) }

export function listLocalDocuments(patientId) { return [...(tray.get(patientId) ?? [])] }

export const NOT_SUPPORTED_MESSAGE =
  'אפשר להשתמש רק בקובצי Word (docx), טקסט (txt) ו-PDF שיש בו טקסט. תמונות וסריקות לא נקראות ולא נשלחות. אפשר להעתיק את הטקסט לקובץ Word או txt.'

/** Reads one picked File locally and adds its TEXT to the in-memory tray. Throws a Hebrew-message Error. */
export async function addLocalDocument(patientId, file, { category = 'אחר' } = {}) {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!LOCAL_DOC_EXTENSIONS.includes(ext)) throw new Error(NOT_SUPPORTED_MESSAGE)
  if (file.size > MAX_BYTES) throw new Error('הקובץ גדול מדי (מקסימום 10MB).')
  let text
  try {
    text = await extractTextLocally(file, file.name)
  } catch (err) {
    if (err instanceof NeedsManualEntry) {
      throw new Error('ה-PDF הוא כנראה סריקה (אין בו טקסט). סריקות לא נקראות ולא נשלחות. אפשר להעתיק את הטקסט לקובץ Word או txt.')
    }
    throw new Error('לא הצלחתי לקרוא את הקובץ. ייתכן שהוא פגום או מוגן בסיסמה.')
  }
  if (!text) throw new Error('לא נמצא טקסט בקובץ.')
  const entry = { id: `local-${crypto.randomUUID()}`, fileName: file.name, category, uploadedAt: new Date().toISOString(), text, fileSize: file.size, _local: true }
  tray.set(patientId, [entry, ...(tray.get(patientId) ?? [])])
  notify()
  return entry
}

/** Text that was already extracted locally elsewhere (e.g. an older cloud file read in the browser). */
export function addLocalDocumentFromText(patientId, { fileName, category = 'אחר', text }) {
  const entry = { id: `local-${crypto.randomUUID()}`, fileName, category, uploadedAt: new Date().toISOString(), text, fileSize: text.length, _local: true }
  tray.set(patientId, [entry, ...(tray.get(patientId) ?? [])])
  notify()
  return entry
}

export function removeLocalDocument(patientId, id) {
  tray.set(patientId, (tray.get(patientId) ?? []).filter((d) => d.id !== id))
  notify()
}

/** Re-keys the in-memory documents (e.g. from the "new patient" draft to the real patient once it is created). */
export function moveLocalDocuments(fromId, toId) {
  const items = tray.get(fromId) ?? []
  if (items.length === 0) return
  tray.set(toId, [...items, ...(tray.get(toId) ?? [])])
  tray.delete(fromId)
  notify()
}

export function clearLocalDocuments() { tray.clear(); notify() }
