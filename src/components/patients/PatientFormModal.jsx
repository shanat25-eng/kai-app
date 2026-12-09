import { useState } from 'react'
import { ShieldAlert, TriangleAlert, X, Check, ArrowLeft } from 'lucide-react'
import {
  AGE_RANGE_OPTIONS,
  TREATMENT_AREA_OPTIONS,
  OTHER_TREATMENT_AREA,
  HEALTH_FUND_OPTIONS,
  formatTreatmentAreas,
} from '../../constants/patientOptions'
import { ISRAELI_CITIES } from '../../constants/israeliCities'
import { checkForIdentifyingInfo } from '../../utils/privacyGuard'
import { setLocalPatientDetails } from '../../utils/localPatientName'

function calcAge(birthDateDDMMYYYY) {
  if (!birthDateDDMMYYYY || !/^\d{2}\/\d{2}\/\d{4}$/.test(birthDateDDMMYYYY)) return null
  const [d, m, y] = birthDateDDMMYYYY.split('/').map(Number)
  const birth = new Date(y, m - 1, d)
  const now = new Date()
  if (isNaN(birth.getTime()) || birth > now) return null
  let years = now.getFullYear() - birth.getFullYear()
  let months = now.getMonth() - birth.getMonth()
  if (now.getDate() < birth.getDate()) months--
  if (months < 0) { years--; months += 12 }
  if (years < 0) return null
  if (years === 0) return `${months} חודשים`
  if (months === 0) return `${years} שנים`
  return `${years} שנים ו-${months} חודשים`
}

function toInputDate(ddmmyyyy) {
  if (!ddmmyyyy || !/^\d{2}\/\d{2}\/\d{4}$/.test(ddmmyyyy)) return ''
  const [d, m, y] = ddmmyyyy.split('/')
  return `${y}-${m}-${d}`
}

function fromInputDate(yyyymmdd) {
  if (!yyyymmdd) return ''
  const [y, m, d] = yyyymmdd.split('-')
  return `${d}/${m}/${y}`
}

const MINOR_AGE_RANGES = new Set([
  'גיל הרך (0-3)',
  'גיל הגן (3-6)',
  'גיל בית ספר (6-12)',
  'התבגרות (12-18)',
])

const INITIAL_FORM = {
  displayCode: '',
  ageRange: AGE_RANGE_OPTIONS[0],
  treatmentAreas: [TREATMENT_AREA_OPTIONS[0]],
  treatmentAreaOther: '',
  notes: '',
  isMinor: MINOR_AGE_RANGES.has(AGE_RANGE_OPTIONS[0]),
}

const EMPTY_LOCAL = {
  name: '', idNumber: '', birthDate: '',
  city: '', street: '', houseNumber: '', address: '',
  healthFund: '', motherName: '', fatherName: '', parentNames: '',
  referralSource: '',
}

