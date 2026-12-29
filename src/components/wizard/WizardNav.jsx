import { ArrowLeft } from 'lucide-react'

// The one large "continue" button at the bottom of wizard steps 1-3 (sticky, easy to reach on a phone).
export default function WizardNav({ label = 'המשך', hint, onContinue, busy = false, disabled = false }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
      {hint && <p className="mb-2 text-center text-xs text-slate-500">{hint}</p>}
      <button
        type="button"
        onClick={onContinue}
        disabled={busy || disabled}
        data-testid="wizard-continue"
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-lg font-bold text-white shadow transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'שומרת…' : label}
        {!busy && <ArrowLeft className="h-5 w-5" aria-hidden="true" />}
      </button>
    </div>
  )
}
