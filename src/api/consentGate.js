// The two consents the app requires, enforced in one place:
//   • a minor needs the signed parental-consent form before ANY draft is created (summary, assessment, series, new version);
//   • recording (and audio transcription) needs the patient's informed consent to record (and, for a minor, the parental form too).
// The screens disable the buttons and show why; this module is also called from the data layer, so a draft cannot be saved
// without the consent even if a screen forgets to check. (This is enforced in the app; the database itself does not yet refuse.)
import { useCallback, useEffect, useState } from 'react'
import { getPatient } from './patients'
import { hasConsentFile } from './patientFiles'
import { getRecordingConsent } from './consent'

export class ConsentMissingError extends Error {
  constructor(kind, message) { super(message); this.name = 'ConsentMissingError'; this.kind = kind }
}

export const MSG_PARENT = 'חסר טופס הסכמת הורה. למטופל/ת קטין/ה אי אפשר ליצור טיוטה לפני שהטופס החתום הועלה.'
export const MSG_RECORDING = 'חסרה הסכמה מדעת להקלטה. אי אפשר להקליט או לתמלל לפני שהמטופל/ת חתם/ה על ההסכמה.'

const listeners = new Set()
export const notifyConsentChanged = () => listeners.forEach((fn) => fn())
export const subscribeConsentChanged = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }

/** { isMinor, parentOk, recordingOk }. A lookup that fails counts as "missing" (fail closed). */
export async function getConsentStatus(patientId) {
  const p = await getPatient(patientId)
  const isMinor = Boolean(p?.isMinor)
  const [parentOk, rec] = await Promise.all([
    isMinor ? hasConsentFile(patientId).catch(() => false) : Promise.resolve(true),
    getRecordingConsent(patientId).catch(() => null),
  ])
  return { isMinor, parentOk: Boolean(parentOk), recordingOk: Boolean(rec) }
}

export async function assertDraftAllowed(patientId) {
  if (!patientId) return
  const s = await getConsentStatus(patientId)
  if (s.isMinor && !s.parentOk) throw new ConsentMissingError('parent', MSG_PARENT)
}

export async function assertRecordingAllowed(patientId) {
  if (!patientId) throw new ConsentMissingError('recording', MSG_RECORDING)
  const s = await getConsentStatus(patientId)
  if (s.isMinor && !s.parentOk) throw new ConsentMissingError('parent', MSG_PARENT)
  if (!s.recordingOk) throw new ConsentMissingError('recording', MSG_RECORDING)
}

/** Live consent status for a screen. draftBlocked / recordBlocked are true while loading (fail closed). */
export function useConsentStatus(patientId) {
  const [status, setStatus] = useState(null)
  const load = useCallback(async () => {
    if (!patientId) return setStatus(null)
    try { setStatus(await getConsentStatus(patientId)) } catch { setStatus({ isMinor: true, parentOk: false, recordingOk: false, failed: true }) }
  }, [patientId])
  useEffect(() => { setStatus(null); load() }, [load])
  useEffect(() => subscribeConsentChanged(load), [load])
  const draftBlocked = !status || (status.isMinor && !status.parentOk)
  const recordBlocked = !status || draftBlocked || !status.recordingOk
  const reason = !status ? null : (status.isMinor && !status.parentOk) ? MSG_PARENT : !status.recordingOk ? MSG_RECORDING : null
  return { status, loading: !status, draftBlocked, recordBlocked, draftReason: status && status.isMinor && !status.parentOk ? MSG_PARENT : null, recordReason: reason }
}
