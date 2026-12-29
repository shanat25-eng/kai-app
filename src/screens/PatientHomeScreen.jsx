import { useEffect, useState } from 'react'
import { ArrowRight, FileSearch, FolderOpen, PlusCircle, TrendingUp, TriangleAlert, PenLine } from 'lucide-react'
import { useAppView, VIEWS } from '../context/AppViewContext'
import { getPatient } from '../api/patients'
import { listDocumentsByPatient } from '../api/documents'
import { DOCUMENT_TYPE, DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import { DOCUMENT_STATUS } from '../constants/documentStatus'
import { loadProgress, clearProgress } from '../utils/wizardState'
import { formatDate } from '../utils/formatDate'
import ConsentPanel from '../components/wizard/ConsentPanel'

// The short patient screen: three buttons, each opens its own short step flow. The old long page is behind "patient file".
export default function PatientHomeScreen() {
  const { selectedPatientId, setActiveView, startFlow, openDraft, openPatientWorkspace } = useAppView()
  const [patient, setPatient] = useState(null)
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [draft, setDraft] = useState(null) // unfinished draft to resume

  useEffect(() => {
    if (!selectedPatientId) return
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const [p, d] = await Promise.all([getPatient(selectedPatientId), listDocumentsByPatient(selectedPatientId)])
        if (cancelled) return
        setPatient(p); setDocs(d)
        // resume: the draft she was working on, if it still exists and is not approved
        const progress = loadProgress(selectedPatientId)
        const pending = progress?.documentId ? d.find((x) => x.id === progress.documentId && x.status !== DOCUMENT_STATUS.APPROVED) : null
        if (progress?.documentId && !pending) clearProgress(selectedPatientId)
        setDraft(pending ?? null)
      } catch (err) {
        console.error('kai: patient screen failed', err?.name)
        if (!cancelled) setError('אירעה שגיאה בטעינת המטופל. נסי לחזור לרשימה ולנסות שוב.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [selectedPatientId])

  const back = (
    <button type="button" onClick={() => setActiveView(VIEWS.PATIENTS)}
      className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
      <ArrowRight className="h-4 w-4" aria-hidden="true" /> לרשימת המטופלים
    </button>
  )

  if (!selectedPatientId) return <div className="space-y-4">{back}<p className="text-sm text-slate-600">לא נבחר מטופל.</p></div>
  if (loading) return <div className="space-y-3">{back}<div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-slate-100" aria-hidden="true" /></div>
  if (error || !patient) {
    return (
      <div className="space-y-4">{back}
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error ?? 'המטופל לא נמצא.'}
        </p>
      </div>
    )
  }

  const of = (t) => docs.filter((d) => d.documentType === t)
  const assessments = of(DOCUMENT_TYPE.INITIAL_ASSESSMENT)
  const sessions = of(DOCUMENT_TYPE.SESSION_SUMMARY)
  const series = [...of(DOCUMENT_TYPE.SERIES_SUMMARY), ...of(DOCUMENT_TYPE.CONTINUATION_REQUEST)]
  const approved = (arr) => arr.filter((d) => d.status === DOCUMENT_STATUS.APPROVED).length

  const big = 'flex w-full items-center gap-3 rounded-2xl px-5 text-right shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2'

  return (
    <div className="space-y-4">
      {back}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-lg font-extrabold text-brand-700">{patient.displayCode}</span>
        <span className="text-sm text-slate-600">{[patient.ageRange, patient.treatmentArea].filter(Boolean).join(' · ')}</span>
        {patient.isMinor && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">קטין/ה</span>}
      </div>

      <ConsentPanel patientId={patient.id} />

      {draft && (
        <div data-testid="resume-draft" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <span>יש טיוטה שלא אושרה ({DOCUMENT_TYPE_CONFIG[draft.documentType]?.label ?? 'מסמך'}, {formatDate(draft.updatedAt ?? draft.createdAt)}).</span>
          <button type="button" onClick={() => openDraft(patient.id, draft.id, draft.documentType)}
            className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
            <PenLine className="h-4 w-4" aria-hidden="true" /> המשך מאיפה שעצרת
          </button>
        </div>
      )}

      <button type="button" data-testid="btn-session" onClick={() => startFlow('session', patient.id)}
        className={`${big} min-h-20 bg-brand-600 py-4 text-white hover:bg-brand-700`}>
        <PlusCircle className="h-8 w-8 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          <span className="block text-xl font-bold">סיכום מפגש</span>
          <span className="block text-sm text-brand-100">{sessions.length ? `${sessions.length} סיכומים, ${approved(sessions)} מאושרים` : 'עוד אין סיכומי מפגש'}</span>
        </span>
      </button>

      <button type="button" data-testid="btn-assessment" onClick={() => startFlow('assessment', patient.id)}
        className={`${big} min-h-16 border border-brand-300 bg-white py-3 text-brand-800 hover:bg-brand-50`}>
        <FileSearch className="h-6 w-6 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          <span className="block text-lg font-bold">אבחון ראשוני</span>
          <span className="block text-sm text-slate-500">{assessments.length ? (approved(assessments) ? 'נעשה ואושר' : 'יש טיוטה שלא אושרה') : 'עוד לא נעשה'}</span>
        </span>
      </button>

      <button type="button" data-testid="btn-series" onClick={() => startFlow('series', patient.id)}
        className={`${big} min-h-16 border border-brand-300 bg-white py-3 text-brand-800 hover:bg-brand-50`}>
        <TrendingUp className="h-6 w-6 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          <span className="block text-lg font-bold">סיכום מפגשים / בקשת דוח</span>
          <span className="block text-sm text-slate-500">{series.length ? `${series.length} דוחות קיימים` : 'עוד לא נוצר'}</span>
        </span>
      </button>

      <div className="pt-2 text-center">
        <button type="button" data-testid="open-patient-file" onClick={() => openPatientWorkspace(patient.id)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 underline-offset-2 hover:bg-slate-100 hover:underline">
          <FolderOpen className="h-4 w-4" aria-hidden="true" /> תיק המטופל (כל המסמכים והפרטים)
        </button>
      </div>
    </div>
  )
}
