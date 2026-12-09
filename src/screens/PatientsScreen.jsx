import { useEffect, useMemo, useRef, useState } from 'react'
import { UserRoundPlus, SearchX, TriangleAlert, Clock, PenLine, CheckCircle2, ChevronDown, ChevronUp, ListChecks, X, Sparkles, HelpCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useAppView } from '../context/AppViewContext'
import { listPatients, createPatient, deletePatient } from '../api/patients'
import { listSessionsByPatient } from '../api/sessions'
import { listDocumentsByPatient } from '../api/documents'
import { DOCUMENT_STATUS } from '../constants/documentStatus'
import { DOCUMENT_TYPE } from '../constants/documentType'
import PatientCard from '../components/patients/PatientCard'
import PatientsFilterBar from '../components/patients/PatientsFilterBar'
import PatientsEmptyState from '../components/patients/PatientsEmptyState'
import PatientFormModal from '../components/patients/PatientFormModal'
import OnboardingTour, { shouldShowOnboarding } from '../components/onboarding/OnboardingTour'

async function enrichPatient(patient) {
  const [sessions, documents] = await Promise.all([
    listSessionsByPatient(patient.id),
    listDocumentsByPatient(patient.id),
  ])

  const lastSessionDate =
    sessions.length > 0
      ? sessions.reduce((latest, s) => (s.sessionDate > latest ? s.sessionDate : latest), sessions[0].sessionDate)
      : null

  const representativeStatus =
    documents.length === 0
      ? null
      : documents.some((d) => d.status !== DOCUMENT_STATUS.APPROVED)
        ? DOCUMENT_STATUS.GENERATED
        : DOCUMENT_STATUS.APPROVED

  const hasReviewedDoc = documents.some((d) => d.status === DOCUMENT_STATUS.REVIEWED)
  const workflowBucket =
    documents.length === 0
      ? 'none'
      : representativeStatus === DOCUMENT_STATUS.APPROVED
        ? 'done'
        : hasReviewedDoc
          ? 'review'
          : 'draft'

  // Most recent non-approved document — for direct navigation from action baskets
  const pendingDoc = documents
    .filter((d) => d.status !== DOCUMENT_STATUS.APPROVED)
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0] ?? null

  // סוגי מסמכים שקיימים למטופל — לחישוב שורת הסטטוס בכרטיס
  const docTypes = new Set(documents.map((d) => d.documentType))
  const hasInitialAssessment = docTypes.has(DOCUMENT_TYPE.INITIAL_ASSESSMENT)
  const hasSessionSummary = docTypes.has(DOCUMENT_TYPE.SESSION_SUMMARY)
  const hasSeriesSummary = docTypes.has(DOCUMENT_TYPE.SERIES_SUMMARY)
  const hasContinuationRequest = docTypes.has(DOCUMENT_TYPE.CONTINUATION_REQUEST)

  let statusLine
  if (workflowBucket === 'done') {
    statusLine = 'הושלם'
  } else {
    const missing = []
    if (!hasInitialAssessment) missing.push('אבחון')
    if (!hasSessionSummary) missing.push('סיכום מפגש')
    const hasUnapproved = documents.some((d) => d.status !== DOCUMENT_STATUS.APPROVED)
    if (hasUnapproved && documents.length > 0) missing.push('אישור')
    statusLine = missing.length > 0 ? `חסר: ${missing.join(', ')}` : null
  }

  return {
    ...patient,
    lastSessionDate,
    documentsCount: documents.length,
    representativeStatus,
    workflowBucket,
    pendingDocId: pendingDoc?.id ?? null,
    pendingDocCreatedAt: pendingDoc?.createdAt ?? null,
    statusLine,
    hasInitialAssessment,
    hasSessionSummary,
    hasSeriesSummary,
    hasContinuationRequest,
  }
}

const BASKETS = [
  {
    key: 'none',
    Icon: Clock,
    title: 'ממתין לי',
    subtitle: 'דוח בהכנה, אין צורך בפעולה',
    buttonLabel: 'הצג',
  },
  {
    key: 'draft',
    Icon: PenLine,
    title: 'צריך 2 דקות ממך',
    subtitle: 'חסרה משפט אחד — מה התקדם?',
    buttonLabel: 'השלם משפט אחד',
  },
  {
    key: 'review',
    Icon: CheckCircle2,
    title: 'רק לאישור',
    subtitle: 'דוחות מוכנים לבדיקה',
    buttonLabel: 'אשר ושלח',
  },
]

