import { useState } from 'react'
import { Check, ChevronDown, ChevronUp, ShieldAlert, TriangleAlert } from 'lucide-react'
import {
  AGE_RANGE_OPTIONS, TREATMENT_AREA_OPTIONS, OTHER_TREATMENT_AREA, HEALTH_FUND_OPTIONS,
} from '../../constants/patientOptions'
import { ISRAELI_CITIES } from '../../constants/israeliCities'
import { calcAge, toInputDate, fromInputDate, MINOR_AGE_RANGES } from '../../utils/patientForm'

const inputCls = (bad) =>
  `min-h-11 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
    bad ? 'border-red-400 bg-red-50 focus:border-red-500 focus:ring-red-500' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
  }`

function Err({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="mt-1 flex items-start gap-1 text-xs text-red-600">
      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{children}
    </p>
  )
}

function Field({ label, required, hint, error, children }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">
        {label} {required && <span className="text-red-500">*</span>}
        {hint && <span className="font-normal text-slate-400"> {hint}</span>}
      </label>
      {children}
      <Err>{error}</Err>
    </div>
  )
}

// Step 2 for a NEW patient: the anonymous record (saved in the cloud) + the identifying details (kept only in this browser).
export default function NewPatientForm({ form, setForm, errors, setErrors, localForm, setLocalForm, localErrors, setLocalErrors, autoFilled, onDismissAutoFilled }) {
  const [showExtra, setShowExtra] = useState(false)

  function update(field, value) {
    setForm((prev) => {
      const next = { ...prev, [field]: value }
      if (field === 'ageRange') next.isMinor = MINOR_AGE_RANGES.has(value)
      return next
    })
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: null }))
  }
  function toggleArea(option) {
    setForm((prev) => ({
      ...prev,
      treatmentAreas: prev.treatmentAreas.includes(option) ? prev.treatmentAreas.filter((a) => a !== option) : [...prev.treatmentAreas, option],
    }))
    if (errors.treatmentAreas || errors.treatmentAreaOther) setErrors((prev) => ({ ...prev, treatmentAreas: null, treatmentAreaOther: null }))
  }
  function updateLocal(field, value) {
    setLocalForm((prev) => ({ ...prev, [field]: value }))
    if (localErrors[field]) setLocalErrors((prev) => ({ ...prev, [field]: null }))
  }
  const extraInput = (label, field, placeholder) => (
    <Field label={label}>
      <input type="text" value={localForm[field]} onChange={(e) => updateLocal(field, e.target.value)} placeholder={placeholder} className={inputCls(false)} />
    </Field>
  )

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-bold text-slate-900">רשומת המטופל/ת (נשמרת במערכת)</h2>
        <p className="flex items-start gap-2 rounded-lg border border-caution-200 bg-caution-50 px-3 py-2 text-sm font-medium text-caution-700">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          חטיבת פרטיות: אין להזין שמות פרטיים, מזהים או פרטי קשר בשום שדה בחלק הזה, כולל ההערות.
        </p>

        <Field label="קוד מזהה אנונימי" required error={errors.displayCode}>
          <input id="displayCode" type="text" value={form.displayCode} onChange={(e) => update('displayCode', e.target.value)}
            placeholder='למשל: "מטופל א׳" או "PT-101"' className={inputCls(errors.displayCode)} />
        </Field>

        <Field label="קבוצת גיל" required error={errors.ageRange}>
          <select id="ageRange" value={form.ageRange} onChange={(e) => update('ageRange', e.target.value)} className={inputCls(errors.ageRange)}>
            <option value="" disabled>בחרי קבוצת גיל…</option>
            {AGE_RANGE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </Field>

        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
          <input type="checkbox" checked={form.isMinor} onChange={(e) => update('isMinor', e.target.checked)} className="h-5 w-5 rounded accent-brand-600" />
          <span className="text-sm font-medium text-amber-800">מטופל/ת קטין/ה (מתחת לגיל 18) — יידרש טופס הסכמת הורה</span>
        </label>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">
            תחום טיפול <span className="text-xs font-normal text-slate-400">(אפשר לבחור יותר מאחד)</span>
          </span>
          <div className="flex flex-wrap gap-2">
            {TREATMENT_AREA_OPTIONS.map((option) => {
              const selected = form.treatmentAreas.includes(option)
              return (
                <button key={option} type="button" onClick={() => toggleArea(option)} aria-pressed={selected}
                  className={`flex min-h-11 items-center gap-1 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                    selected ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                  {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}{option}
                </button>
              )
            })}
          </div>
          <Err>{errors.treatmentAreas}</Err>
          {form.treatmentAreas.includes(OTHER_TREATMENT_AREA) && (
            <div className="mt-2">
              <input type="text" value={form.treatmentAreaOther} onChange={(e) => update('treatmentAreaOther', e.target.value)}
                placeholder="פרטי תחום טיפול נוסף (למשל: קול / בליעה)..." className={inputCls(errors.treatmentAreaOther)} />
              <Err>{errors.treatmentAreaOther}</Err>
            </div>
          )}
        </div>

        <Field label="הערות כלליות" error={errors.notes}>
          <textarea id="notes" rows={3} value={form.notes} onChange={(e) => update('notes', e.target.value)}
            placeholder="הערות קליניות כלליות — ללא פרטים מזהים" className={`${inputCls(errors.notes)} resize-none`} />
        </Field>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">פרטים למסמכים (נשמרים רק במכשיר הזה)</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            מופיעים רק בכותרת הדוח המאושר. לא עולים לשרת ולא נשלחים ל-AI. אפשר להשאיר ריק ולמלא אחר כך.
          </p>
        </div>

        {autoFilled && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm text-blue-800">
            <span>מולא אוטומטית מהמסמך (במכשיר שלך בלבד). אנא בדקי לפני שמירה.</span>
            <button type="button" onClick={onDismissAutoFilled} aria-label="סגירה" className="min-h-11 min-w-11 font-bold text-blue-500 hover:text-blue-700">×</button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="שם מטופל/ת" error={localErrors.name}>
            <input type="text" value={localForm.name} onChange={(e) => updateLocal('name', e.target.value)} placeholder="שם מלא" className={inputCls(localErrors.name)} />
          </Field>
          <Field label="ת.ז" hint="(9 ספרות)" error={localErrors.idNumber}>
            <input type="text" inputMode="numeric" maxLength={9} value={localForm.idNumber}
              onChange={(e) => updateLocal('idNumber', e.target.value.replace(/\D/g, ''))} placeholder="000000000" className={inputCls(localErrors.idNumber)} />
          </Field>
          <Field label="תאריך לידה" error={localErrors.birthDate}>
            <input type="date" value={toInputDate(localForm.birthDate)} max={new Date().toISOString().split('T')[0]}
              onChange={(e) => updateLocal('birthDate', fromInputDate(e.target.value))} className={inputCls(localErrors.birthDate)} />
            {localForm.birthDate && calcAge(localForm.birthDate) && (
              <p className="mt-1 text-xs font-medium text-brand-700">גיל: {calcAge(localForm.birthDate)}</p>
            )}
          </Field>
        </div>

        <button type="button" onClick={() => setShowExtra((v) => !v)} className="flex min-h-11 w-full items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm font-medium text-slate-600">
          <span>פרטים נוספים (אופציונלי)</span>
          {showExtra ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </button>
        {showExtra && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="קופת חולים">
              <input type="text" list="wz-hf-list" value={localForm.healthFund} onChange={(e) => updateLocal('healthFund', e.target.value)} placeholder="מכבי / כללית / מאוחדת / לאומית" className={inputCls(false)} />
              <datalist id="wz-hf-list">{HEALTH_FUND_OPTIONS.map((o) => <option key={o} value={o} />)}</datalist>
            </Field>
            <Field label="עיר">
              <input type="text" list="wz-cities-list" value={localForm.city} onChange={(e) => updateLocal('city', e.target.value)} placeholder="הקלידי לחיפוש עיר..." className={inputCls(false)} />
              <datalist id="wz-cities-list">{ISRAELI_CITIES.filter(Boolean).map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            {extraInput('רחוב', 'street', 'שם הרחוב')}
            {extraInput('מספר בית', 'houseNumber', 'מס׳')}
            {extraInput('גורם מפנה', 'referralSource', 'שם ד״ר / מוסד / הורים')}
            {extraInput('שם האם', 'motherName', 'שם האם')}
            {extraInput('שם האב', 'fatherName', 'שם האב')}
          </div>
        )}
      </section>
    </div>
  )
}
