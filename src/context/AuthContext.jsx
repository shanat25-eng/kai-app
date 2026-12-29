import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../api/supabaseClient'
import { clearAllLocalPatientData } from '../utils/localPatientName'
import { clearEncryptionKey } from '../utils/localEncryption'
import {
  getAgreement, acceptAgreement, updateSignature, updateProfileImages, AGREEMENT_VERSION,
  getDemoAgreement, acceptDemoAgreement, updateDemoSignature, clearDemoAgreement,
} from '../api/agreements'

const IDLE_TIMEOUT_MS = (Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES) || 15) * 60 * 1000
const IDLE_WARNING_MS = Math.min(60 * 1000, IDLE_TIMEOUT_MS / 4)
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel']

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // undefined = בודק session, null = לא מחובר, object = מחובר
  const [session, setSession] = useState(undefined)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [error, setError] = useState(null)
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(null)
  const [agreementAccepted, setAgreementAccepted] = useState(null) // null=checking, true/false=resolved
  const [images, setImages] = useState({ logoData: null, stampData: null }) // logo + stamp: kept in the database, never in the sign-in token
  const lastActivityRef = useRef(Date.now())

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session ?? null)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Ignore Supabase auth changes while in demo mode (demo session is local-only)
      setIsDemoMode((demo) => {
        if (!demo) {
          setSession(session ?? null)
          if (!session) setAgreementAccepted(null)
        }
        return demo
      })
    })

    return () => subscription.unsubscribe()
  }, [])

  // Check agreement whenever a session becomes active
  useEffect(() => {
    if (!session) return
    if (isDemoMode) {
      // Demo: check localStorage only — no Supabase account exists
      setAgreementAccepted(!!(getDemoAgreement()))
      return
    }
    getAgreement(session.user.id).then((row) => {
      setImages({ logoData: row?.logo_data ?? null, stampData: row?.stamp_data ?? null })
      setAgreementAccepted(!!(row && row.version === AGREEMENT_VERSION))
    })
  }, [session?.user?.id, isDemoMode])

  const isAuthenticated = !!session
  const isLoading = session === undefined

  const clinician = session
    ? {
        id: session.user.id,
        email: session.user.email,
        fullName: session.user.user_metadata?.full_name ?? session.user.email,
        displayName: session.user.user_metadata?.full_name ?? '',
        licenseNumber: session.user.user_metadata?.license_number ?? '',
        title: session.user.user_metadata?.title ?? '',
        clinicName: session.user.user_metadata?.clinic_name ?? '',
        address: session.user.user_metadata?.address ?? '',
        phone: session.user.user_metadata?.phone ?? '',
        logoData: images.logoData,
        stampData: images.stampData,
        privacyAcceptedAt: session.user.user_metadata?.privacy_accepted_at ?? null,
        role: 'קלינאית תקשורת',
        isDemo: isDemoMode,
      }
    : null

  async function updateProfile({ fullName, licenseNumber, title, clinicName, address, phone, logoData, stampData, privacyAcceptedAt }) {
    const data = {}
    if (fullName !== undefined) data.full_name = fullName.trim()
    if (licenseNumber !== undefined) data.license_number = licenseNumber.trim()
    if (title !== undefined) data.title = title.trim()
    if (clinicName !== undefined) data.clinic_name = clinicName.trim()
    if (address !== undefined) data.address = address.trim()
    if (phone !== undefined) data.phone = phone.trim()
    if (privacyAcceptedAt !== undefined) data.privacy_accepted_at = privacyAcceptedAt
    // Images go to the database table, not to user_metadata (which is copied into every request's token).
    const imgPatch = {}
    if (logoData !== undefined && logoData !== images.logoData) imgPatch.logoData = logoData
    if (stampData !== undefined && stampData !== images.stampData) imgPatch.stampData = stampData
    if (Object.keys(imgPatch).length > 0) {
      await updateProfileImages(session.user.id, imgPatch)
      setImages((prev) => ({ ...prev, ...imgPatch }))
    }
    if (Object.keys(data).length === 0) return session.user
    const { data: res, error: updErr } = await supabase.auth.updateUser({ data })
    if (updErr) throw updErr
    if (res?.user) {
      setSession((prev) => (prev ? { ...prev, user: res.user } : prev))
    }
    return res?.user
  }

  async function login(email, password) {
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setError('אימייל או סיסמה שגויים')
      return false
    }
    lastActivityRef.current = Date.now()
    return true
  }

  // One-time sign-in link by email. Only for accounts that already exist (invited by the owner):
  // shouldCreateUser:false means a stranger typing any address cannot create an account.
  // Same answer whether or not the address is registered (no account probing).
  async function requestMagicLink(email) {
    const clean = String(email || '').trim()
    if (!/^\S+@\S+\.\S+$/.test(clean)) return { ok: false, message: 'נא להקליד כתובת אימייל תקינה.' }
    const { error: err } = await supabase.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    })
    if (err) {
      const limited = err.status === 429 || /rate limit|too many|seconds/i.test(`${err.code} ${err.message}`)
      if (limited) return { ok: false, message: 'נשלחו כבר כמה בקשות. המתיני כמה דקות ובדקי גם את תיקיית הספאם.' }
      // "signups not allowed" = address not registered: do not reveal it
      if (/signups? not allowed|not found/i.test(`${err.code} ${err.message}`)) return { ok: true }
      return { ok: false, message: 'לא הצלחנו לשלוח כרגע. בדקי את החיבור ונסי שוב, או פני למנהלת.' }
    }
    return { ok: true }
  }

  // Sign in with the 6-digit code from the same email. Unlike the link, a code cannot be used up by a mail
  // program that opens links automatically in the background.
  async function verifyEmailCode(email, code) {
    const cleanEmail = String(email || '').trim()
    const token = String(code || '').replace(/\s+/g, '')
    if (!/^\d{6,10}$/.test(token)) return { ok: false, message: 'הקוד הוא מספר בן 6 ספרות, כפי שמופיע במייל.' }
    const { error: err } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type: 'email' })
    if (err) {
      const limited = err.status === 429 || /rate limit|too many/i.test(`${err.code} ${err.message}`)
      if (limited) return { ok: false, message: 'נוסו יותר מדי פעמים. המתיני כמה דקות ונסי שוב.' }
      if (/expired|invalid/i.test(`${err.code} ${err.message}`)) return { ok: false, message: 'הקוד שגוי או שפג תוקפו. אפשר לבקש קוד חדש.' }
      return { ok: false, message: 'לא הצלחנו לאמת את הקוד כרגע. בדקי את החיבור ונסי שוב.' }
    }
    lastActivityRef.current = Date.now()
    return { ok: true }
  }

  function loginDemo() {
    setError(null)
    setIsDemoMode(true)
    setSession({
      user: {
        id: 'demo',
        email: 'demo@kai.local',
        user_metadata: { full_name: 'מצב הדגמה' },
      },
    })
    lastActivityRef.current = Date.now()
  }

  const logout = useCallback(async () => {
    clearAllLocalPatientData()
    clearEncryptionKey()
    if (isDemoMode) {
      clearDemoAgreement()
      setIsDemoMode(false)
      setSession(null)
    } else {
      await supabase.auth.signOut()
    }
    setIdleSecondsLeft(null)
    setAgreementAccepted(null)
  }, [isDemoMode])

  const confirmAgreement = useCallback(async (signatureData = null) => {
    if (!session) return
    if (isDemoMode) {
      acceptDemoAgreement(signatureData)
      setAgreementAccepted(true)
      return
    }
    await acceptAgreement(session.user.id, signatureData)
    setAgreementAccepted(true)
  }, [session, isDemoMode])

  const saveSignature = useCallback(async (signatureData) => {
    if (!session) return
    if (isDemoMode) {
      updateDemoSignature(signatureData)
      return
    }
    await updateSignature(session.user.id, signatureData)
  }, [session, isDemoMode])

  const stayActive = useCallback(() => {
    lastActivityRef.current = Date.now()
    setIdleSecondsLeft(null)
  }, [])

  useEffect(() => {
    if (!isAuthenticated) return undefined
    lastActivityRef.current = Date.now()

    function onActivity() {
      lastActivityRef.current = Date.now()
    }
    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }))

    const interval = setInterval(() => {
      const idleFor = Date.now() - lastActivityRef.current
      if (idleFor >= IDLE_TIMEOUT_MS) {
        logout()
        setError('נותקת אוטומטית אחרי 15 דקות ללא פעילות. יש להתחבר מחדש.')
      } else if (idleFor >= IDLE_TIMEOUT_MS - IDLE_WARNING_MS) {
        setIdleSecondsLeft(Math.ceil((IDLE_TIMEOUT_MS - idleFor) / 1000))
      } else {
        setIdleSecondsLeft(null)
      }
    }, 1000)

    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity))
      clearInterval(interval)
    }
  }, [isAuthenticated, logout])

  if (isLoading) return null

  return (
    <AuthContext.Provider
      value={{ isAuthenticated, isDemoMode, clinician, login, requestMagicLink, verifyEmailCode, loginDemo, logout, updateProfile, error, idleSecondsLeft, stayActive, agreementAccepted, confirmAgreement, saveSignature }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