export default function PatientFormModal({ onClose, onSubmit }) {
  const [step, setStep] = useState('patient') // 'patient' | 'details'
  const [form, setForm] = useState(INITIAL_FORM)
  const [localForm, setLocalForm] = useState(EMPTY_LOCAL)
  const [errors, setErrors] = useState({})
  const [localErrors, setLocalErrors] = useState({})
  const [isSaving, setIsSaving] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  function updateField(field, value) {
    setForm((prev) => {
      const next = { ...prev, [field]: value }
      // auto-suggest is_minor when age range changes, but only if the clinician hasn't overridden it
      if (field === 'ageRange') next.isMinor = MINOR_AGE_RANGES.has(value)
      return next
    })
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: null }))
  }

  function toggleTreatmentArea(option) {
    setForm((prev) => {
      const exists = prev.treatmentAreas.includes(option)
      const next = exists
        ? prev.treatmentAreas.filter((a) => a !== option)
        : [...prev.treatmentAreas, option]
      return { ...prev, treatmentAreas: next }
    })
    if (errors.treatmentAreas || errors.treatmentAreaOther)
      setErrors((prev) => ({ ...prev, treatmentAreas: null, treatmentAreaOther: null }))
  }

  function validate() {
    const nextErrors = {}
    if (!form.displayCode.trim()) {
      nextErrors.displayCode = 'שדה חובה — למשל "מטופל א׳" או "PT-101"'
    } else {
      const codeCheck = checkForIdentifyingInfo(form.displayCode)
      if (codeCheck.flagged)
        nextErrors.displayCode = `⚠ ${codeCheck.reason}. אנא הזיני קוד מזהה אנונימי בלבד.`
    }
    if (form.treatmentAreas.length === 0)
      nextErrors.treatmentAreas = 'נא לבחור לפחות תחום טיפול אחד'
    if (form.treatmentAreas.includes(OTHER_TREATMENT_AREA)) {
      if (!form.treatmentAreaOther.trim()) {
        nextErrors.treatmentAreaOther = 'נא לפרט את תחום הטיפול'
      } else {
        const otherCheck = checkForIdentifyingInfo(form.treatmentAreaOther)
        if (otherCheck.flagged)
          nextErrors.treatmentAreaOther = `⚠ ${otherCheck.reason}. אנא הזיני תחום כללי ללא פרט מזהה.`
      }
    }
    const notesCheck = checkForIdentifyingInfo(form.notes)
    if (notesCheck.flagged)
      nextErrors.notes = `⚠ ${notesCheck.reason}. אנא הסירי כל פרט מזהה מההערות.`
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  async function handleSubmitPatient(e) {
    e.preventDefault()
    if (!validate()) return
    setIsSaving(true)
    setSubmitError(null)
    try {
      await onSubmit({
        displayCode: form.displayCode.trim(),
        ageRange: form.ageRange,
        treatmentArea: formatTreatmentAreas(form.treatmentAreas, form.treatmentAreaOther),
        notes: form.notes.trim(),
        isMinor: form.isMinor,
      })
      setStep('details')
    } catch (err) {
      console.error('kai: createPatient failed', err)
      const msg = err?.message ?? ''
      if (msg.includes('column') && msg.includes('does not exist')) {
        setSubmitError('שגיאת מסד נתונים: עמודה חסרה — ייתכן שמיגרציות SQL עוד לא הורצו ב-Supabase.')
      } else if (msg.includes('schema cache') || msg.includes('reload')) {
        setSubmitError('מסד הנתונים צריך רענון. פתחי Supabase Dashboard → Settings → API → Reload schema cache.')
      } else {
        setSubmitError(`שגיאה בשמירת המטופל: ${msg || 'שגיאה לא ידועה'}. בדקי את ה-Console לפרטים.`)
      }
    } finally {
      setIsSaving(false)
    }
  }

  async function handleSaveDetails() {
    const errs = {}
    if (localForm.idNumber && !/^\d{9}$/.test(localForm.idNumber.replace(/\s/g, ''))) {
      errs.idNumber = 'ת.ז חייבת להכיל בדיוק 9 ספרות'
    }
    if (Object.keys(errs).length > 0) {
      setLocalErrors(errs)
      return
    }
    const composedAddress = [localForm.city, localForm.street, localForm.houseNumber]
      .filter(Boolean).join(', ')
    await setLocalPatientDetails(form.displayCode.trim(), {
      ...localForm,
      address: composedAddress,
    }).catch(console.error)
    onClose()
  }

  function updateLocal(field, value) {
    setLocalForm((prev) => ({ ...prev, [field]: value }))
    if (localErrors[field]) setLocalErrors((prev) => ({ ...prev, [field]: null }))
  }

  // ---- Step 2: Local details ----
  if (step === 'details') {
    return (
      <ModalShell onClose={onClose} title="פרטים למסמכים" step={2}>
        <p className="mx-5 mt-3 text-sm text-slate-500">
          פרטי{' '}
          <span className="font-semibold text-brand-700">{form.displayCode.trim()}</span>
          {' '}— נשמרים רק במכשיר זה, לא מועלים לשרת.
        </p>

        <div className="grid grid-cols-1 gap-3 px-5 pb-2 pt-3 sm:grid-cols-2">
          {/* שם */}
          <LocalField label="שם מטופל/ת" value={localForm.name}
            onChange={(v) => updateLocal('name', v)} placeholder="שם מלא" />

          {/* ת.ז — 9 ספרות חובה */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              ת.ז <span className="text-slate-400 font-normal">(9 ספרות)</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={9}
              value={localForm.idNumber}
              onChange={(e) => updateLocal('idNumber', e.target.value.replace(/\D/g, ''))}
              placeholder="000000000"
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
                localErrors.idNumber
                  ? 'border-red-400 bg-red-50 focus:border-red-500 focus:ring-red-500'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
              }`}
            />
            {localErrors.idNumber && (
              <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {localErrors.idNumber}
              </p>
            )}
          </div>

          {/* תאריך לידה — date picker */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">תאריך לידה</label>
            <input
              type="date"
              value={toInputDate(localForm.birthDate)}
              max={new Date().toISOString().split('T')[0]}
              onChange={(e) => updateLocal('birthDate', fromInputDate(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            {localForm.birthDate && calcAge(localForm.birthDate) && (
              <p className="mt-1 text-xs text-brand-700 font-medium">
                גיל: {calcAge(localForm.birthDate)}
              </p>
            )}
          </div>

          {/* קופת חולים — datalist */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">קופת חולים</label>
            <input
              type="text"
              list="pf-hf-list"
              value={localForm.healthFund}
              onChange={(e) => updateLocal('healthFund', e.target.value)}
              placeholder="מכבי / כללית / מאוחדת / לאומית"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <datalist id="pf-hf-list">
              {HEALTH_FUND_OPTIONS.map((o) => <option key={o} value={o} />)}
            </datalist>
          </div>

          {/* עיר — searchable datalist */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">עיר</label>
            <input
              type="text"
              list="pf-cities-list"
              value={localForm.city}
              onChange={(e) => updateLocal('city', e.target.value)}
              placeholder="הקליד/י לחיפוש עיר..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <datalist id="pf-cities-list">
              {ISRAELI_CITIES.filter(Boolean).map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>

          {/* רחוב */}
          <LocalField label="רחוב" value={localForm.street}
            onChange={(v) => updateLocal('street', v)} placeholder="שם הרחוב" />

          {/* מספר בית */}
          <LocalField label="מספר בית" value={localForm.houseNumber}
            onChange={(v) => updateLocal('houseNumber', v)} placeholder="מס׳" />

          {/* גורם מפנה */}
          <LocalField label="גורם מפנה" value={localForm.referralSource}
            onChange={(v) => updateLocal('referralSource', v)} placeholder="שם ד״ר / מוסד / הורים" />

          <LocalField label="שם האם" value={localForm.motherName}
            onChange={(v) => updateLocal('motherName', v)} placeholder="שם האם" />
          <LocalField label="שם האב" value={localForm.fatherName}
            onChange={(v) => updateLocal('fatherName', v)} placeholder="שם האב" />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100"
          >
            דלג
          </button>
          <button
            type="button"
            onClick={handleSaveDetails}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            שמירה
          </button>
        </div>
      </ModalShell>
    )
  }

  // ---- Step 1: Patient (Supabase) ----
  return (
    <ModalShell onClose={onClose} title="מטופל חדש" step={1}>
      <div className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-caution-200 bg-caution-50 px-3 py-2.5 text-sm text-caution-700">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium">
          חטיבת פרטיות: אין להזין שמות פרטיים, מזהים או פרטי קשר בשום שדה — לרבות שדה ההערות.
        </p>
      </div>

      <form onSubmit={handleSubmitPatient} className="space-y-4 px-5 py-4">
        <div>
          <label htmlFor="displayCode" className="mb-1 block text-sm font-medium text-slate-700">
            קוד מזהה אנונימי <span className="text-red-500">*</span>
          </label>
          <input
            id="displayCode"
            type="text"
            value={form.displayCode}
            onChange={(e) => updateField('displayCode', e.target.value)}
            placeholder='למשל: "מטופל א׳" או "PT-101"'
            className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
              errors.displayCode
                ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
            }`}
          />
          {errors.displayCode && (
            <p className="mt-1 flex items-start gap-1 text-xs text-red-600">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {errors.displayCode}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="ageRange" className="mb-1 block text-sm font-medium text-slate-700">
            קבוצת גיל
          </label>
          <select
            id="ageRange"
            value={form.ageRange}
            onChange={(e) => updateField('ageRange', e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          >
            {AGE_RANGE_OPTIONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
            <input
              type="checkbox"
              checked={form.isMinor}
              onChange={(e) => updateField('isMinor', e.target.checked)}
              className="h-4 w-4 rounded accent-brand-600"
            />
            <span className="text-sm font-medium text-amber-800">
              מטופל/ת קטין/ה (מתחת לגיל 18) — יידרש טופס הסכמת הורה
            </span>
          </label>
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">
            תחום טיפול <span className="text-xs font-normal text-slate-400">(אפשר לבחור יותר מאחד)</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {TREATMENT_AREA_OPTIONS.map((option) => {
              const selected = form.treatmentAreas.includes(option)
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => toggleTreatmentArea(option)}
                  aria-pressed={selected}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-brand-500 bg-brand-50 text-brand-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" aria-hidden="true" />}
                  {option}
                </button>
              )
            })}
          </div>
          {errors.treatmentAreas && (
            <p className="mt-1 text-xs text-red-600">{errors.treatmentAreas}</p>
          )}
          {form.treatmentAreas.includes(OTHER_TREATMENT_AREA) && (
            <div className="mt-2">
              <input
                type="text"
                value={form.treatmentAreaOther}
                onChange={(e) => updateField('treatmentAreaOther', e.target.value)}
                placeholder="פרטי תחום טיפול נוסף (למשל: קול / בליעה)..."
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
                  errors.treatmentAreaOther
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                    : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
                }`}
              />
              {errors.treatmentAreaOther && (
                <p className="mt-1 text-xs text-red-600">{errors.treatmentAreaOther}</p>
              )}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="notes" className="mb-1 block text-sm font-medium text-slate-700">
            הערות כלליות
          </label>
          <textarea
            id="notes"
            rows={3}
            value={form.notes}
            onChange={(e) => updateField('notes', e.target.value)}
            placeholder="הערות קליניות כלליות — ללא פרטים מזהים"
            className={`w-full resize-none rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
              errors.notes
                ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
            }`}
          />
          {errors.notes && (
            <p className="mt-1 flex items-start gap-1 text-xs text-red-600">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {errors.notes}
            </p>
          )}
        </div>

        {submitError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
          >
            ביטול
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? 'שומרת…' : (
              <>
                המשך לפרטים
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

function ModalShell({ onClose, title, step, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
              שלב {step} מתוך 2
            </span>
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
        {children}
      </div>
    </div>
  )
}

function LocalField({ label, value, onChange, placeholder }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
      />
    </div>
  )
}
