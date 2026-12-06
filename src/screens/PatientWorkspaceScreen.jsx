import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Mic, Trash2, TriangleAlert } from 'lucide-react'
import { useAppView } from '../context/AppViewContext'
import { useAuth } from '../context/AuthContext'
import { getPatient, deletePatient } from '../api/patients'
import { hasConsentFile } from '../api/patientFiles'
import { getRecordingConsent } from '../api/consent'
import { formatDate } from '../utils/formatDate'
import PatientWorkspaceHeader from '../components/patients/PatientWorkspaceHeader'
import PatientWorkspaceActions from '../components/patients/PatientWorkspaceActions'
import PatientDocumentHistory from '../components/patients/PatientDocumentHistory'
import PatientFilesSection from '../components/patients/PatientFilesSection'
import ConsentBanner from '../components/patients/ConsentGate'
import RecordingConsentModal from '../components/patients/RecordingConsentModal'

// מסך העבודה של מטופל בודד — נקודת הכניסה המרכזית לעבודה קלינית עם מטופל.
// ה-ID הפנימי מוזרם דרך AppViewContext (openPatientWorkspace), לעולם לא
// מ-URL/route, ולעולם לא מוצג למשתמשת. הזהות הנראית היא displayCode בלבד.
//
// המסך מרכיב שלושה חלקים עצמאיים:
//   1. PatientWorkspaceHeader   — displayCode / ageRange / treatmentArea בלבד
//   2. PatientWorkspaceActions  — 3 פעולות עתידיות (placeholders בשלב הזה)
//   3. PatientDocumentHistory   — היסטוריית מסמכים דרך api/documents.js בלבד
//
// טעינה, שגיאה, ו-"מטופל לא נמצא" מטופלים ברמת המסך כדי שהרכיבים הפנימיים
// יקבלו רק patient תקין ולא צריכים לדעת על מצבי-קצה.
export default function PatientWorkspaceScreen() {
  const { selectedPatientId, closePatientWorkspace } = useAppView()
  const { clinician } = useAuth()

  const [patient, setPatient] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [needsConsent, setNeedsConsent] = useState(false)
  const [recordingConsent, setRecordingConsent] = useState(null) // null = unknown, false = missing, object = active
  const [showConsentModal, setShowConsentModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const filesSectionRef = useRef(null)

  useEffect(() => {
    // דגל cancelled מונע setState אחרי unmount — אם המשתמשת לוחצת "חזרה"
    // באמצע טעינה, אנחנו לא רוצים לעדכן state של קומפוננטה שכבר לא קיימת.
    let cancelled = false

    async function loadPatient() {
      if (!selectedPatientId) {
        setPatient(null)
        setIsLoading(false)
        setLoadError(null)
        return
      }

      setIsLoading(true)
      setLoadError(null)
      try {
        const result = await getPatient(selectedPatientId)
        if (cancelled) return
        setPatient(result)

        const [hasConsent, activeRecordingConsent] = await Promise.all([
          result?.isMinor ? hasConsentFile(result.id) : Promise.resolve(true),
          getRecordingConsent(selectedPatientId),
        ])
        if (cancelled) return
        setNeedsConsent(result?.isMinor ? !hasConsent : false)
        setRecordingConsent(activeRecordingConsent ?? false)
      } catch (err) {
        if (cancelled) return
        console.error('kai: failed to load patient', err)
        setLoadError('אירעה שגיאה בטעינת נתוני המטופל. נסי לחזור למסך המטופלים ולנסות שוב.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadPatient()
    return () => {
      cancelled = true
    }
  }, [selectedPatientId])

  // מצב לא צפוי — נכנסים למסך הזה רק דרך openPatientWorkspace(id), אבל אם
  // בכל זאת אין ID (למשל refresh של הדף בעתיד), מציגים fallback ידידותי
  // במקום מסך ריק/קרוס.
  if (!selectedPatientId) {
    return (
      <NotFoundState
        title="לא נבחר מטופל"
        description="חזרי למסך המטופלים ובחרי מטופל כדי לפתוח את מסך העבודה שלו."
        onBack={closePatientWorkspace}
      />
    )
  }

  return (
    <div className="space-y-6">
      {/* sticky -mx-4 px-4 מאפס את ה-padding של ContentArea כדי שהרצועה תגיע עד לקצוות */}
      <div className="sticky top-0 z-10 -mx-4 bg-white px-4 pb-3 pt-2 shadow-sm">
        <button
          type="button"
          onClick={closePatientWorkspace}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-base font-semibold text-white shadow transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 sm:w-auto sm:justify-start"
        >
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
          חזרה לרשימת המטופלים
        </button>
      </div>

      {isLoading && <HeaderSkeleton />}

      {!isLoading && loadError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{loadError}</p>
        </div>
      )}

      {!isLoading && !loadError && !patient && (
        <NotFoundState
          title="מטופל לא נמצא"
          description="ייתכן שהמטופל נמחק או שהקישור אינו תקין. חזרי למסך המטופלים כדי לראות את הרשימה העדכנית."
          onBack={closePatientWorkspace}
        />
      )}

      {!isLoading && !loadError && patient && (
        <>
          {needsConsent && (
            <ConsentBanner
              onScrollToFiles={() =>
                filesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            />
          )}

          {/* Recording consent banner */}
          {recordingConsent === false && (
            <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
              <Mic className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
              <p className="flex-1 text-sm text-blue-800">
                <span className="font-semibold">הסכמה מדעת להקלטה —</span>{' '}
                יש לקבל את הסכמת המטופל לפני ביצוע הקלטה ועיבוד AI.
              </p>
              <button
                type="button"
                onClick={() => setShowConsentModal(true)}
                className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
              >
                קבל הסכמה מדעת
              </button>
            </div>
          )}

          {recordingConsent && recordingConsent !== false && (
            <div className="flex items-center gap-2.5 rounded-xl border border-success-200 bg-success-50 px-4 py-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success-600" aria-hidden="true" />
              <p className="flex-1 text-xs text-success-700">
                הסכמה מדעת להקלטה נחתמה ב-
                <span className="font-semibold"> {formatDate(recordingConsent.signed_at)}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowConsentModal(true)}
                className="shrink-0 rounded-lg border border-success-300 bg-white px-2.5 py-1 text-xs font-medium text-success-700 transition-colors hover:bg-success-50"
              >
                חדש הסכמה
              </button>
            </div>
          )}

          <PatientWorkspaceHeader patient={patient} onPatientUpdate={setPatient} />
          <PatientWorkspaceActions />
          <div ref={filesSectionRef}>
            <PatientFilesSection
              patient={patient}
              clinicianId={clinician?.id}
              onConsentFileAdded={() => setNeedsConsent(false)}
            />
          </div>
          <PatientDocumentHistory patientId={patient.id} />

          {/* Delete patient */}
          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => { setDeleteError(null); setShowDeleteConfirm(true) }}
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-base font-semibold text-red-700 transition-colors hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-400"
            >
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              מחק מטופל
            </button>
          </div>

          {showConsentModal && (
            <RecordingConsentModal
              patientId={patient.id}
              patientCode={patient.displayCode}
              onConsented={(row) => { setRecordingConsent(row); setShowConsentModal(false) }}
              onClose={() => setShowConsentModal(false)}
            />
          )}

          {showDeleteConfirm && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ws-delete-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
              onClick={(e) => { if (e.target === e.currentTarget && !isDeleting) setShowDeleteConfirm(false) }}
            >
              <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
                    <TriangleAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
                  </div>
                  <h2 id="ws-delete-title" className="text-lg font-bold text-slate-900">מחיקת מטופל</h2>
                </div>

                <p className="mb-1 text-base text-slate-700">
                  האם את בטוחה? מחיקה היא סופית ותמחק את כל המסמכים של המטופל{' '}
                  <span className="font-semibold">{patient.displayCode}</span>.
                </p>
                <p className="mb-5 text-sm text-slate-500">לא ניתן לשחזר.</p>

                {deleteError && (
                  <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{deleteError}</p>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={async () => {
                      setIsDeleting(true)
                      setDeleteError(null)
                      try {
                        await deletePatient(patient.id, clinician.id)
                        closePatientWorkspace()
                      } catch (err) {
                        setDeleteError('המחיקה נכשלה. נסי שוב.')
                        setIsDeleting(false)
                      }
                    }}
                    className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                  >
                    {isDeleting ? 'מוחק…' : 'כן, מחק'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    ביטול
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// שלד טעינה לכותרת — משמר את הגובה הצפוי כדי שהעמוד לא "יקפוץ"
// כשהנתונים מגיעים.
function HeaderSkeleton() {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white px-5 py-4" aria-hidden="true">
      <div className="h-6 w-40 animate-pulse rounded-lg bg-slate-100" />
      <div className="h-4 w-64 animate-pulse rounded-lg bg-slate-100" />
    </div>
  )
}

// מצב "לא נמצא" משותף — משמש גם ל-selectedPatientId חסר וגם ל-patient=null.
// עקבי עם הסגנון של PatientsEmptyState (dashed border, טקסט מרכזי, כפתור פעולה).
function NotFoundState({ title, description, onBack }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        <p className="max-w-sm text-sm text-slate-500">{description}</p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className="mt-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
      >
        חזרה למטופלים
      </button>
    </div>
  )
}
