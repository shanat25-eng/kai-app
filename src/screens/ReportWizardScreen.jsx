import { useEffect, useRef, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useAppView } from '../context/AppViewContext'
import { useAuth } from '../context/AuthContext'
import { createPatient, getPatient } from '../api/patients'
import { listLocalDocuments, moveLocalDocuments } from '../api/localDocuments'
import { extractDetailsLocally } from '../utils/localDetails'
import { setLocalPatientDetails } from '../utils/localPatientName'
import { checkForIdentifyingInfo } from '../utils/privacyGuard'
import { OTHER_TREATMENT_AREA, formatTreatmentAreas } from '../constants/patientOptions'
import { INITIAL_FORM, EMPTY_LOCAL } from '../utils/patientForm'
import { saveNewPatientDraft, loadNewPatientDraft, clearNewPatientDraft } from '../utils/wizardState'
import LocalDocsPicker from '../components/wizard/LocalDocsPicker'
import NewPatientForm from '../components/wizard/NewPatientForm'
import ConsentPanel from '../components/wizard/ConsentPanel'
import WizardNav from '../components/wizard/WizardNav'
import PatientWorkspaceHeader from '../components/patients/PatientWorkspaceHeader'

const NEW_DOC_KEY = 'new-patient-draft' // temporary key for documents picked before the patient exists