export default function PatientsScreen() {
  const { clinician } = useAuth()
  const { openPatientWorkspace, openDocumentByPatient, openCreateDocumentForPatient } = useAppView()
  const listRef = useRef(null)

  const [patients, setPatients] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [searchValue, setSearchValue] = useState('')
  const [treatmentAreaFilter, setTreatmentAreaFilter] = useState('')
  const [basketFilter, setBasketFilter] = useState(null)

  const [showDone, setShowDone] = useState(false)
  const [statusTab, setStatusTab] = useState('active') // 'active' | 'archive'

  const [showTaskDrawer, setShowTaskDrawer] = useState(false)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [deleteCandidate, setDeleteCandidate] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)

  const [showOnboarding, setShowOnboarding] = useState(shouldShowOnboarding)

  async function loadPatients() {
    setIsLoading(true)
    setLoadError(null)
    try {
      const rawPatients = await listPatients()
      const enriched = await Promise.all(rawPatients.map(enrichPatient))
      enriched.sort((a, b) => (b.lastSessionDate ?? '').localeCompare(a.lastSessionDate ?? ''))
      setPatients(enriched)
    } catch (err) {
      console.error('kai: failed to load patients', err)
      setLoadError('אירעה שגיאה בטעינת רשימת המטופלים. נסי לרענן את הדף.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadPatients()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const basketGroups = useMemo(
    () => ({
      none: patients.filter((p) => p.workflowBucket === 'none'),
      draft: patients.filter((p) => p.workflowBucket === 'draft'),
      review: patients.filter((p) => p.workflowBucket === 'review'),
    }),
    [patients],
  )

  // Patient list in grid: filtered by statusTab, then by basket/search/area
  const filteredPatients = useMemo(() => {
    let result
    if (basketFilter) {
      result = patients.filter((p) => p.workflowBucket === basketFilter)
    } else if (statusTab === 'active') {
      result = patients.filter((p) => p.workflowBucket !== 'done')
    } else if (statusTab === 'archive') {
      result = patients.filter((p) => p.workflowBucket === 'done')
    } else {
      result = [...patients]
    }
    const q = searchValue.trim().toLowerCase()
    return result.filter((p) => {
      const matchSearch = !q || p.displayCode.toLowerCase().includes(q)
      const matchArea = !treatmentAreaFilter || p.treatmentArea === treatmentAreaFilter
      return matchSearch && matchArea
    })
  }, [patients, searchValue, treatmentAreaFilter, basketFilter, statusTab])

  // Completed patients — always the full list, not affected by search/area
  const donePatients = useMemo(() => patients.filter((p) => p.workflowBucket === 'done'), [patients])

  // Retention: patients with no activity for ≥ 5 months (warning) or ≥ 6 months (critical)
  const retentionWarnings = useMemo(() => {
    if (!patients.length) return []
    const now = Date.now()
    const MS_5M = 150 * 24 * 60 * 60 * 1000
    const MS_6M = 180 * 24 * 60 * 60 * 1000
    return patients
      .map((p) => {
        const lastActivity = new Date(p.lastSessionDate ?? p.createdAt).getTime()
        const idleMs = now - lastActivity
        return idleMs >= MS_5M ? { ...p, isCritical: idleMs >= MS_6M, lastActivity: p.lastSessionDate ?? p.createdAt } : null
      })
      .filter(Boolean)
  }, [patients])

  const autoTasks = useMemo(() => {
    const MS_3D = 3 * 24 * 60 * 60 * 1000
    const now = Date.now()
    const tasks = []
    for (const p of patients) {
      if (p.workflowBucket === 'review') {
        const waitMs = p.pendingDocCreatedAt ? now - new Date(p.pendingDocCreatedAt).getTime() : 0
        const isStale = waitMs >= MS_3D
        if (isStale) {
          tasks.push({ id: `review-${p.id}`, priority: 'urgent', label: 'דחוף', patient: p, bucket: 'review',
            text: `${p.displayCode} — מסמך ממתין לאישורך כבר 3+ ימים` })
        } else {
          tasks.push({ id: `review-${p.id}`, priority: 'important', label: 'חשוב', patient: p, bucket: 'review',
            text: `${p.displayCode} — יש מסמך ממתין לאישורך` })
        }
      } else if (p.workflowBucket === 'draft') {
        tasks.push({ id: `draft-${p.id}`, priority: 'important', label: 'חשוב', patient: p, bucket: 'draft',
          text: `${p.displayCode} — ${p.statusLine ?? 'חסר מידע במסמך'}` })
      } else if (p.workflowBucket === 'none') {
        tasks.push({ id: `none-${p.id}`, priority: 'routine', label: 'שגרתי', patient: p, bucket: 'none',
          text: `${p.displayCode} — טרם נוצר אבחון ראשוני` })
      }
    }
    tasks.sort((a, b) => {
      const rank = { urgent: 0, important: 1, routine: 2 }
      return rank[a.priority] - rank[b.priority]
    })
    return tasks
  }, [patients])

  function navigateToPatient(patient, basketKey) {
    if ((basketKey === 'draft' || basketKey === 'review') && patient.pendingDocId) {
      openDocumentByPatient(patient.id, patient.pendingDocId)
    } else {
      openPatientWorkspace(patient.id)
    }
  }

  function handleBasketClick(key) {
    const group = basketGroups[key]
    if (group.length === 1) {
      navigateToPatient(group[0], key)
      setShowTaskDrawer(false)
      return
    }
    setBasketFilter((prev) => (prev === key ? null : key))
    setShowTaskDrawer(false)
    setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  async function handleCreatePatient(formData) {
    await createPatient(formData, clinician.id)
    await loadPatients()
  }

  async function handleConfirmDelete() {
    if (!deleteCandidate) return
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await deletePatient(deleteCandidate.id, clinician.id)
      setPatients((prev) => prev.filter((p) => p.id !== deleteCandidate.id))
      setDeleteCandidate(null)
    } catch (err) {
      console.error('kai: failed to delete patient', err)
      setDeleteError('המחיקה נכשלה. נסי שוב.')
    } finally {
      setIsDeleting(false)
    }
  }

  const hasNoPatientsAtAll = !isLoading && !loadError && patients.length === 0
  const allBasketsDone =
    !isLoading &&
    patients.length > 0 &&
    basketGroups.none.length === 0 &&
    basketGroups.draft.length === 0 &&
    basketGroups.review.length === 0
  const hasActiveFilters = Boolean(searchValue.trim() || treatmentAreaFilter)
  const hasNoFilterResults = !isLoading && !loadError && filteredPatients.length === 0

  return (
    <div className="space-y-5">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">מטופלים</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            title="הסבר מהיר על האפליקציה"
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-50"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            הסבר מהיר
          </button>
          {!isLoading && patients.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTaskDrawer(true)}
              title="משימות ממתינות — לפי עדיפות"
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                autoTasks.some((t) => t.priority === 'urgent')
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : autoTasks.length > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              <ListChecks className="h-4 w-4" aria-hidden="true" />
              משימות{autoTasks.length > 0 ? ` (${autoTasks.length})` : ''}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
            מטופל חדש
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {hasNoPatientsAtAll && <PatientsEmptyState onAddPatient={() => setIsModalOpen(true)} />}

      {/* ── Retention warnings ── */}
      {!isLoading && retentionWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm" dir="rtl">
          <div className="flex items-start gap-2.5">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold text-amber-800">
                {retentionWarnings.filter((p) => p.isCritical).length > 0
                  ? `${retentionWarnings.filter((p) => p.isCritical).length} מטופלים ללא פעילות מעל 6 חודשים — יימחקו בהתאם למדיניות השמירה`
                  : `${retentionWarnings.length} מטופלים ללא פעילות מעל 5 חודשים`}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {retentionWarnings.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openPatientWorkspace(p.id)}
                    className={`rounded-md px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                      p.isCritical
                        ? 'bg-red-100 text-red-700 hover:bg-red-200'
                        : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                    }`}
                  >
                    {p.displayCode}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-amber-700">
                לחצי על קוד המטופל לפתיחת התיק. לביטול מחיקה — פתחי מפגש חדש או מסמך.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Patient list ── */}
      {!isLoading && !loadError && patients.length > 0 && (
        <div ref={listRef} className="space-y-4 pt-1">
          <div className="flex items-center justify-between gap-4">
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
              {[
                { key: 'active',  label: 'פעילים',  count: patients.filter((p) => p.workflowBucket !== 'done').length },
                { key: 'archive', label: 'ארכיון',  count: donePatients.length },
              ].map(({ key, label, count }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setStatusTab(key); setBasketFilter(null) }}
                  className={`rounded-lg px-4 py-1.5 text-base font-semibold transition-colors ${
                    statusTab === key
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                  <span className={`mr-1.5 text-sm ${statusTab === key ? 'text-brand-500' : 'text-slate-400'}`}>
                    ({count})
                  </span>
                </button>
              ))}
            </div>
            {basketFilter && (
              <button
                type="button"
                onClick={() => setBasketFilter(null)}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                הצג הכל
              </button>
            )}
          </div>

          <PatientsFilterBar
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            treatmentAreaFilter={treatmentAreaFilter}
            onTreatmentAreaFilterChange={setTreatmentAreaFilter}
          />

          {hasNoFilterResults ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <SearchX className="h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="text-sm text-slate-500">לא נמצאו מטופלים התואמים לחיפוש/סינון.</p>
              <button
                type="button"
                onClick={() => { setSearchValue(''); setTreatmentAreaFilter(''); setBasketFilter(null) }}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                איפוס סינון
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredPatients.map((patient) => (
                <PatientCard
                  key={patient.id}
                  patient={patient}
                  onSelect={() => openPatientWorkspace(patient.id)}
                  onDelete={() => { setDeleteError(null); setDeleteCandidate(patient) }}
                  onOpenDocument={(docType) => openCreateDocumentForPatient(patient.id, docType)}
                />
              ))}
            </div>
          )}

          {/* ── Done patients (collapsible) — hidden when archive tab is active ── */}
          {!basketFilter && statusTab !== 'archive' && donePatients.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700"
              >
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success-600" aria-hidden="true" />
                  מאושרים ({donePatients.length})
                </span>
                {showDone
                  ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
              </button>
              {showDone && (
                <div className="mt-3 space-y-2">
                  {donePatients.map((patient) => (
                    <PatientCard
                      key={patient.id}
                      patient={patient}
                      onSelect={() => openPatientWorkspace(patient.id)}
                      onDelete={() => { setDeleteError(null); setDeleteCandidate(patient) }}
                      onOpenDocument={(docType) => openCreateDocumentForPatient(patient.id, docType)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {isModalOpen && (
        <PatientFormModal onClose={() => setIsModalOpen(false)} onSubmit={handleCreatePatient} />
      )}

      {showOnboarding && (
        <OnboardingTour onClose={() => setShowOnboarding(false)} />
      )}

      {/* ── Task drawer ── */}
      {showTaskDrawer && (
        <div className="fixed inset-0 z-50 flex justify-start" dir="rtl">
          {/* backdrop */}
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setShowTaskDrawer(false)}
          />
          {/* panel — slides in from right (RTL start) */}
          <div className="relative z-10 flex h-full w-full max-w-sm flex-col bg-white shadow-2xl">
            {/* drawer header */}
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">משימות</h2>
              <button
                type="button"
                onClick={() => setShowTaskDrawer(false)}
                aria-label="סגור"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* drawer body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {allBasketsDone && (
                <div className="rounded-xl border border-success-200 bg-success-50 px-5 py-6 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-success-600" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold text-success-700">כל הדוחות מאושרים</p>
                  <p className="mt-0.5 text-xs text-slate-500">אין פריטים ממתינים כרגע.</p>
                </div>
              )}

              {/* מלאכית מציעה — auto tasks */}
              {autoTasks.length > 0 && (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-slate-700">
                    <Sparkles className="h-4 w-4 text-brand-500" aria-hidden="true" />
                    מלאכית מציעה
                  </p>
                  {autoTasks.map((task) => {
                    const priorityStyle = {
                      urgent:    'bg-red-50 border-red-200 text-red-700',
                      important: 'bg-amber-50 border-amber-200 text-amber-700',
                      routine:   'bg-green-50 border-green-200 text-green-700',
                    }[task.priority]
                    return (
                      <div key={task.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityStyle}`}>
                            {task.label}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 leading-snug">{task.text}</p>
                        <button
                          type="button"
                          onClick={() => { navigateToPatient(task.patient, task.bucket); setShowTaskDrawer(false) }}
                          className="w-full rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                        >
                          לחצי לביצוע →
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              {!allBasketsDone && BASKETS.map(({ key, Icon, title, subtitle, buttonLabel }) => {
                const group = basketGroups[key]
                const count = group.length
                const CHIP_LIMIT = 8
                const visibleCodes = group.slice(0, CHIP_LIMIT)
                const overflow = count - CHIP_LIMIT
                return (
                  <div key={key} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                          <span className="text-sm font-bold text-slate-900">{title}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            count === 0 ? 'bg-slate-100 text-slate-400' : 'bg-slate-200 text-slate-700'
                          }`}>{count}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>

                        {count === 0 ? (
                          <div className="mt-2 flex items-center gap-1 text-xs text-success-700">
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            הכל מסודר
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {visibleCodes.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => { navigateToPatient(p, key); setShowTaskDrawer(false) }}
                                className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                              >
                                {p.displayCode}
                              </button>
                            ))}
                            {overflow > 0 && (
                              <span className="text-xs text-slate-400">+{overflow}</span>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBasketClick(key)}
                        disabled={count === 0}
                        className="shrink-0 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {count > 1 ? `${buttonLabel} (${count})` : buttonLabel}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {deleteCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => { if (e.target === e.currentTarget && !isDeleting) setDeleteCandidate(null) }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
                <TriangleAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
              </div>
              <h2 id="delete-dialog-title" className="text-base font-bold text-slate-900">
                מחיקת מטופל
              </h2>
            </div>

            <p className="mb-1 text-sm text-slate-700">
              למחוק את המטופל <span className="font-semibold">{deleteCandidate.displayCode}</span>?
            </p>
            <p className="mb-5 text-sm text-slate-500">
              כל המסמכים והמפגשים שלו יימחקו לצמיתות. לא ניתן לשחזר.
            </p>

            {deleteError && (
              <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{deleteError}</p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {isDeleting ? 'מוחק…' : 'מחיקה'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                disabled={isDeleting}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
