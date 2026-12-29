import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mic, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getPatient } from '../../api/patients'
import { hasConsentFile, uploadPatientFile, ALLOWED_MIME_TYPES, MAX_FILE_BYTES } from '../../api/patientFiles'
import { getRecordingConsent } from '../../api/consent'
import { formatDate } from '../../utils/formatDate'
import { notifyConsentChanged } from '../../api/consentGate'
import RecordingConsentModal from '../patients/RecordingConsentModal'

const CONSENT_CATEGORY = 'הסכמת הורים'

// The two consents the app requires, shown wherever the wizard needs them:
//  • signed parental consent form for minors (the one file that is still stored in the cloud);
//  • informed consent to recording / AI processing.
// compact=true hides the "all done" lines so that finished consents do not take space on later steps.
export default function ConsentPanel({ patientId, compact = false }) {
  const { clinician } = useAuth()
  const [patient, setPatient] = useState(null)
  const [parentOk, setParentOk] = useState(true)
  const [recording, setRecording] = useState(null) // null=loading, false=missing, object=signed
  const [showModal, setShowModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const p = await getPatient(patientId)
        const [hasConsent, rec] = await Promise.all([
          p?.isMinor ? hasConsentFile(p.id) : Promise.resolve(true),
          getRecordingConsent(patientId),
        ])
        if (cancelled) return
        setPatient(p)
        setParentOk(Boolean(hasConsent))
        setRecording(rec ?? false)
      } catch (err) {
        console.error('kai: consent status failed', err?.name)
      }
    })()
    return () => { cancelled = true }
  }, [patientId])

  async function handleFile(file) {
    if (!file || !patient) return
    setError(null)
    if (!ALLOWED_MIME_TYPES.includes(file.type)) { setError('סוג קובץ לא נתמך. יש להעלות PDF, Word, תמונה או TXT.'); return }
    if (file.size > MAX_FILE_BYTES) { setError('הקובץ גדול מדי (מקסימום 10MB).'); return }
    setBusy(true)
    try {
      await uploadPatientFile(patient.id, patient.displayCode, clinician?.id, file, CONSENT_CATEGORY)
      setParentOk(true)
      notifyConsentChanged()
    } catch (err) {
      setError('שגיאה בהעלאה: ' + (err?.message ?? 'נסי שוב'))
    } finally {
      setBusy(false)
    }
  }

  if (!patient || recording === null) return null
  const btn = 'flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60'

  return (
    <div className="space-y-2" data-testid="consent-panel">
      {patient.isMinor && !parentOk && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="flex items-start gap-2 text-sm text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><span className="font-bold">חסר טופס הסכמת הורה</span> (מטופל/ת קטין/ה). יש להעלות את הטופס החתום לפני המשך העבודה.</span>
          </p>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${btn} w-full bg-amber-600 text-white hover:bg-amber-700 sm:w-auto`}>
            {busy ? 'מעלה…' : 'העלאת טופס הסכמה'}
          </button>
          <p className="text-xs text-amber-800">הטופס החתום הוא הקובץ היחיד שנשמר בענן, כהוכחת הסכמה.</p>
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          <input ref={fileRef} type="file" accept=".pdf,.docx,.doc,.txt,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      )}
      {patient.isMinor && parentOk && !compact && (
        <p className="flex items-center gap-2 rounded-xl border border-success-200 bg-success-50 px-4 py-2.5 text-sm text-success-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> טופס הסכמת הורה הועלה.
        </p>
      )}

      {recording === false && (
        <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
          <p className="flex items-start gap-2 text-sm text-blue-900">
            <Mic className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><span className="font-bold">הסכמה מדעת להקלטה —</span> יש לקבל את הסכמת המטופל לפני ביצוע הקלטה ועיבוד AI.</span>
          </p>
          <button type="button" onClick={() => setShowModal(true)} className={`${btn} w-full bg-blue-600 text-white hover:bg-blue-700 sm:w-auto`}>
            קבלת הסכמה מדעת
          </button>
        </div>
      )}
      {recording && !compact && (
        <p className="flex items-center gap-2 rounded-xl border border-success-200 bg-success-50 px-4 py-2.5 text-sm text-success-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          הסכמה מדעת להקלטה נחתמה ב-{formatDate(recording.signed_at)}
          <button type="button" onClick={() => setShowModal(true)} className="mr-auto min-h-11 rounded-lg border border-success-300 bg-white px-3 text-xs font-medium text-success-700 hover:bg-success-50">חידוש הסכמה</button>
        </p>
      )}

      {showModal && (
        <RecordingConsentModal
          patientId={patient.id}
          patientCode={patient.displayCode}
          onConsented={(row) => { setRecording(row); setShowModal(false); notifyConsentChanged() }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  )
}
