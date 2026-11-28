import { AlertTriangle, Link2 } from 'lucide-react'

/**
 * Soft amber banner shown when a minor patient has no consent file.
 * Not blocking — clinician can still navigate the workspace.
 * "שלח לינק להורה" is a placeholder for the future parent-upload feature.
 */
export default function ConsentBanner({ onScrollToFiles }) {
  return (
    <div
      dir="rtl"
      className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />

      <p className="flex-1 text-sm text-amber-800">
        <span className="font-semibold">חסרה הסכמת הורה —</span>{' '}
        מטופל קטין. יש להעלות טופס הסכמה חתום לפני שימוש מלא במערכת.
      </p>

      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={onScrollToFiles}
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-700"
        >
          העלאת מסמך
        </button>

        <button
          type="button"
          disabled
          title="תכונה זו תהיה זמינה בקרוב"
          className="flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-400 opacity-60 cursor-not-allowed"
        >
          <Link2 className="h-3 w-3" />
          שלח לינק להורה
        </button>
      </div>
    </div>
  )
}
