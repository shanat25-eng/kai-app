import { createContext, useContext, useState } from 'react'
import { flowForDocumentType } from '../utils/wizardState'

// שמות הטאבים/מסכים הראשיים באפליקציה.
// בעתיד ניתן להחליף את המימוש הפנימי (useState) בראוטר אמיתי
// (למשל react-router-dom) בלי לגעת ברכיבי המסך עצמם —
// כל מי שצורך VIEWS / useAppView ימשיך לעבוד באותה צורה.
//
// PATIENT_WORKSPACE ו-CREATE_SESSION_SUMMARY הם sub-views (לא טאבים עליונים):
// נכנסים אליהם דרך פונקציות ניווט ייעודיות (openPatientWorkspace / openCreateSessionSummary),
// ויוצאים דרך close*() או לחיצה על אחד מהטאבים העליונים.
// שניהם דורשים selectedPatientId (יופיע להם fallback ידידותי אם אין) — לכן
// setActiveView לא מאפס את selectedPatientId כשעוברים ביניהם.
export const VIEWS = {
  HOME: 'home',
  PATIENTS: 'patients',
  PATIENT_WORKSPACE: 'patient_workspace',
  CREATE_SESSION_SUMMARY: 'create_session_summary',
  CREATE_CLINICAL_DOCUMENT: 'create_clinical_document',
  DOCUMENT_EDIT: 'document_edit',
  DOCUMENTS: 'documents',
  SETTINGS: 'settings',
  PATIENT_HOME: 'patient_home', // short patient screen: three buttons (assessment / session summary / sessions summary)
  WIZARD: 'wizard', // step-flow pages "document" and "patient details"; the other steps reuse the create + edit screens
}

// מסכי משנה ששייכים ל"עולם" של מטופל בודד. כשעוברים ביניהם — selectedPatientId
// נשמר. כשעוברים לטאב עליון (מטופלים/מסמכים/הגדרות) — הוא מתאפס.
// לתחזוקה: הוספת מסך משנה חדש בעתיד = שורה אחת כאן.
const PATIENT_SCOPED_VIEWS = new Set([
  VIEWS.WIZARD,
  VIEWS.PATIENT_HOME,
  VIEWS.PATIENT_WORKSPACE,
  VIEWS.CREATE_SESSION_SUMMARY,
  VIEWS.CREATE_CLINICAL_DOCUMENT,
  VIEWS.DOCUMENT_EDIT,
])

const AppViewContext = createContext(null)

