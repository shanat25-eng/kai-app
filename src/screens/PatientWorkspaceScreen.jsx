import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Mic,
  Trash2,
  TriangleAlert,
  PlusCircle,
  FileSearch,
  TrendingUp,
  FileClock,
  FileText,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react'
import { useAppView } from '../context/AppViewContext'
import { useAuth } from '../context/AuthContext'
import { getPatient, deletePatient } from '../api/patients'
import { listDocumentsByPatient } from '../api/documents'
import { hasConsentFile } from '../api/patientFiles'
import { getRecordingConsent } from '../api/consent'
import { formatDate } from '../utils/formatDate'
import { DOCUMENT_TYPE, DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import { DOCUMENT_STATUS } from '../constants/documentStatus'
import PatientWorkspaceHeader from '../components/patients/PatientWorkspaceHeader'
import PatientFilesSection from '../components/patients/PatientFilesSection'
import ConsentBanner from '../components/patients/ConsentGate'
import RecordingConsentModal from '../components/patients/RecordingConsentModal'
import StatusBadge from '../components/common/StatusBadge'

export default function PatientWorkspaceScreen() {
  const { selectedPatientId, closePatientWorkspace, openCreateSessionSummary, openCreateClinicalDocument, openAutoGenerateContinuationRequest, openDocumentEdit } = useAppView()
  const { clinician } = useAuth()

  const [patient, setPatient] = useState(null)
  const [documents, setDocuments] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [needsConsent, setNeedsConsent] = useState(false)
  const [recordingConsent, setRecordingConsent] = useState(null)
  const [showConsentModal, setShowConsentModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const filesSectionRef = useRef(null)

  useEffect(() => {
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
        const [result, docs] = await Promise.all([
          getPatient(selectedPatientId),
          listDocumentsByPatient(selectedPatientId),
        ])
        if (cancelled) return
        setPatient(result)
        setDocuments(docs)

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
    return () => { cancelled = true }
  }, [selectedPatientId])

  if (!selectedPatientId) {
    return (
      <NotFoundState
        title="לא נבחר מטופל"
        description="חזרי למסך המטופלים ובחרי מטופל כדי לפתוח את מסך העבודה שלו."
        onBack={closePatientWorkspace}
      />
    )
  }

  // מיון מסמכים לפי סוג
  const assessmentDocs = documents.filter((d) => d.documentType === DOCUMENT_TYPE.INITIAL_ASSESSMENT)
  const sessionDocs = documents.filter((d) => d.documentType === DOCUMENT_TYPE.SESSION_SUMMARY)
  const seriesDocs = documents.filter((d) =>
    d.documentType === DOCUMENT_TYPE.SERIES_SUMMARY ||
    d.documentType === DOCUMENT_TYPE.CONTINUATION_REQUEST ||
    d.documentType === DOCUMENT_TYPE.PLACEMENT_COMMITTEE,
  )

  // סטטוס לכל שלב
  const consentDone = !needsConsent && recordingConsent !== false && recordingConsent !== null
  const consentStatus = isLoading ? 'loading' : consentDone ? 'done' : 'missing'

  const assessmentStatus = assessmentDocs.some((d) => d.status === DOCUMENT_STATUS.APPROVED)
    ? 'done'
    : assessmentDocs.length > 0
      ? 'partial'
      : 'missing'

  const sessionStatus = sessionDocs.some((d) => d.status === DOCUMENT_STATUS.APPROVED)
    ? sessionDocs.every((d) => d.status === DOCUMENT_STATUS.APPROVED)
      ? 'done'
      : 'partial'
    : sessionDocs.length > 0
      ? 'partial'
      : 'missing'

  const seriesStatus = seriesDocs.some((d) => d.status === DOCUMENT_STATUS.APPROVED)
    ? 'done'
    : seriesDocs.length > 0
      ? 'partial'
      : 'missing'

  return (
    <div className="space-y-4">
      {/* כפתור חזרה sticky */}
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

      {isLoading && <LoadingSkeleton />}

      {!isLoading && loadError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{loadError}</p>
        </div>
      )}

      {!isLoading && !loadError && !patient && (
        <NotFoundState
          title="מטופל לא נמצא"
          description="ייתכן שהמטופל נמחק. חזרי למסך המטופלים."
          onBack={closePatientWorkspace}
        />
      )}

      {!isLoading && !loadError && patient && (
        <>
          {/* ── שלב א: אישורים ── */}
          <StepSection label="א" title="אישורים" status={consentStatus}>
            {needsConsent && (
              <ConsentBanner
                onScrollToFiles={() =>
                  filesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              />
            )}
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
            {consentDone && (
              <p className="text-sm text-success-700">כל האישורים הושלמו.</p>
            )}
          </StepSection>

          {/* ── שלב ב: פרטי מטופל ── */}
          <StepSection label="ב" title="פרטי מטופל" status="done">
            <PatientWorkspaceHeader patient={patient} onPatientUpdate={setPatient} />
          </StepSection>

          {/* ── שלב ג: אבחון ── */}
          <StepSection label="ג" title="אבחון ראשוני" status={assessmentStatus}>
            <DocList
              docs={assessmentDocs}
              onOpenDoc={openDocumentEdit}
              emptyMessage="לא בוצע אבחון ראשוני עדיין."
            />
            <button
              type="button"
              onClick={() => openCreateClinicalDocument(DOCUMENT_TYPE.INITIAL_ASSESSMENT)}
              className="flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100"
            >
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              {assessmentDocs.length > 0 ? 'אבחון חדש' : 'צור אבחון ראשוני'}
            </button>
          </StepSection>

          {/* ── שלב ד: מסמכים שונים (קבצים) ── */}
          <StepSection label="ד" title="מסמכים שונים" status="done">
            <div ref={filesSectionRef}>
              <PatientFilesSection
                patient={patient}
                clinicianId={clinician?.id}
                onConsentFileAdded={() => setNeedsConsent(false)}
              />
            </div>
          </StepSection>

          {/* ── שלב ה: סיכומי מפגשים ── */}
          <StepSection label="ה" title="סיכום מפגשים" status={sessionStatus}>
            <DocList
              docs={sessionDocs}
              onOpenDoc={openDocumentEdit}
              emptyMessage="לא נוצרו סיכומי מפגשים עדיין."
            />
            <button
              type="button"
              onClick={openCreateSessionSummary}
              className="flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              סיכום מפגש חדש
            </button>
          </StepSection>

          {/* ── שלב ו: סיכום כל המפגשים ── */}
          <StepSection label="ו" title="סיכום כל המפגשים ובקשה להמשך" status={seriesStatus}>
            <DocList
              docs={seriesDocs}
              onOpenDoc={openDocumentEdit}
              emptyMessage="לא נוצרו מסמכי סיכום סדרה או בקשת המשך."
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openCreateClinicalDocument(DOCUMENT_TYPE.SERIES_SUMMARY)}
                className="flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100"
              >
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                סיכום סדרת טיפולים
              </button>
              {/* Angel: reads existing docs and generates draft automatically */}
              <button
                type="button"
                onClick={() => openAutoGenerateContinuationRequest(selectedPatientId)}
                className="flex items-center gap-1.5 rounded-lg border border-brand-500 bg-brand-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                מלאכית — בקשה להמשך (12 מפגשים)
              </button>
              <button
                type="button"
                onClick={() => openCreateClinicalDocument(DOCUMENT_TYPE.CONTINUATION_REQUEST)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
              >
                <FileClock className="h-4 w-4" aria-hidden="true" />
                בקשה ידנית
              </button>
              <button
                type="button"
                onClick={() => openCreateClinicalDocument(DOCUMENT_TYPE.PLACEMENT_COMMITTEE)}
                className="flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                ועדת פילוח / זכאות ואפיון
              </button>
            </div>
          </StepSection>

          {/* ── מחיקת מטופל ── */}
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

          {/* ── מודלים ── */}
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
                      } catch {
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

// ============================================================================
// רכיבי עזר
// ============================================================================

function StepSection({ label, title, status, children }) {
  const [open, setOpen] = useState(true)

  const statusConfig = {
    done:    { icon: '✅', cls: 'text-success-700 bg-success-50 border-success-200' },
    missing: { icon: '❌', cls: 'text-red-700 bg-red-50 border-red-200' },
    partial: { icon: '⚠', cls: 'text-caution-700 bg-caution-50 border-caution-200' },
    loading: { icon: '…', cls: 'text-slate-500 bg-slate-50 border-slate-200' },
    done_files: { icon: '✅', cls: 'text-success-700 bg-success-50 border-success-200' },
  }
  const { icon, cls } = statusConfig[status] ?? statusConfig.partial

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-5 py-4 text-right"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
          {label}
        </span>
        <span className="flex-1 text-base font-bold text-slate-900">{title}</span>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
          {icon}
        </span>
        {open
          ? <ChevronUp className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
          : <ChevronDown className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />}
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-5 py-4">
          {children}
        </div>
      )}
    </div>
  )
}

function DocList({ docs, onOpenDoc, emptyMessage }) {
  if (docs.length === 0) {
    return <p className="text-sm text-slate-400">{emptyMessage}</p>
  }
  const sorted = [...docs].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
  return (
    <div className="space-y-2">
      {sorted.map((doc) => (
        <button
          key={doc.id}
          type="button"
          onClick={() => onOpenDoc(doc.id)}
          className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-right transition-colors hover:border-brand-200 hover:bg-brand-50"
        >
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="text-sm text-slate-700">
              {DOCUMENT_TYPE_CONFIG[doc.documentType]?.label ?? doc.documentType}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{formatDate(doc.updatedAt)}</span>
            <StatusBadge status={doc.status} />
          </div>
        </button>
      ))}
    </div>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
      ))}
    </div>
  )
}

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
