import { useEffect, useRef, useState } from 'react'
import { ArrowRight, TriangleAlert } from 'lucide-react'
import { useAppView } from '../context/AppViewContext'
import { useAuth } from '../context/AuthContext'
import { getPatient } from '../api/patients'
import { hasConsentFile } from '../api/patientFiles'
import PatientWorkspaceHeader from '../components/patients/PatientWorkspaceHeader'
import PatientWorkspaceActions from '../components/patients/PatientWorkspaceActions'
import PatientDocumentHistory from '../components/patients/PatientDocumentHistory'
import PatientFilesSection from '../components/patients/PatientFilesSection'
import ConsentBanner from '../components/patients/ConsentGate'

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
        if (result?.isMinor) {
          const hasConsent = await hasConsentFile(result.id)
          if (!cancelled) setNeedsConsent(!hasConsent)
        } else {
          if (!cancelled) setNeedsConsent(false)
        }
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
