import { useState } from 'react'
import { CheckSquare, Square, ShieldCheck, FlaskConical } from 'lucide-react'
import SignaturePad from '../common/SignaturePad'

const CLAUSES = [
  {
    id: 'confidentiality',
    title: 'סודיות רפואית',
    body: 'אני מתחייב/ת לשמור על סודיות מוחלטת של כל מידע רפואי. לא לשתף מידע, לא לצלם מסך, ולא להשתמש בפרטים מזהים מחוץ להקשר הטיפולי.',
    law: 'חוק זכויות החולה, תשנ"ו-1996 · חוק הגנת הפרטיות, תשמ"א-1981',
  },
  {
    id: 'copyright',
    title: 'זכויות יוצרים וקניין רוחני',
    body: 'כל הזכויות במערכת k.ai שייכות לבעליה. אסור לשכפל, להקליט, לשתף או להפיץ כל חלק מהמערכת בשום צורה.',
    law: 'חוק זכות יוצרים, תשס"ח-2007',
  },
  {
    id: 'consent',
    title: 'שימוש עם הסכמת מטופל בלבד',
    body: 'אשתמש במערכת אך ורק עבור מטופלים שחתמו על הסכמה מדעת לתיעוד ממוחשב ועיבוד קולי.',
    law: 'סעיפים 13–15 לחוק זכויות החולה, תשנ"ו-1996',
  },
  {
    id: 'reporting',
    title: 'חובת דיווח חריגה על פי חוק',
    body: 'ידוע לי כי קיימת חובה חוקית לדווח לרשויות במקרה של סכנת חיים, פגיעה עצמית, או חשד להתעללות בקטין — ללא תלות בסודיות רפואית.',
    law: 'חוק הגנה על ילדים ונוער בסיכון, תשס"ח-2008',
  },
  {
    id: 'responsibility',
    title: 'אחריות אישית',
    body: 'אני אחראי/ת לנעילת המחשב, להתנתקות מהמערכת בתום כל שימוש, ולמניעת כל גישה בלתי מורשית לנתוני מטופלים.',
    law: 'תקנות הגנת הפרטיות (אבטחת מידע), תשע"ז-2017',
  },
]

export default function OnboardingAgreement({ onAccept, isDemo = false }) {
  const [checked, setChecked] = useState(() => Object.fromEntries(CLAUSES.map((c) => [c.id, false])))
  const [capturedSignature, setCapturedSignature] = useState(null) // null = skipped / not yet saved
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const allChecked = CLAUSES.every((c) => checked[c.id])

  function toggle(id) {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  async function handleAccept() {
    if (!allChecked || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      // capturedSignature is null if user skipped → stored as null in DB.
      // A save that never answers must not leave the button disabled forever: give up after 20 seconds and say so.
      await Promise.race([
        onAccept(capturedSignature),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000)),
      ])
    } catch (err) {
      console.error('kai: saving the agreement failed', err)
      const detail = err?.message === 'timeout' ? 'השרת לא ענה' : [err?.code, err?.message].filter(Boolean).join(' · ')
      setSaveError(`לא הצלחנו לשמור את ההסכמה${detail ? ` (${detail})` : ''}. אפשר ללחוץ שוב. אם זה חוזר, צלמי את ההודעה הזו ושלחי אותה.`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 px-4 font-sans"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="border-b border-slate-100 px-8 py-6 text-center">
          <span className="text-2xl font-extrabold text-brand-700">k.ai</span>
          <p className="mt-1 text-sm font-semibold text-slate-700">הסכם שימוש ואתיקה מקצועית</p>
          <p className="mt-1 text-xs text-slate-400">יש לאשר את כל הסעיפים לפני הכניסה למערכת</p>
          {isDemo && (
            <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              מצב הדגמה — ההסכמה נשמרת מקומית בדפדפן בלבד
            </div>
          )}
        </div>

        {/* Scrollable body: clauses + signature */}
        <div className="max-h-[60vh] overflow-y-auto px-8 py-4">
          {/* Clauses */}
          <div className="space-y-3">
            {CLAUSES.map((clause) => (
              <button
                key={clause.id}
                type="button"
                onClick={() => toggle(clause.id)}
                className="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-right transition-colors hover:bg-slate-100"
              >
                <span className="mt-0.5 shrink-0">
                  {checked[clause.id] ? (
                    <CheckSquare className="h-5 w-5 text-brand-600" />
                  ) : (
                    <Square className="h-5 w-5 text-slate-300" />
                  )}
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-slate-800">{clause.title}</span>
                  <span className="mt-0.5 block text-sm text-slate-600">{clause.body}</span>
                  <span className="mt-1 block text-xs text-slate-400">{clause.law}</span>
                </span>
              </button>
            ))}
          </div>

          {/* Signature section */}
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-3 text-sm font-semibold text-slate-700">
              חתימה דיגיטלית{' '}
              <span className="font-normal text-slate-400">(אופציונלי)</span>
            </p>
            <SignaturePad onSignatureChange={setCapturedSignature} height={130} />
            <p className="mt-2.5 text-center text-xs text-slate-400">
              אפשר לדלג — החתימה אופציונלית לפיילוט
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 px-8 py-5">
          <button
            type="button"
            onClick={handleAccept}
            disabled={!allChecked || saving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'שומר...' : 'אני מסכים/ה — כניסה למערכת'}
          </button>
          {saveError && (
            <p role="alert" data-testid="agreement-error" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-700">{saveError}</p>
          )}
          {!allChecked && (
            <p className="mt-2 text-center text-xs text-slate-400">
              יש לסמן את כל {CLAUSES.length} הסעיפים לפני הכניסה
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