export function AppViewProvider({ children }) {
  const [activeView, setActiveViewInternal] = useState(VIEWS.PATIENTS)
  const [selectedPatientId, setSelectedPatientId] = useState(null)
  const [selectedDocumentId, setSelectedDocumentId] = useState(null)
  // wizard = the step-by-step report flow is active (progress bar on top, old per-screen back links hidden)
  const [wizard, setWizard] = useState(false)
  const [flow, setFlow] = useState('session') // which short flow: new_patient | session | assessment | series
  const [wizardPage, setWizardPage] = useState('doc') // for VIEWS.WIZARD: 'doc' | 'details'
  const [resumed, setResumed] = useState(false) // opened straight into an unfinished draft
  const [justSaved, setJustSaved] = useState(false) // draft was just saved: edit screen shows a small confirmation
  const [selectedDocumentType, setSelectedDocumentType] = useState(null)
  // כשאמת — CreateClinicalDocumentScreen מריץ auto-generate ללא שלב קלט ידני
  const [continuationAutoGenerate, setContinuationAutoGenerate] = useState(false)

  // עוטף את setActiveView הפנימי כדי לוודא ש-selectedPatientId מתאפס
  // כשמנווטים למסך עליון (מטופלים/מסמכים/הגדרות) — כדי לא להשאיר state
  // תלוי אחרי שיצאנו מ"עולם המטופל". מסכי משנה של אותו מטופל (workspace,
  // create-session-summary) שומרים את ה-ID כדי לא לאבד הקשר במעבר ביניהם.
  // ה-API הציבורי (setActiveView) זהה לקודם — קומפוננטות שקוראות
  // setActiveView(VIEWS.PATIENTS) לא צריכות להשתנות.
  function setActiveView(view) {
    setActiveViewInternal(view)
    if (view !== VIEWS.WIZARD && view !== VIEWS.CREATE_SESSION_SUMMARY && view !== VIEWS.DOCUMENT_EDIT && view !== VIEWS.CREATE_CLINICAL_DOCUMENT) setWizard(false)
    if (!PATIENT_SCOPED_VIEWS.has(view)) {
      setSelectedPatientId(null)
      setSelectedDocumentId(null)
    }
  }

  // ---- short step flows ----
  function startNewPatientWizard() {
    setSelectedPatientId(null)
    setSelectedDocumentId(null)
    setResumed(false)
    setWizard(true)
    setFlow('new_patient')
    setWizardPage('doc')
    setActiveViewInternal(VIEWS.WIZARD)
  }

  // Clicking a patient opens the short patient screen (three buttons). The long page is behind "patient file".
  function openPatientHome(patientId) {
    setSelectedPatientId(patientId)
    setSelectedDocumentId(null)
    setWizard(false)
    setResumed(false)
    setActiveViewInternal(VIEWS.PATIENT_HOME)
  }

  function goFlowStep(key, flowName) {
    const f = flowName ?? flow
    setResumed(false)
    if (flowName) setFlow(flowName)
    if (key === 'doc' || key === 'details') {
      setWizard(true)
      setWizardPage(key)
      setActiveViewInternal(VIEWS.WIZARD)
    } else if (key === 'create') {
      if (!selectedPatientId && !flowName) return
      setWizard(true)
      if (f === 'session') {
        setActiveViewInternal(VIEWS.CREATE_SESSION_SUMMARY)
      } else {
        setContinuationAutoGenerate(false)
        setSelectedDocumentType(f === 'assessment' ? 'initial_assessment' : 'series_summary')
        setActiveViewInternal(VIEWS.CREATE_CLINICAL_DOCUMENT)
      }
    } else if (key === 'approve') {
      if (selectedPatientId && selectedDocumentId) { setWizard(true); setActiveViewInternal(VIEWS.DOCUMENT_EDIT) }
    }
  }

  // The three buttons of the patient screen. Assessment / series start with the optional "document" step.
  function startFlow(flowName, patientId) {
    if (patientId) setSelectedPatientId(patientId)
    setSelectedDocumentId(null)
    setFlow(flowName)
    setWizard(true)
    setResumed(false)
    if (flowName === 'session') {
      setActiveViewInternal(VIEWS.CREATE_SESSION_SUMMARY)
    } else {
      setWizardPage('doc')
      setActiveViewInternal(VIEWS.WIZARD)
    }
  }

  // Resume an unfinished draft (opens at the "approve" step).
  function openDraft(patientId, documentId, documentType) {
    setSelectedPatientId(patientId)
    setSelectedDocumentId(documentId)
    setFlow(flowForDocumentType(documentType))
    setWizard(true)
    setResumed(true)
    setActiveViewInternal(VIEWS.DOCUMENT_EDIT)
  }

  // The edit screen knows the real document type: keep the progress bar in step with it.
  function syncFlowWithDocument(documentType) {
    setFlow(flowForDocumentType(documentType))
  }

  // After the patient was created inside the wizard (step 2): from now on the patient exists.
  function wizardPatientCreated(patientId) {
    setSelectedPatientId(patientId)
  }

  function openPatientWorkspace(patientId) {
    setWizard(false)
    setSelectedPatientId(patientId)
    setActiveViewInternal(VIEWS.PATIENT_WORKSPACE)
  }

  function closePatientWorkspace() {
    setWizard(false)
    setSelectedPatientId(null)
    setSelectedDocumentId(null)
    setActiveViewInternal(VIEWS.PATIENTS)
  }

  // פותח את מסך יצירת סיכום המפגש. דורש שיהיה כבר selectedPatientId
  // (המשתמשת חייבת להיות בתוך workspace של מטופל כדי להגיע לכפתור).
  // אם משום מה אין — נופל בחזרה למסך המטופלים במקום להראות מסך שבור.
  function openCreateClinicalDocument(documentType) {
    setWizard(false) // opened from the patient file (the long page); the step flows use goFlowStep/startFlow
    if (!selectedPatientId) {
      setActiveViewInternal(VIEWS.PATIENTS)
      return
    }
    setContinuationAutoGenerate(false)
    setSelectedDocumentType(documentType)
    setActiveViewInternal(VIEWS.CREATE_CLINICAL_DOCUMENT)
  }

  // ניווט לבקשת המשך עם Auto-generate (Angel תקרא מסמכים ותיצור טיוטה אוטומטית)
  function openAutoGenerateContinuationRequest(patientId) {
    setSelectedPatientId(patientId ?? selectedPatientId)
    setSelectedDocumentType('continuation_request')
    setContinuationAutoGenerate(true)
    setActiveViewInternal(VIEWS.CREATE_CLINICAL_DOCUMENT)
  }

  function openCreateSessionSummary() {
    if (!selectedPatientId) {
      setActiveViewInternal(VIEWS.PATIENTS)
      return
    }
    setActiveViewInternal(VIEWS.CREATE_SESSION_SUMMARY)
  }

  // ניווט ישיר ליצירת מסמך עם patient ID — לשימוש מכרטיסי המטופלים ברשימה
  function openCreateDocumentForPatient(patientId, documentType) {
    setSelectedPatientId(patientId)
    setWizard(documentType === 'session_summary')
    if (documentType === 'session_summary') {
      startFlow('session', patientId)
    } else if (documentType === 'initial_assessment') {
      startFlow('assessment', patientId)
    } else if (documentType === 'series_summary') {
      startFlow('series', patientId)
    } else {
      setSelectedDocumentType(documentType)
      setActiveViewInternal(VIEWS.CREATE_CLINICAL_DOCUMENT)
    }
  }

  function backToPatientWorkspace() {
    setSelectedDocumentId(null)
    setContinuationAutoGenerate(false)
    if (!selectedPatientId) {
      setActiveViewInternal(VIEWS.PATIENTS)
      return
    }
    setActiveViewInternal(VIEWS.PATIENT_WORKSPACE)
  }

  // פותח את מסך עריכת/אישור המסמך (שלב 6). דורש selectedPatientId קיים,
  // בדיוק כמו openCreateSessionSummary — אם משום מה אין, נופל בחזרה
  // למסך המטופלים במקום להראות מסך שבור בלי הקשר מטופל.
  function openDocumentEdit(documentId, opts) {
    setJustSaved(Boolean(opts?.justSaved))
    if (!selectedPatientId) {
      setActiveViewInternal(VIEWS.PATIENTS)
      return
    }
    setSelectedDocumentId(documentId)
    setActiveViewInternal(VIEWS.DOCUMENT_EDIT)
  }

  function openDocumentByPatient(patientId, documentId) {
    if (!patientId || !documentId) return
    setSelectedPatientId(patientId)
    setSelectedDocumentId(documentId)
    setWizard(true)
    setResumed(true)
    setActiveViewInternal(VIEWS.DOCUMENT_EDIT)
  }

  return (
    <AppViewContext.Provider
      value={{
        activeView,
        setActiveView,
        selectedPatientId,
        openPatientWorkspace,
        closePatientWorkspace,
        openCreateSessionSummary,
        selectedDocumentType,
        openCreateClinicalDocument,
        openCreateDocumentForPatient,
        openAutoGenerateContinuationRequest,
        backToPatientWorkspace,
        selectedDocumentId,
        openDocumentEdit,
        justSaved,
        clearJustSaved: () => setJustSaved(false),
        openDocumentByPatient,
        continuationAutoGenerate,
        wizard,
        flow,
        wizardPage,
        resumed,
        startNewPatientWizard,
        openPatientHome,
        goFlowStep,
        startFlow,
        openDraft,
        syncFlowWithDocument,
        wizardPatientCreated,
      }}
    >
      {children}
    </AppViewContext.Provider>
  )
}

export function useAppView() {
  const ctx = useContext(AppViewContext)
  if (!ctx) {
    throw new Error('useAppView must be used within an AppViewProvider')
  }
  return ctx
}
