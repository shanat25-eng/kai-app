import { useRef, useState } from 'react'
import { Upload, FileCheck, AlertTriangle } from 'lucide-react'
import { uploadConsentFile } from '../../api/consent'

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 5 * 1024 * 1024 // 5 MB

export default function ConsentGate({ patient, clinicianId, onConsentUploaded }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)

  async function handleFile(file) {
    if (!file) return
    if (!ALLOWED_TYPES.includes(file.type)) {
      setUploadError('סוג קובץ לא נתמך. יש להעלות PDF, JPG או PNG.')
      return
    }
    if (file.size > MAX_BYTES) {
      setUploadError('הקובץ גדול מדי (מקסימום 5MB).')
      return
    }
    setUploadError(null)
    setUploading(true)
    try {
      await uploadConsentFile(patient.id, patient.displayCode, clinicianId, file)
      onConsentUploaded()
    } catch (err) {
      setUploadError('שגיאה בהעלאה: ' + (err.message ?? 'נסה שוב'))
    } finally {
      setUploading(false)
    }
  }

  function handleChange(e) {
    handleFile(e.target.files?.[0])
  }

  function handleDrop(e) {
    e.preventDefault()
    handleFile(e.dataTransfer.files?.[0])
  }

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/70 px-4 font-sans"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="border-b border-amber-100 bg-amber-50 px-8 py-5 text-center">
          <AlertTriangle className="mx-auto mb-2 h-7 w-7 text-amber-500" />
          <p className="text-sm font-bold text-slate-800">נדרשת הסכמת הורה / אפוטרופוס</p>
          <p className="mt-1 text-xs text-slate-500">
            מטופל זה הוגדר כקטין. לא ניתן להשתמש ב-k.ai עבורו ללא העלאת טופס הסכמה חתום.
          </p>
        </div>

        {/* Upload area */}
        <div className="px-8 py-6">
          <p className="mb-4 text-xs text-slate-500">
            יש להעלות טופס הסכמה מדעת חתום על ידי הורה או אפוטרופוס חוקי. הקובץ נשמר בצורה מוצפנת
            ואינו נגיש לאף גורם מלבדך.
          </p>

          <div
            role="button"
            tabIndex={0}
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 py-8 transition-colors hover:border-brand-400 hover:bg-brand-50"
          >
            {uploading ? (
              <span className="text-sm text-slate-500">מעלה...</span>
            ) : (
              <>
                <Upload className="h-7 w-7 text-slate-400" />
                <span className="text-sm font-medium text-slate-600">לחץ או גרור קובץ לכאן</span>
                <span className="text-xs text-slate-400">PDF, JPG, PNG · עד 5MB</span>
              </>
            )}
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            onChange={handleChange}
            className="hidden"
          />

          {uploadError && (
            <p className="mt-3 text-center text-xs text-red-600">{uploadError}</p>
          )}

          <p className="mt-5 text-center text-xs text-slate-400">
            בהתאם לסעיפים 13–15 לחוק זכויות החולה, תשנ"ו-1996
          </p>
        </div>
      </div>
    </div>
  )
}
