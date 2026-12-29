import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ShieldCheck, TriangleAlert, UserCheck, Save, PenLine, Upload, X, Building2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getAgreement, getDemoAgreement } from '../api/agreements'
import { formatDate } from '../utils/formatDate'
import SignaturePad from '../components/common/SignaturePad'

export default function SettingsScreen() {
  const { clinician, updateProfile, saveSignature } = useAuth()

  // Profile fields
  const [fullName, setFullName] = useState('')
  const [licenseNumber, setLicenseNumber] = useState('')
  const [title, setTitle] = useState('')
  const [clinicName, setClinicName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [savedOk, setSavedOk] = useState(false)
  const [saveError, setSaveError] = useState(null)

  // Logo
  const [logoData, setLogoData] = useState(null)
  const [logoPreview, setLogoPreview] = useState(null)
  const logoUploadRef = useRef(null)
  const [stampData, setStampData] = useState(null)
  const stampUploadRef = useRef(null)

  // Agreement / signature
  const [agreementDate, setAgreementDate] = useState(null)
  const [currentSignature, setCurrentSignature] = useState(null) // saved signature data URI

  // Signature editor state
  const [showSigEditor, setShowSigEditor] = useState(false)
  const [newSignatureData, setNewSignatureData] = useState(null) // from pad or upload
  const [isSavingSig, setIsSavingSig] = useState(false)
  const [sigSaveError, setSigSaveError] = useState(null)
  const uploadRef = useRef(null)

  useEffect(() => {
    if (!clinician) return
    setFullName(clinician.displayName || '')
    setLicenseNumber(clinician.licenseNumber || '')
    setTitle(clinician.title || '')
    setClinicName(clinician.clinicName || '')
    setAddress(clinician.address || '')
    setPhone(clinician.phone || '')
    setLogoData(clinician.logoData || null)
    setLogoPreview(clinician.logoData || null)
    setStampData(clinician.stampData || null)

    if (clinician.isDemo) {
      const row = getDemoAgreement()
      setAgreementDate(row?.agreed_at ?? null)
      setCurrentSignature(row?.signature_data ?? null)
    } else {
      getAgreement(clinician.id).then((row) => {
        setAgreementDate(row?.agreed_at ?? null)
        setCurrentSignature(row?.signature_data ?? null)
      })
    }
  }, [clinician?.id, clinician?.isDemo])

  function handleLogoUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setSaveError('יש להעלות קובץ תמונה (JPG, PNG).')
      return
    }
    const reader = new FileReader()
    reader.onload = (ev) => {
      setLogoData(ev.target.result)
      setLogoPreview(ev.target.result)
      setSaveError(null)
    }
    reader.readAsDataURL(file)
  }

  function handleStampUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { setSaveError('יש להעלות קובץ תמונה (JPG, PNG).'); return }
    if (file.size > 1024 * 1024) { setSaveError('תמונת החותמת גדולה מדי (מקסימום 1MB).'); return }
    const reader = new FileReader()
    reader.onload = (ev) => { setStampData(ev.target.result); setSavedOk(false); setSaveError(null) }
    reader.readAsDataURL(file)
  }

  async function handleSave(e) {
    e.preventDefault()
    setIsSaving(true)
    setSavedOk(false)
    setSaveError(null)
    try {
      await updateProfile({ fullName, licenseNumber, title, clinicName, address, phone, logoData, stampData })
      setSavedOk(true)
    } catch (err) {
      console.error('kai: failed to update clinician profile', err)
      setSaveError('שמירת ההגדרות נכשלה. נסי שוב.')
    } finally {
      setIsSaving(false)
    }
  }

  function handleUploadImage(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setSigSaveError('יש להעלות קובץ תמונה בלבד (JPG, PNG, וכד׳).')
      return
    }
    setSigSaveError(null)
    const reader = new FileReader()
    reader.onload = (ev) => setNewSignatureData(ev.target.result)
    reader.readAsDataURL(file)
  }

  async function handleSaveSignature() {
    if (!newSignatureData) return
    setIsSavingSig(true)
    setSigSaveError(null)
    try {
      await saveSignature(newSignatureData)
      setCurrentSignature(newSignatureData)
      setShowSigEditor(false)
      setNewSignatureData(null)
    } catch (err) {
      console.error('kai: failed to save signature', err)
      setSigSaveError('שמירת החתימה נכשלה. נסי שוב.')
    } finally {
      setIsSavingSig(false)
    }
  }

  function cancelSigEditor() {
    setShowSigEditor(false)
    setNewSignatureData(null)
    setSigSaveError(null)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-lg font-bold text-slate-900">הגדרות ופרטיות</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          פרטי החתימה שלך יופיעו אוטומטית בתחתית דוחות ה-Word וה-PDF שתייצאי.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* ── Profile ── */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">פרטי הקלינאית לכותרת הדוחות</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="clinicianFullName" className="mb-1 block text-sm font-medium text-slate-700">שם מלא</label>
              <input
                id="clinicianFullName" type="text" value={fullName}
                onChange={(e) => { setFullName(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: שרה לוי"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="clinicianTitle" className="mb-1 block text-sm font-medium text-slate-700">תואר / תפקיד</label>
              <input
                id="clinicianTitle" type="text" value={title}
                onChange={(e) => { setTitle(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: קלינאית תקשורת M.Sc."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="clinicianLicense" className="mb-1 block text-sm font-medium text-slate-700">מספר רישיון (מ.ר.)</label>
              <input
                id="clinicianLicense" type="text" value={licenseNumber}
                onChange={(e) => { setLicenseNumber(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: 11-000000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="clinicianClinic" className="mb-1 block text-sm font-medium text-slate-700">שם המרפאה / קליניקה</label>
              <input
                id="clinicianClinic" type="text" value={clinicName}
                onChange={(e) => { setClinicName(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: מרפאת הדיבור תל אביב"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="clinicianAddress" className="mb-1 block text-sm font-medium text-slate-700">כתובת</label>
              <input
                id="clinicianAddress" type="text" value={address}
                onChange={(e) => { setAddress(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: רחוב הרצל 10, תל אביב"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="clinicianPhone" className="mb-1 block text-sm font-medium text-slate-700">טלפון</label>
              <input
                id="clinicianPhone" type="tel" value={phone}
                onChange={(e) => { setPhone(e.target.value); setSavedOk(false) }}
                placeholder="לדוגמה: 050-1234567"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>

          {/* Logo upload */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">לוגו המרפאה (יופיע בראש הדוח)</label>
            <div className="flex items-center gap-3">
              {logoPreview
                ? <img src={logoPreview} alt="לוגו" className="max-h-12 max-w-[160px] rounded border border-slate-200 bg-white object-contain p-1" />
                : <span className="text-xs text-slate-400">אין לוגו שמור</span>}
              <button type="button" onClick={() => logoUploadRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                {logoPreview ? 'החלף לוגו' : 'העלה לוגו'}
              </button>
              {logoPreview && (
                <button type="button" onClick={() => { setLogoData(null); setLogoPreview(null); setSavedOk(false) }}
                  className="text-xs text-red-500 hover:underline">הסר</button>
              )}
            </div>
            <input ref={logoUploadRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            <p className="mt-1 text-xs text-slate-400">PNG / JPG מומלץ, מקסימום 1MB. הלוגו יופיע בלבד בדוחות — ללא כל אזכור K.ai.</p>
          </div>

          {/* Stamp upload */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">חותמת (תופיע בסוף דוח מאושר בלבד)</label>
            <div className="flex items-center gap-3">
              {stampData
                ? <img src={stampData} alt="חותמת" data-testid="stamp-preview" className="max-h-16 max-w-[160px] rounded border border-slate-200 bg-white object-contain p-1" />
                : <span data-testid="stamp-missing" className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">לא נשמרה חותמת. בדוחות תופיע שורה ריקה.</span>}
              <button type="button" onClick={() => stampUploadRef.current?.click()}
                className="flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                {stampData ? 'החלף חותמת' : 'העלה חותמת'}
              </button>
              {stampData && (
                <button type="button" onClick={() => { setStampData(null); setSavedOk(false) }} className="min-h-11 text-xs text-red-500 hover:underline">הסר</button>
              )}
            </div>
            <input ref={stampUploadRef} type="file" accept="image/*" className="hidden" onChange={handleStampUpload} />
            <p className="mt-1 text-xs text-slate-400">תמונה של החותמת (PNG עם רקע שקוף מומלץ), עד 1MB. החתימה נקבעת למטה, בחלק "חתימה".</p>
          </div>

          <p className="text-xs text-slate-400">חשבון מחובר: {clinician?.email ?? '—'}</p>
        </section>

        {/* ── Privacy ── */}
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-success-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">פרטיות, אבטחה ואחסון מידע (פיילוט)</h2>
          </div>

          <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-slate-600">
            <li>
              <strong>ללא פרטים מזהים בענן:</strong> במערכת מוזנים אך ורק קודים אנונימיים. שם המטופל, ת.ז. ותאריך הלידה אינם נשמרים במערכת.
            </li>
            <li>
              <strong>אחסון מוצפן והפרדת חשבונות:</strong> המסמכים נשמרים בבסיס נתונים מאובטח ומוצפן, וכל קלינאית רואה אך ורק את המטופלים שלה.
            </li>
            <li>
              <strong>עיבוד AI ותמלול:</strong> ההקלטות נשלחות לתמלול בלבד, והאחריות הקלינית המלאה לאישור הטיוטה היא של הקלינאית.
            </li>
          </ul>

          {/* Agreement status */}
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            {agreementDate ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-700" aria-hidden="true" />
                <span className="text-xs text-slate-700">
                  הסכם המטפלת אושר ב-
                  <span className="font-semibold text-success-700"> {formatDate(agreementDate)}</span>
                </span>
              </>
            ) : (
              <>
                <TriangleAlert className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                <span className="text-xs text-slate-500">טרם אושר</span>
              </>
            )}
          </div>

          {/* Saved signature display */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">חתימה שמורה</span>
              {!showSigEditor && (
                <button
                  type="button"
                  onClick={() => setShowSigEditor(true)}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
                >
                  <PenLine className="h-3 w-3" />
                  {currentSignature ? 'עדכן חתימה' : 'הוסף חתימה'}
                </button>
              )}
            </div>

            {currentSignature && !showSigEditor && (
              <img
                src={currentSignature}
                alt="חתימה שמורה"
                className="max-h-24 max-w-full rounded border border-slate-200 bg-white object-contain p-1"
              />
            )}
            {!currentSignature && !showSigEditor && (
              <p data-testid="signature-missing" className="inline-block rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">לא נשמרה חתימה. בדוחות תופיע שורה ריקה.</p>
            )}

            {/* Inline signature editor */}
            {showSigEditor && (
              <div className="space-y-3">
                <SignaturePad onSignatureChange={setNewSignatureData} height={120} />

                {/* Upload alternative */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 border-t border-slate-200" />
                  <span className="shrink-0 text-xs text-slate-400">או</span>
                  <div className="flex-1 border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={() => uploadRef.current?.click()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  העלה תמונת חתימה
                </button>
                <input
                  ref={uploadRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadImage}
                />

                {/* Upload preview */}
                {newSignatureData && (
                  <div className="rounded border border-brand-200 bg-brand-50 p-2">
                    <p className="mb-1 text-xs font-medium text-brand-700">תצוגה מקדימה:</p>
                    <img
                      src={newSignatureData}
                      alt="תצוגה מקדימה"
                      className="max-h-20 max-w-full rounded bg-white object-contain p-1"
                    />
                  </div>
                )}

                {sigSaveError && (
                  <p className="text-xs text-red-600">{sigSaveError}</p>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelSigEditor}
                    className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                    ביטול
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSignature}
                    disabled={!newSignatureData || isSavingSig}
                    className="rounded-lg bg-brand-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingSig ? 'שומר...' : 'שמור'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {saveError && (
          <p role="alert" className="flex items-start gap-1 text-xs text-red-600">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {saveError}
          </p>
        )}

        <div className="flex items-center justify-end gap-3">
          {savedOk && (
            <span className="flex items-center gap-1 text-xs font-medium text-success-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ההגדרות נשמרו בהצלחה
            </span>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {isSaving ? 'שומרת…' : 'שמירת הגדרות'}
          </button>
        </div>
      </form>
    </div>
  )
}
