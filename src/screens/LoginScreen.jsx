import { useState } from 'react'
import { Eye, EyeOff, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

// An expired / already-used sign-in link comes back to the app with error details in the address.
function linkProblem() {
  const raw = `${window.location.hash} ${window.location.search}`
  if (!/error_code=|error=access_denied|otp_expired/.test(raw)) return null
  return 'הקישור פג תוקף או כבר נוצל. אפשר להקליד כאן אימייל ולקבל קוד כניסה בן 6 ספרות.'
}

export default function LoginScreen() {
  const { login, requestMagicLink, verifyEmailCode, error } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [usePassword, setUsePassword] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [linkError, setLinkError] = useState(null)
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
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
    if (res.ok) { setSent(true); setCode('') }
    else setLinkError(res.message)
  }

  async function handleCode(event) {
    event.preventDefault()
    setVerifying(true)
    setLinkError(null)
    const res = await verifyEmailCode(email, code)
    setVerifying(false)
    if (!res.ok) setLinkError(res.message) // on success the app switches screens by itself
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
          <form data-testid="link-sent" onSubmit={handleCode} className="space-y-3 text-center" noValidate>
            <Mail className="mx-auto h-8 w-8 text-brand-600" aria-hidden="true" />
            <p className="text-base font-semibold text-slate-900">שלחנו למייל קוד כניסה</p>
            <p className="text-sm text-slate-600">
              אם הכתובת רשומה אצלנו, נשלח אליה מייל עם קוד בן 6 ספרות. הקלידי אותו כאן. הקוד תקף לזמן קצר.
              אם לא הגיע, בדקי גם בתיקיית הספאם.
            </p>
            <div>
              <label htmlFor="code" className="mb-1 block text-sm font-medium text-slate-700">קוד מהמייל</label>
              <input
                id="code"
                data-testid="code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ''))}
                className={`${inputCls} text-center text-xl tracking-[0.4em]`}
              />
            </div>
            {linkError && <p role="alert" data-testid="code-error" className="text-sm text-red-600">{linkError}</p>}
            <button
              type="submit"
              data-testid="verify-code"
              disabled={verifying || code.replace(/\s+/g, '').length < 6}
              className="min-h-11 w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
            >
              {verifying ? 'בודקת…' : 'כניסה עם הקוד'}
            </button>
            <p className="text-xs text-slate-500">אפשר גם ללחוץ על הקישור שבמייל, אבל הקוד אמין יותר.</p>
            <button type="button" onClick={() => { setSent(false); setLinkError(null) }} className="min-h-10 text-sm font-medium text-brand-700 hover:underline">
              בקשת קוד חדש או כתובת אחרת
            </button>
          </form>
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
              {sending ? 'שולחת…' : 'שלחי לי קוד כניסה'}
            </button>
            <p className="text-center text-xs text-slate-500">בלי סיסמה: נשלח למייל שלך קוד כניסה בן 6 ספרות.</p>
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
              חזרה לכניסה עם קוד במייל
            </button>
          </form>
        )}

        {/* The demo entry is hidden: demo mode injected a fake user id into the real database (uuid errors, fake rows). */}
      </div>
    </div>
  )
}
