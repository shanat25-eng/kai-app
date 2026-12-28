import { useEffect, useRef, useState } from 'react'
import { FileText, Plus, Trash2, X, Check, ShieldCheck, Download } from 'lucide-react'
import {
  listPatientFiles,
  uploadPatientFile,
  deletePatientFile,
  getPatientFileBlob,
  ALLOWED_MIME_TYPES,
  MAX_FILE_BYTES,
} from '../../api/patientFiles'
import {
  LOCAL_DOC_ACCEPT,
  addLocalDocument,
  addLocalDocumentFromText,
  removeLocalDocument,
  listLocalDocuments,
  subscribeLocalDocuments,
} from '../../api/localDocuments'
import { extractTextLocally, NeedsManualEntry } from '../../utils/localText'
import { formatDate } from '../../utils/formatDate'

const CONSENT_CATEGORY = 'הסכמת הורים'

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Documents are NOT stored by the app: they are picked from the clinician's computer, read in this browser and kept
// in memory only (cleared on logout / tab close). The ONLY thing still stored in the cloud is the signed parental
// consent form for minors (required by the consent rule) — pending a decision on how to keep that requirement.
export default function PatientFilesSection({ patient, clinicianId, onConsentFileAdded }) {
  const [localDocs, setLocalDocs] = useState(() => listLocalDocuments(patient.id))
  const [cloudFiles, setCloudFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [pickError, setPickError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [consentError, setConsentError] = useState(null)
  const [consentBusy, setConsentBusy] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const pickRef = useRef(null)
  const consentRef = useRef(null)

  useEffect(() => subscribeLocalDocuments(() => setLocalDocs(listLocalDocuments(patient.id))), [patient.id])
  useEffect(() => {
    let cancelled = false
    listPatientFiles(patient.id).then((data) => { if (!cancelled) { setCloudFiles(data); setLoading(false) } })
    return () => { cancelled = true }
  }, [patient.id])

  const consentFiles = cloudFiles.filter((f) => f.category === CONSENT_CATEGORY)
  const olderFiles = cloudFiles.filter((f) => f.category !== CONSENT_CATEGORY)
  const showConsent = patient.isMinor || consentFiles.length > 0

  async function handlePick(fileList) {
    const files = [...(fileList ?? [])]
    if (files.length === 0) return
    setPickError(null)
    setBusy(true)
    const errors = []
    for (const f of files) {
      try { await addLocalDocument(patient.id, f) } catch (err) { errors.push(`${f.name}: ${err.message}`) }
    }
    setBusy(false)
    if (errors.length) setPickError(errors.join('\n'))
  }

  async function handleConsentChosen(file) {
    if (!file) return
    setConsentError(null)
    if (!ALLOWED_MIME_TYPES.includes(file.type)) { setConsentError('סוג קובץ לא נתמך. יש להעלות PDF, Word, תמונה או TXT.'); return }
    if (file.size > MAX_FILE_BYTES) { setConsentError('הקובץ גדול מדי (מקסימום 10MB).'); return }
    setConsentBusy(true)
    try {
      const row = await uploadPatientFile(patient.id, patient.displayCode, clinicianId, file, CONSENT_CATEGORY)
      setCloudFiles((prev) => [row, ...prev])
      onConsentFileAdded?.()
    } catch (err) {
      setConsentError('שגיאה בהעלאה: ' + (err.message ?? 'נסי שוב'))
    } finally {
      setConsentBusy(false)
    }
  }

  // An older cloud file: read it IN THE BROWSER (download → local text). Nothing is sent anywhere.
  async function useOlderFile(file) {
    setPickError(null)
    setBusy(true)
    try {
      const blob = await getPatientFileBlob(file.filePath, file.fileName)
      const text = await extractTextLocally(blob, file.fileName)
      addLocalDocumentFromText(patient.id, { fileName: file.fileName, category: file.category, text })
    } catch (err) {
      setPickError(err instanceof NeedsManualEntry
        ? `${file.fileName}: הקובץ הוא סריקה, תמונה או סוג שלא נתמך ולכן לא נקרא. אפשר להעתיק את הטקסט לקובץ Word או txt.`
        : `${file.fileName}: לא הצלחתי לקרוא את הקובץ.`)
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(file) {
    if (confirmDeleteId !== file.id) { setConfirmDeleteId(file.id); return }
    setConfirmDeleteId(null)
    try {
      await deletePatientFile(file, clinicianId)
      setCloudFiles((prev) => prev.filter((f) => f.id !== file.id))
    } catch (err) {
      console.error('kai: delete file failed', err?.name)
    }
  }

  const btn = 'flex min-h-10 items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60'

  return (
    <section id="patient-files" className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <h3 className="text-sm font-bold text-slate-800">מסמכים לשימוש</h3>
        <button type="button" onClick={() => pickRef.current?.click()} disabled={busy} className={`${btn} bg-brand-600 text-white hover:bg-brand-700`}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {busy ? 'קוראת…' : 'בחירת מסמך מהמחשב'}
        </button>
      </div>
      <input
        ref={pickRef}
        type="file"
        multiple
        accept={LOCAL_DOC_ACCEPT}
        className="hidden"
        onChange={(e) => { handlePick(e.target.files); e.target.value = '' }}
      />

      <p className="flex items-start gap-2 bg-success-50 px-5 py-2.5 text-xs text-success-700">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        המסמכים לא נשמרים באפליקציה ולא עולים לענן. הם נקראים במכשיר הזה בלבד ונמחקים כשיוצאים מהמערכת או סוגרים את הדפדפן. נתמכים: Word, טקסט ו-PDF עם טקסט. סריקות ותמונות לא נקראות.
      </p>
      {pickError && <p role="alert" className="whitespace-pre-line px-5 pt-3 text-xs text-red-600">{pickError}</p>}

      {localDocs.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-slate-500">עוד לא נבחרו מסמכים. בחרי מסמך כשצריך אותו לדוח.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {localDocs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-5 py-3">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={d.fileName}>{d.fileName}</span>
              <span dir="ltr" className="shrink-0 text-xs text-slate-600">{formatBytes(d.fileSize)}</span>
              <button type="button" onClick={() => removeLocalDocument(patient.id, d.id)} className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">
                <X className="h-3.5 w-3.5" aria-hidden="true" /> הסרה
              </button>
            </li>
          ))}
        </ul>
      )}

      {showConsent && (
        <div className="space-y-2 border-t border-slate-100 px-5 py-4">
          <h4 className="text-sm font-bold text-amber-800">טופס הסכמת הורה (קטין/ה)</h4>
          {consentFiles.length > 0 ? (
            <ul className="space-y-1">
              {consentFiles.map((f) => (
                <li key={f.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <Check className="h-4 w-4 text-success-600" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
                  <span className="shrink-0 text-xs text-slate-500">{formatDate(f.uploadedAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-600">עוד לא הועלה טופס. בלי טופס אי אפשר להשתמש במערכת עבור מטופל/ת קטין/ה.</p>
          )}
          <button type="button" onClick={() => consentRef.current?.click()} disabled={consentBusy} className={`${btn} border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100`}>
            {consentBusy ? 'מעלה…' : consentFiles.length ? 'החלפת טופס הסכמה' : 'העלאת טופס הסכמה'}
          </button>
          <p className="text-xs text-slate-500">הטופס החתום הוא הקובץ היחיד שנשמר בענן, כהוכחת הסכמה.</p>
          {consentError && <p role="alert" className="text-xs text-red-600">{consentError}</p>}
          <input ref={consentRef} type="file" accept=".pdf,.docx,.doc,.txt,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => { handleConsentChosen(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      )}

      {!loading && olderFiles.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-4">
          <h4 className="text-sm font-bold text-slate-800">קבצים שנשמרו בענן בעבר ({olderFiles.length})</h4>
          <p className="mb-2 text-xs text-slate-600">אלה קבצים שהועלו לפני השינוי. הם לא נמחקו. אפשר לקרוא אותם במכשיר לשימוש בדוח, או למחוק אותם.</p>
          <ul className="divide-y divide-slate-100">
            {olderFiles.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={file.fileName}>{file.fileName}</span>
                <button type="button" onClick={() => useOlderFile(file)} disabled={busy} className="flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> שימוש במפגש
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(file)}
                  aria-label={confirmDeleteId === file.id ? 'אישור מחיקה' : 'מחיקת קובץ'}
                  className={`flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs ${confirmDeleteId === file.id ? 'bg-red-600 text-white' : 'text-slate-500 hover:bg-red-50 hover:text-red-600'}`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {confirmDeleteId === file.id ? 'אישור מחיקה' : 'מחיקה'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
