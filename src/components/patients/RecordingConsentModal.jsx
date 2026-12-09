import { useState } from 'react'
import { Mic, ShieldCheck, X, CheckCheck, TriangleAlert } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { saveRecordingConsent } from '../../api/consent'
import { formatDate } from '../../utils/formatDate'
import SignaturePad from '../common/SignaturePad'

const CONSENT_VERSION = '1.0'

const CONSENT_CLAUSES = [
  'ההקלטה הקולית של הפגישה תשמש לתמלול אוטומטי בלבד ותימחק לאחר העיבוד.',
  'התמלול יעובד באמצעות מערכת בינה מלאכותית (AI) ליצירת טיוטת סיכום קליני.',
  'הסיכום הסופי נבדק ומאושר על ידי הקלינאית המטפלת בלבד לפני כל שימוש.',
  'כל הנתונים הקליניים נשמרים בצורה מוצפנת ומאובטחת. הקלינאית המטפלת היא הגורם היחיד עם גישה לתיק.',
  'יש לי זכות לבטל הסכמה זו בכל עת, ולבקש מחיקת הנתונים שלי.',
]

/**
 * Modal for collecting informed consent from the patient (or guardian)
 * before audio recording and AI processing.
 *
 * Props:
 *  - patientId: string — Supabase patient uuid
 *  - patientCode: string — anonymous display code (e.g. "PT-101")
 *  - onConsented: (consentRow) => void — called after save
 *  - onClose: () => void
 */
export default function RecordingConsentModal({ patientId, patientCode, onConsented, onClose }) {
  const { clinician } = useAuth()
  const [signatureData, setSignatureData] = useState(null)
  const [agreed, setAgreed] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState(null)
  const [attemptedSave, setAttemptedSave] = useState(false)
  const [saved, setSaved] = useState(false)

  const today = formatDate(new Date().toISOString())

  async function handleSave() {
    setAttemptedSave(true)
    if (!agreed) {
      setError('יש לסמן את תיבת ההסכמה לפני האישור.')
      return
    }
    if (!clinician?.id) {
      setError('שגיאה: פרטי הקלינאית חסרים. נסי להתחבר מחדש.')
      return
    }
    if (!patientId) {
      setError('שגיאה: מזהה מטופל חסר.')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      const row = await saveRecordingConsent(patientId, clinician.id, signatureData)
      setSaved(true)
      setTimeout(() => onConsented(row), 1200)
    } catch (err) {
      console.error('kai: failed to save recording consent', {
        message: err?.message,
        code: err?.code,
        details: err?.details,
        patientId,
        clinicianId: clinician?.id,
      })
      const detail = err?.message ? ` (${err.message})` : ''
      setError(`שמירת ההסכמה נכשלה${detail}. נסי שוב.`)
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-lg"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 id="consent-modal-title" className="text-base font-bold text-slate-900">
              הסכמה מדעת להקלטה ועיבוד AI
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            aria-label="סגירה"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-4">
          {/* Consent document header */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>קוד מטופל: <span className="font-semibold text-slate-900">{patientCode}</span></span>
              <span>תאריך: <span className="font-semibold text-slate-900">{today}</span></span>
            </div>
            <div className="mt-1 text-slate-400">גרסת טופס: {CONSENT_VERSION}</div>
          </div>

          {/* Consent text */}
          <div>
            <p className="mb-3 text-sm font-semibold text-slate-800">
              אני מסכים/ה לתנאים הבאים:
            </p>
            <ul className="space-y-2.5">
              {CONSENT_CLAUSES.map((clause, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                  {clause}
                </li>
              ))}
            </ul>
          </div>

          {/* Signature pad */}
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-800">חתימת המטופל/ת:</p>
            <SignaturePad onSignatureChange={setSignatureData} height={110} />
            {signatureData && (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-success-700">
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                החתימה נשמרה
              </p>
            )}
          </div>

          {/* Agreement checkbox */}
          <label className={`flex cursor-pointer items-start gap-3 rounded-lg p-2 transition-colors ${attemptedSave && !agreed ? 'bg-red-50 ring-1 ring-red-400' : ''}`}>
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => { setAgreed(e.target.checked); setError(null) }}
              className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 accent-brand-600"
            />
            <span className="text-sm text-slate-700">
              קראתי את הסעיפים לעיל והסכמתי לכל אחד מהם.
            </span>
          </label>

          {saved && (
            <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-success-700">
              <CheckCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              ההסכמה נשמרה בהצלחה
            </p>
          )}

          {!saved && error && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-red-600">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100"
          >
            ביטול
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || saved}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {saved ? 'נשמר ✓' : isSaving ? 'שומרת…' : 'אישור וסגירה'}
          </button>
        </div>
      </div>
    </div>
  )
}
