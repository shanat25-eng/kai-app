import { AlertTriangle } from 'lucide-react'

/**
 * Soft amber banner shown when a minor patient has no consent file.
 * Not blocking — clinician can still navigate the workspace.
 * "שלח לינק להורה" is a placeholder for the future parent-upload feature.
 */
export default function ConsentBanner({ onScrollToFiles }) {
  return (
    <div
      dir="rtl"
      className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center"
    >
      <div className="flex flex-1 items-start gap-3">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />

      <p className="flex-1 text-sm text-amber-900">
        <span className="font-semibold">חסרה הסכמת הורה —</span>{' '}
        מטופל קטין. יש להעלות טופס הסכמה חתום לפני שימוש מלא במערכת.
      </p>
      </div>

      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={onScrollToFiles}
          className="min-h-11 w-full rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-800 sm:w-auto"
        >
          העלאת טופס הסכמה
        </button>
        {/* "שלח לינק להורה" (future feature) was a disabled button; hidden until it exists, so there is no dead-end button. */}
      </div>
    </div>
  )
}
