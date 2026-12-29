import { useEffect, useRef, useState } from 'react'
import { FileText, Plus, ShieldCheck, X } from 'lucide-react'
import {
  LOCAL_DOC_ACCEPT, addLocalDocument, removeLocalDocument, listLocalDocuments, subscribeLocalDocuments,
} from '../../api/localDocuments'

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Pick documents from the computer: read in this browser, kept in memory only, never uploaded.
// docKey = the patient id, or a temporary key while the patient does not exist yet.
export default function LocalDocsPicker({ docKey }) {
  const [docs, setDocs] = useState(() => listLocalDocuments(docKey))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    setDocs(listLocalDocuments(docKey))
    return subscribeLocalDocuments(() => setDocs(listLocalDocuments(docKey)))
  }, [docKey])

  async function pick(fileList) {
    const files = [...(fileList ?? [])]
    if (files.length === 0) return
    setError(null)
    setBusy(true)
    const errors = []
    for (const f of files) {
      try { await addLocalDocument(docKey, f) } catch (err) { errors.push(`${f.name}: ${err.message}`) }
    }
    setBusy(false)
    if (errors.length) setError(errors.join('\n'))
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className="flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 px-4 py-5 text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-60"
      >
        <Plus className="h-6 w-6" aria-hidden="true" />
        <span className="text-base font-semibold">{busy ? 'קוראת…' : 'בחירת מסמך מהמחשב'}</span>
        <span className="text-xs text-brand-600">Word, טקסט או PDF עם טקסט · עד 10MB · בלי סריקות ותמונות</span>
      </button>
      <input ref={ref} type="file" multiple accept={LOCAL_DOC_ACCEPT} className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = '' }} />

      <p className="flex items-start gap-2 rounded-lg bg-success-50 px-3 py-2 text-xs text-success-700">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        המסמכים לא נשמרים באפליקציה ולא עולים לענן. הם נקראים במכשיר הזה בלבד ונמחקים כשיוצאים מהמערכת או סוגרים את הדפדפן.
      </p>
      {error && <p role="alert" className="whitespace-pre-line text-xs text-red-600">{error}</p>}

      {docs.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-2">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={d.fileName}>{d.fileName}</span>
              <span dir="ltr" className="shrink-0 text-xs text-slate-600">{formatBytes(d.fileSize)}</span>
              <button type="button" onClick={() => removeLocalDocument(docKey, d.id)} className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">
                <X className="h-3.5 w-3.5" aria-hidden="true" /> הסרה
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