// Wizard steps 1-3: (1) document, (2) patient details, (3) initial assessment. Steps 4-5 are the summary / edit screens.
export default function ReportWizardScreen() {
  const { flow, wizardPage, goFlowStep, selectedPatientId, openPatientHome } = useAppView()
  const { clinician } = useAuth()
  const isNew = !selectedPatientId

  const [patient, setPatient] = useState(null)
  const [form, setForm] = useState(INITIAL_FORM)
  const [localForm, setLocalForm] = useState(EMPTY_LOCAL)
  const [errors, setErrors] = useState({})
  const [localErrors, setLocalErrors] = useState({})
  const [autoFilled, setAutoFilled] = useState(false)
  const [restored, setRestored] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [draftReady, setDraftReady] = useState(!isNew)
  const [autosaved, setAutosaved] = useState(false)
  const justCreated = useRef(false)

  // existing patient
  useEffect(() => {
    if (!selectedPatientId) { setPatient(null); return }
    let cancelled = false
    getPatient(selectedPatientId).then((p) => { if (!cancelled) setPatient(p) }).catch(() => {})
    return () => { cancelled = true }
  }, [selectedPatientId])

  // new patient: restore what was typed before (autosave)
  useEffect(() => {
    if (!isNew || justCreated.current) return
    let cancelled = false
    loadNewPatientDraft().then((d) => {
      if (cancelled) return
      if (d?.form) {
        setForm({ ...INITIAL_FORM, ...d.form })
        if (d.localForm) setLocalForm({ ...EMPTY_LOCAL, ...d.localForm })
        setRestored(true)
      }
      setDraftReady(true)
    })
    return () => { cancelled = true }
  }, [isNew])

  // new patient: autosave on every change
  useEffect(() => {
    if (!isNew || !draftReady || justCreated.current) return
    const untouched = JSON.stringify(form) === JSON.stringify(INITIAL_FORM) && JSON.stringify(localForm) === JSON.stringify(EMPTY_LOCAL)
    if (untouched) return
    const t = setTimeout(() => saveNewPatientDraft({ form, localForm, step: wizardPage }).then(() => setAutosaved(true)), 500)
    return () => clearTimeout(t)
  }, [isNew, draftReady, form, localForm, wizardPage])

  function restartNew() {
    clearNewPatientDraft()
    setForm(INITIAL_FORM); setLocalForm(EMPTY_LOCAL); setErrors({}); setLocalErrors({}); setRestored(false); setAutoFilled(false); setAutosaved(false)
  }

  // ---- step 1 → 2: read the picked documents locally (no AI) and prefill EMPTY fields only ----
  function continueFromDocuments() {
    if (isNew) {
      const docs = listLocalDocuments(NEW_DOC_KEY)
      if (docs.length > 0) {
        const found = extractDetailsLocally(docs.map((d) => ({ label: d.fileName, text: d.text })))
        const v = (k) => found[k]?.value ?? ''
        const filled = { name: v('name'), idNumber: v('idNumber'), birthDate: v('birthDate'), healthFund: v('healthFund'), city: v('city'), motherName: v('motherName'), fatherName: v('fatherName') }
        let any = false
        setLocalForm((prev) => {
          const next = { ...prev }
          for (const [k, val] of Object.entries(filled)) if (val && !prev[k]) { next[k] = val; any = true }
          return next
        })
        if (filled.name || filled.idNumber || filled.birthDate) setAutoFilled(true)
        void any
      }
    }
    goFlowStep(isNew ? 'details' : 'create')
  }

  function validateForm() {
    const e = {}
    if (!form.displayCode.trim()) e.displayCode = 'שדה חובה — למשל "מטופל א׳" או "PT-101"'
    else {
      const c = checkForIdentifyingInfo(form.displayCode)
      if (c.flagged) e.displayCode = `⚠ ${c.reason}. אנא הזיני קוד מזהה אנונימי בלבד.`
    }
    if (!form.ageRange) e.ageRange = 'נא לבחור קבוצת גיל'
    if (form.treatmentAreas.length === 0) e.treatmentAreas = 'נא לבחור לפחות תחום טיפול אחד'
    if (form.treatmentAreas.includes(OTHER_TREATMENT_AREA)) {
      if (!form.treatmentAreaOther.trim()) e.treatmentAreaOther = 'נא לפרט את תחום הטיפול'
      else {
        const c = checkForIdentifyingInfo(form.treatmentAreaOther)
        if (c.flagged) e.treatmentAreaOther = `⚠ ${c.reason}. אנא הזיני תחום כללי ללא פרט מזהה.`
      }
    }
    const n = checkForIdentifyingInfo(form.notes)
    if (n.flagged) e.notes = `⚠ ${n.reason}. אנא הסירי כל פרט מזהה מההערות.`
    setErrors(e)

    // identifying details are optional, but if she starts filling them, name + valid ID + birth date are all needed
    const le = {}
    const anyLocal = localForm.name.trim() || localForm.idNumber || localForm.birthDate
    if (anyLocal) {
      if (!localForm.name.trim()) le.name = 'שדה חובה (או להשאיר את כל שלושת הפרטים ריקים)'
      if (!localForm.idNumber) le.idNumber = 'שדה חובה'
      else if (!/^\d{9}$/.test(localForm.idNumber.replace(/\s/g, ''))) le.idNumber = 'ת.ז חייבת להכיל בדיוק 9 ספרות'
      if (!localForm.birthDate) le.birthDate = 'שדה חובה'
    }
    setLocalErrors(le)
    return Object.keys(e).length === 0 && Object.keys(le).length === 0
  }

  // ---- step 2 (new patient) → create the patient, keep the identifying details locally ----
  async function continueFromDetails() {
    if (!isNew) { openPatientHome(selectedPatientId); return }
    if (!validateForm()) return
    setSaving(true)
    setSubmitError(null)
    try {
      const created = await createPatient({
        displayCode: form.displayCode.trim(),
        ageRange: form.ageRange,
        treatmentArea: formatTreatmentAreas(form.treatmentAreas, form.treatmentAreaOther),
        notes: form.notes.trim(),
        isMinor: form.isMinor,
      }, clinician.id)
      const anyLocal = Object.values(localForm).some((v) => String(v ?? '').trim())
      if (anyLocal) {
        const address = [localForm.city, localForm.street, localForm.houseNumber].filter(Boolean).join(', ')
        await setLocalPatientDetails(created.displayCode ?? form.displayCode.trim(), { ...localForm, address }).catch(() => {})
      }
      moveLocalDocuments(NEW_DOC_KEY, created.id)
      justCreated.current = true
      clearNewPatientDraft()
      openPatientHome(created.id) // done: the new patient's own screen (consents, three buttons)
    } catch (err) {
      console.error('kai: createPatient failed', err?.name)
      const msg = err?.message ?? ''
      setSubmitError(msg.includes('column') && msg.includes('does not exist')
        ? 'שגיאת מסד נתונים: עמודה חסרה — ייתכן שמיגרציות SQL עוד לא הורצו.'
        : `שגיאה בשמירת המטופל: ${msg || 'שגיאה לא ידועה'}.`)
    } finally {
      setSaving(false)
    }
  }

  const title = wizardPage === 'details' ? 'פרטי המטופל/ת' : 'מסמך (לא חובה)'

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>

      {wizardPage === 'doc' && (
        <>
          <p className="text-sm text-slate-600">
            {isNew
              ? 'יש מסמך קיים, כמו אבחון, סיכום קודם או מכתב הפנייה? בחרי אותו ונמלא ממנו את הפרטים. אפשר לדלג.'
              : 'יש מסמך שיעזור לדוח הזה? בחרי אותו מהמחשב. הוא נקרא במכשיר בלבד ולא נשמר. אפשר לדלג.'}
          </p>
          <LocalDocsPicker docKey={selectedPatientId ?? NEW_DOC_KEY} />
          <WizardNav
            label={listLocalDocuments(selectedPatientId ?? NEW_DOC_KEY).length > 0 ? 'המשך' : 'דילוג והמשך'}
            onContinue={continueFromDocuments}
          />
        </>
      )}

      {wizardPage === 'details' && (
        <>
          {isNew && restored && (
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
              <span>ממשיכות מהטיוטה שנשמרה אוטומטית.</span>
              <button type="button" onClick={restartNew} className="min-h-11 rounded-lg border border-blue-300 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-100">התחלה מחדש</button>
            </p>
          )}
          {isNew ? (
            <>
              <NewPatientForm
                form={form} setForm={setForm} errors={errors} setErrors={setErrors}
                localForm={localForm} setLocalForm={setLocalForm} localErrors={localErrors} setLocalErrors={setLocalErrors}
                autoFilled={autoFilled} onDismissAutoFilled={() => setAutoFilled(false)}
              />
              {submitError && (
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{submitError}
                </p>
              )}
              {autosaved && <p className="text-center text-xs text-slate-500" data-testid="autosave-note">נשמר אוטומטית (במכשיר הזה). אפשר לצאת ולחזור.</p>}
            </>
          ) : patient ? (
            <>
              <ConsentPanel key={patient.id} patientId={patient.id} />
              <PatientWorkspaceHeader patient={patient} onPatientUpdate={setPatient} />
              <p className="text-center text-xs text-slate-500">שינויים בפרטים נשמרים מיד.</p>
            </>
          ) : (
            <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-slate-100" aria-hidden="true" />
          )}
          <WizardNav label={isNew ? 'שמירה וסיום' : 'חזרה לדף המטופל'} onContinue={continueFromDetails} busy={saving} />
        </>
      )}

    </div>
  )
}
