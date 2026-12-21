import { useEffect, useRef, useState } from 'react'
import { FileText, Image, Plus, Trash2, Upload, Check, X, ChevronDown } from 'lucide-react'
import {
  FILE_CATEGORIES,
  ALLOWED_MIME_TYPES,
  MAX_FILE_BYTES,
  listPatientFiles,
  uploadPatientFile,
  deletePatientFile,
} from '../../api/patientFiles'
import { formatDate } from '../../utils/formatDate'

const CATEGORY_STYLE = {
  'הסכמת הורים': 'bg-amber-100 text-amber-800',
  'אבחון':        'bg-blue-100  text-blue-800',
  'בדיקות':       'bg-purple-100 text-purple-800',
  'סיכום טיפול': 'bg-green-100 text-green-800',
  'אחר':          'bg-slate-100 text-slate-600',
}

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function detectCategory(fileName) {
  const name = fileName ?? ''
  if (/הסכמ[הת]|הורים/.test(name)) return 'הסכמת הורים'
  if (/אבחון/.test(name)) return 'אבחון'
  if (/בדיק/.test(name)) return 'בדיקות'
  if (/סיכום|מפגש/.test(name)) return 'סיכום טיפול'
  return 'אחר'
}

export default function PatientFilesSection({ patient, clinicianId, onConsentFileAdded }) {
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)

  // 'idle' | 'confirm' | 'pick'
  const [uploadPhase, setUploadPhase] = useState('idle')
  const [pendingFile, setPendingFile] = useState(null)
  const [detectedCategory, setDetectedCategory] = useState('')
  const [category, setCategory] = useState(FILE_CATEGORIES[0])
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const fileInputRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    listPatientFiles(patient.id).then((data) => {
      if (!cancelled) { setFiles(data); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [patient.id])

  function openUpload() {
    setUploadError(null)
    fileInputRef.current?.click()
  }

  function cancelUpload() {
    setUploadPhase('idle')
    setPendingFile(null)
    setUploadError(null)
  }

  function handleFileChosen(file) {
    if (!file) return
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setUploadError('סוג קובץ לא נתמך. יש להעלות PDF, DOCX, JPG, PNG או TXT.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('הקובץ גדול מדי (מקסימום 10MB).')
      return
    }
    const detected = detectCategory(file.name)
    setUploadError(null)
    setPendingFile(file)
    setDetectedCategory(detected)
    setCategory(detected)
    setUploadPhase('confirm')
  }

  async function handleUpload(cat) {
    if (!pendingFile) return
    setUploading(true)
    setUploadError(null)
    try {
      const newFile = await uploadPatientFile(
        patient.id, patient.displayCode, clinicianId, pendingFile, cat,
      )
      setFiles((prev) => [newFile, ...prev])
      setUploadPhase('idle')
      setPendingFile(null)
      if (cat === 'הסכמת הורים') onConsentFileAdded?.()
    } catch (err) {
      setUploadError('שגיאה בהעלאה: ' + (err.message ?? 'נסי שוב'))
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(file) {
    if (confirmDeleteId !== file.id) {
      setConfirmDeleteId(file.id)
      return
    }
    setConfirmDeleteId(null)
    try {
      await deletePatientFile(file, clinicianId)
      setFiles((prev) => prev.filter((f) => f.id !== file.id))
    } catch (err) {
      console.error('kai: delete file failed', err)
    }
  }

  return (
    <section id="patient-files" className="rounded-xl border border-slate-200 bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h3 className="text-sm font-bold text-slate-800">מסמכים</h3>
        {uploadPhase === 'idle' ? (
          <button
            type="button"
            onClick={openUpload}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            העלי מסמך
          </button>
        ) : (
          <button
            type="button"
            onClick={cancelUpload}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            ביטול
          </button>
        )}
      </div>

      {/* Hidden file input — always present */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.doc,.txt,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => handleFileChosen(e.target.files?.[0])}
        onClick={(e) => { e.target.value = '' }} // allow re-selecting same file
      />

      {/* Upload panel */}
      {uploadPhase !== 'idle' && (
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-4 space-y-3">
          {/* File name row */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <FileText className="h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{pendingFile?.name}</span>
            <span className="shrink-0 text-xs text-slate-400">{formatBytes(pendingFile?.size)}</span>
          </div>

          {/* Confirm phase: show detected category with yes/change */}
          {uploadPhase === 'confirm' && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm text-slate-600">
                זוהה כ:&nbsp;
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CATEGORY_STYLE[detectedCategory] ?? CATEGORY_STYLE['אחר']}`}>
                  {detectedCategory}
                </span>
                &nbsp;— נכון?
              </span>
              <button
                type="button"
                onClick={() => handleUpload(detectedCategory)}
                disabled={uploading}
                className="flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {uploading ? 'מעלה…' : 'כן, העלאה'}
              </button>
              <button
                type="button"
                onClick={() => setUploadPhase('pick')}
                disabled={uploading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                שנה
              </button>
            </div>
          )}

          {/* Pick phase: show category selector */}
          {uploadPhase === 'pick' && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-600">בחרי קטגוריה:</label>
              <div className="flex flex-wrap gap-1.5">
                {FILE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      category === cat
                        ? 'border-brand-500 bg-brand-50 text-brand-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleUpload(category)}
                disabled={uploading}
                className="w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
              >
                {uploading ? 'מעלה…' : 'העלאה'}
              </button>
            </div>
          )}

          {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
        </div>
      )}

      {/* File list */}
      <div>
        {loading && (
          <div className="space-y-2 p-5">
            {[1, 2].map((n) => (
              <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        )}

        {!loading && files.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-400">אין מסמכים עדיין</p>
        )}

        {!loading && files.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {files.map((file) => (
              <li key={file.id} className="flex items-center gap-3 px-5 py-3">
                <span className="shrink-0 text-slate-400">
                  {file.mimeType?.startsWith('image/') ? (
                    <Image className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>

                <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={file.fileName}>
                  {file.fileName}
                </span>

                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                  CATEGORY_STYLE[file.category] ?? CATEGORY_STYLE['אחר']
                }`}>
                  {file.category}
                </span>

                <span className="shrink-0 text-xs text-slate-400">
                  {formatDate(file.uploadedAt)}
                </span>

                {confirmDeleteId === file.id ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(file)}
                    className="shrink-0 rounded bg-red-600 px-2 py-0.5 text-xs text-white hover:bg-red-700"
                  >
                    אישור מחיקה
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDelete(file)}
                    aria-label="מחיקת קובץ"
                    className="shrink-0 rounded p-1 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="border-t border-slate-100 px-5 py-2.5 text-right text-xs text-slate-400">
        הקבצים נשמרים בצורה מאובטחת ונגישים לך בלבד
      </p>
    </section>
  )
}
