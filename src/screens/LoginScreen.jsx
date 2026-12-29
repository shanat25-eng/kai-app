import { useState } from 'react'
import { Eye, EyeOff, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

// An expired / already-used sign-in link comes back to the app with error details in the address.
function linkProblem() {
  const raw = `${window.location.hash} ${window.location.search}`
  if (!/error_code=|error=access_denied|otp_expired/.test(raw)) return null
  return 'הקישור פג תוקף או כבר נוצל. אפשר לבקש קישור חדש כאן למטה.'
}

export default function LoginScreen() {
  const { login, requestMagicLink, loginDemo, error } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [usePassword, setUsePassword] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [linkError, setLinkError] = useState(null)
  const [expiredNote] = useState(linkProblem)

  async function handleSubmit(event) {
    event.preventDefault()
    await login(email, password)
  }

  async function handleLink(event) {
    event.preventDefault()
    setSending(true)
    setLinkError(null)
    const res = await requestMagicLink(email)
    setSending(false)
    if (res.ok) setSent(true)
    else setLinkError(res.message)
  }

  const inputCls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500'

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 font-sans">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-7 text-center">
          <img src="/logo.png" alt="K.ai" className="mx-auto mb-4 h-32 w-auto" />
          <h1 className="text-2xl font-extrabold text-[#1E4D46]">כניסה למערכת</h1>
          <p className="mt-1.5 text-sm text-slate-500">המערכת לניהול ותמלול דוחות לקלינאיות תקשורת</p>
        </div>

        {expiredNote && !sent && (
          <p data-testid="link-expired" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{expiredNote}</p>
        )}

        {sent ? (
          <div data-testid="link-sent" className="space-y-3 text-center">
            <Mail className="mx-auto h-8 w-8 text-brand-600" aria-hidden="true" />
            <p className="text-base font-semibold text-slate-900">שלחנו קישור כניסה למייל</p>
            <p className="text-sm text-slate-600">
              אם הכתובת רשומה אצלנו, הקישור בדרך. לחצי עליו כדי להיכנס. הוא תקף לזמן קצר ולשימוש אחד.
              אם לא הגיע, בדקי גם בתיקיית הספאם.
            </p>
            <button type="button" onClick={() => setSent(false)} className="min-h-10 text-sm font-medium text-brand-700 hover:underline">
              שליחה מחדש או כתובת אחרת
            </button>
          </div>
        ) : !usePassword ? (
          <form onSubmit={handleLink} className="space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">אימייל</label>
              <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} required />
            </div>
            {linkError && <p role="alert" className="text-sm text-red-600">{linkError}</p>}
            <button
              type="submit"
              data-testid="send-link"
              disabled={sending}
              className="min-h-11 w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {sending ? 'שולחת…' : 'שלחי לי קישור כניסה'}
            </button>
            <p className="text-center text-xs text-slate-500">בלי סיסמה: נשלח למייל שלך קישור שמכניס אותך למערכת.</p>
            <button type="button" data-testid="use-password" onClick={() => setUsePassword(true)} className="block w-full min-h-10 text-center text-xs text-slate-500 hover:underline">
              יש לי סיסמה קיימת
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">אימייל</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">סיסמה</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="submit" className="min-h-11 w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700">
              כניסה
            </button>
            <button type="button" onClick={() => setUsePassword(false)} className="block w-full min-h-10 text-center text-xs text-slate-500 hover:underline">
              חזרה לכניסה עם קישור במייל
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-5 text-center">
          <p className="mb-3 text-xs text-slate-400">רוצה להתרשם קודם?</p>
          <button
            type="button"
            onClick={loginDemo}
            className="w-full rounded-lg border border-[#1E4D46] px-4 py-2 text-sm font-semibold text-[#1E4D46] transition-colors hover:bg-[#1E4D46] hover:text-white"
          >
            כניסה לדמו
          </button>
        </div>
      </div>
    </div>
  )
}
