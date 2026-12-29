import { useState } from 'react'
import { X, ChevronLeft, Sparkles } from 'lucide-react'

const STEPS = [
  {
    emoji: '👥',
    title: 'רשימת המטופלים',
    text: 'כאן תמצאי את כל המטופלים שלך. לחצי על שם מטופל כדי לפתוח את תיק העבודה.',
  },
  {
    emoji: '✅',
    title: 'משימות',
    text: 'הכפתור "משימות" מראה מה ממתין לך היום — לפי עדיפות: דחוף, חשוב, שגרתי. מלאכית מסייעת לסווג.',
  },
  {
    emoji: '➕',
    title: 'הוספת מטופל',
    text: 'לחצי "מטופל חדש" להוספה. שם המטופל ופרטיו נשמרים בהצפנה על המכשיר שלך בלבד — לא עוברים לשרת.',
  },
  {
    emoji: '✨',
    title: 'מלאכית עוזרת',
    text: 'בכל תיק מטופל תמצאי כפתורי "מלאכית ✨" — היא תכתוב טיוטת מסמך קליני. את תמיד קוראת ומאשרת לפני שמשהו יוצא.',
  },
]

const STORAGE_KEY = 'kai:onboarding:done'

export function shouldShowOnboarding() {
  try { return !localStorage.getItem(STORAGE_KEY) } catch { return false }
}

export function markOnboardingDone() {
  try { localStorage.setItem(STORAGE_KEY, 'true') } catch {}
}

export function resetOnboarding() {
  try { localStorage.removeItem(STORAGE_KEY) } catch {}
}

export default function OnboardingTour({ onClose }) {
  const [step, setStep] = useState(0)
  const current = STEPS[step]
  const isLast = step === STEPS.length - 1

  function finish() { markOnboardingDone(); onClose() }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" dir="rtl">
      <div className="relative w-full max-w-sm rounded-2xl bg-white shadow-2xl">
        <button
          type="button"
          onClick={finish}
          aria-label="דלגי על ההדרכה"
          className="absolute left-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex justify-center gap-1.5 pt-5">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full transition-colors ${i === step ? 'bg-brand-600' : 'bg-slate-200'}`}
            />
          ))}
        </div>

        <div className="px-6 pb-2 pt-5 text-center space-y-3">
          <span className="text-4xl" role="img" aria-hidden="true">{current.emoji}</span>
          <h2 className="text-lg font-extrabold text-slate-900">{current.title}</h2>
          <p className="text-sm leading-relaxed text-slate-600">{current.text}</p>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4">
          <button
            type="button"
            onClick={finish}
            className="min-h-11 px-3 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            דלגי
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                הקודם
              </button>
            )}
            <button
              type="button"
              onClick={isLast ? finish : () => setStep((s) => s + 1)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
            >
              {isLast ? (
                <><Sparkles className="h-4 w-4" />הבנתי, מתחילות!</>
              ) : (
                <>הבא<ChevronLeft className="h-4 w-4" /></>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
