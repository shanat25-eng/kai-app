import { useEffect, useRef, useState } from 'react'
import { FileText, Image, Plus, Trash2, Upload, X, ChevronDown } from 'lucide-react'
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

export default function PatientFilesSection({ patient, clinicianId, onConsentFileAdded }) {
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [showUpload, setShowUpload] = useState(false)
  const [pendingFile, setPendingFile] = useState(null)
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
    setShowUpload(true)
    setPendingFile(null)
    setUploadError(null)
    setCategory(FILE_CATEGORIES[0])
  }

  function cancelUpload() {
    setShowUpload(false)
    setPendingFile(null)
    setUploadError(null)
  }

  function validateAndSet(file) {
    if (!file) return
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setUploadError('סוג קובץ לא נתמך. יש להעלות PDF, JPG או PNG.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('הקובץ גדול מדי (מקסימום 10MB).')
      return
    }
    setUploadError(null)
    setPendingFile(file)
  }

  async function handleUpload() {
    if (!pendingFile) return
    setUploading(true)
    setUploadError(null)
    try {
      const newFile = await uploadPatientFile(
        patient.id, patient.displayCode, clinicianId, pendingFile, category,
      )
      setFiles((prev) => [newFile, ...prev])
      setShowUpload(false)
      setPendingFile(null)
      if (category === 'הסכמת הורים') onConsentFileAdded?.()
    } catch (err) {
      setUploadError('שגיאה בהעלאה: ' + (err.message ?? 'נסה שוב'))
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
        <button
          type="button"
          onClick={showUpload ? cancelUpload : openUpload}
          className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700"
        >
          {showUpload ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showUpload ? 'ביטול' : 'הוספת קובץ'}
        </button>
      </div>

      {/* Upload panel */}
      {showUpload && (
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="space-y-3">
            {/* Category */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">קטגוריה</label>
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
            </div>

            {/* Drop zone */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
              onDrop={(e) => { e.preventDefault(); validateAndSet(e.dataTransfer.files?.[0]) }}
              onDragOver={(e) => e.preventDefault()}
              className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed py-5 text-center transition-colors ${
                pendingFile
                  ? 'border-brand-400 bg-brand-50'
                  : 'border-slate-300 bg-white hover:border-brand-300 hover:bg-brand-50'
              }`}
            >
              {pendingFile ? (
                <>
                  <FileText className="h-5 w-5 text-brand-500" />
                  <span className="text-xs font-medium text-brand-700">{pendingFile.name}</span>
                  <span className="text-xs text-slate-400">{formatBytes(pendingFile.size)}</span>
                </>
              ) : (
                <>
                  <Upload className="h-5 w-5 text-slate-400" />
                  <span className="text-xs text-slate-500">לחץ או גרור קובץ לכאן</span>
                  <span className="text-xs text-slate-400">PDF, JPG, PNG · עד 10MB</span>
                </>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={(e) => validateAndSet(e.target.files?.[0])}
            />

            {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

            <button
              type="button"
              onClick={handleUpload}
              disabled={!pendingFile || uploading}
              className="w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {uploading ? 'מעלה...' : 'העלאה'}
            </button>
          </div>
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
                {/* Icon */}
                <span className="shrink-0 text-slate-400">
                  {file.mimeType?.startsWith('image/') ? (
                    <Image className="h-4 w-4" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </span>

                {/* Name */}
                <span
                  className="min-w-0 flex-1 truncate text-sm text-slate-700"
                  title={file.fileName}
                >
                  {file.fileName}
                </span>

                {/* Category badge */}
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                    CATEGORY_STYLE[file.category] ?? CATEGORY_STYLE['אחר']
                  }`}
                >
                  {file.category}
                </span>

                {/* Date */}
                <span className="shrink-0 text-xs text-slate-400">
                  {formatDate(file.uploadedAt)}
                </span>

                {/* Delete */}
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
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Footer note */}
      <p className="border-t border-slate-100 px-5 py-2.5 text-right text-xs text-slate-400">
        הקבצים נשמרים בצורה מאובטחת ונגישים לך בלבד
      </p>
    </section>
  )
}
