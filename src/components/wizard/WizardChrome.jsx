import { ArrowRight, FolderOpen, Check } from 'lucide-react'
import { VIEWS, useAppView } from '../../context/AppViewContext'
import { FLOWS } from '../../utils/wizardState'
import ConsentPanel from './ConsentPanel'

// Which step of the flow the current screen is.
export function stepKeyOf(activeView, wizardPage) {
  if (activeView === VIEWS.WIZARD) return wizardPage
  if (activeView === VIEWS.CREATE_SESSION_SUMMARY || activeView === VIEWS.CREATE_CLINICAL_DOCUMENT) return 'create'
  if (activeView === VIEWS.DOCUMENT_EDIT) return 'approve'
  return null
}

// Progress bar with the step names + back + a link to the full patient file. Wraps every screen of a step flow.
export default function WizardChrome({ children }) {
  const { activeView, flow, wizardPage, goFlowStep, selectedPatientId, selectedDocumentId, openPatientWorkspace, openPatientHome, setActiveView, resumed } = useAppView()
  const def = FLOWS[flow] ?? FLOWS.session
  const steps = def.steps
  const currentKey = stepKeyOf(activeView, wizardPage)
  const current = Math.max(0, steps.findIndex((s) => s.key === currentKey))

  function reachable(i) {
    const k = steps[i].key
    if (k === 'doc' || k === 'details') return true
    if (k === 'approve') return Boolean(selectedPatientId && selectedDocumentId)
    return Boolean(selectedPatientId)
  }

  function goBack() {
    if (current > 0) return goFlowStep(steps[current - 1].key)
    if (selectedPatientId) return openPatientHome(selectedPatientId)
    setActiveView(VIEWS.PATIENTS)
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-sm" data-testid="wizard-progress">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={goBack} data-testid="wizard-back"
            className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            {current > 0 ? 'חזרה' : selectedPatientId ? 'לדף המטופל' : 'לרשימת המטופלים'}
          </button>
          <span className="text-center text-xs font-medium text-slate-500">{def.title} · שלב {current + 1} מתוך {steps.length}</span>
          {selectedPatientId ? (
            <button type="button" onClick={() => openPatientWorkspace(selectedPatientId)}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100">
              <FolderOpen className="h-4 w-4" aria-hidden="true" /> תיק המטופל
            </button>
          ) : <span className="w-16" />}
        </div>

        <ol className="flex items-start" aria-label="שלבי העבודה">
          {steps.map((s, i) => {
            const done = i < current
            const active = i === current
            const ok = reachable(i)
            return (
              <li key={s.key} className="relative flex flex-1 flex-col items-center">
                {i > 0 && (
                  <span aria-hidden="true" className={`absolute left-1/2 top-4 h-0.5 w-full ${i <= current ? 'bg-brand-500' : 'bg-slate-200'}`} />
                )}
                <button
                  type="button"
                  disabled={!ok || active}
                  onClick={() => goFlowStep(s.key)}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`שלב ${i + 1}: ${s.label}`}
                  className={`relative z-[1] flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold transition-colors ${
                    active ? 'bg-brand-600 text-white ring-4 ring-brand-100'
                      : done ? 'bg-brand-500 text-white hover:bg-brand-600'
                      : ok ? 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      : 'border border-slate-200 bg-slate-50 text-slate-300'
                  }`}
                >
                  {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
                </button>
                <span className={`mt-1 px-0.5 text-center text-[11px] leading-tight ${active ? 'font-bold text-brand-700' : 'text-slate-500'}`}>{s.label}</span>
              </li>
            )
          })}
        </ol>
      </div>

      {resumed && currentKey === 'approve' && flow === 'session' && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
          <span>ממשיכות מאיפה שעצרת: טיוטה שלא אושרה.</span>
          <button type="button" onClick={() => goFlowStep('create')} className="min-h-11 rounded-lg border border-blue-300 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-100">
            סיכום מפגש חדש במקום
          </button>
        </p>
      )}
      {resumed && currentKey === 'approve' && flow !== 'session' && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">ממשיכות מאיפה שעצרת: טיוטה שלא אושרה.</p>
      )}

      {selectedPatientId && currentKey === 'create' && <ConsentPanel key={selectedPatientId} patientId={selectedPatientId} compact />}

      {children}

      {currentKey === 'approve' && (
        <button type="button" onClick={() => (selectedPatientId ? openPatientHome(selectedPatientId) : setActiveView(VIEWS.PATIENTS))} data-testid="wizard-finish"
          className="flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-700 hover:bg-slate-50">
          סיום וחזרה לדף המטופל
        </button>
      )}
    </div>
  )
}
