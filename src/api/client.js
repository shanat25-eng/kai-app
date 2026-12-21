// שכבת תקשורת מול ה-Backend — מצרפת אוטומטית את ה-Access Token של המשתמשת המחוברת
// כדי שרק קלינאית מחוברת תוכל להפעיל את שירותי ה-AI.
import { supabase } from './supabaseClient'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'
const REQUEST_TIMEOUT_MS = 90_000 // no spinner may run forever

function timeoutSignal(extra) {
  const t = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  return extra && AbortSignal.any ? AbortSignal.any([t, extra]) : t
}

function networkError(url, err) {
  console.error(`kai: network error → ${url}`, err)
  if (err?.name === 'TimeoutError') {
    return new Error('השרת לא הגיב בזמן (יותר מ-90 שניות). נסי שוב; אם זה חוזר — פני לתמיכה.')
  }
  return new Error(`שגיאת רשת (${err.message}) — השרת לא זמין. בדקי חיבור אינטרנט.`)
}

async function getAuthHeaders() {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// On 401: try refreshing the session once and retry the request with the new token.
async function tryRefresh() {
  const { error } = await supabase.auth.refreshSession()
  return !error
}

export async function apiRequest(path, options = {}) {
  const url = `${BASE_URL}${path}`

  async function attempt(isRetry = false) {
    const authHeaders = await getAuthHeaders()
    let response
    try {
      response = await fetch(url, {
        ...options,
        signal: timeoutSignal(options.signal),
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          ...options.headers,
        },
      })
    } catch (networkErr) {
      throw networkError(url, networkErr)
    }

    if (response.status === 401 && !isRetry) {
      const refreshed = await tryRefresh()
      if (refreshed) return attempt(true)
    }

    if (!response.ok) {
      let body = ''
      try { body = await response.text() } catch {}
      console.error(`kai: API ${response.status} → ${url}`, body)
      const err = new Error(`שגיאת שרת ${response.status} (${url}): ${body || response.statusText}`)
      err.status = response.status
      throw err
    }

    return response.json()
  }

  return attempt()
}

export async function apiUpload(path, formData) {
  const url = `${BASE_URL}${path}`

  async function attempt(isRetry = false) {
    const authHeaders = await getAuthHeaders()
    let response
    try {
      response = await fetch(url, {
        method: 'POST',
        signal: timeoutSignal(),
        headers: authHeaders,
        body: formData,
      })
    } catch (networkErr) {
      throw networkError(url, networkErr)
    }

    if (response.status === 401 && !isRetry) {
      const refreshed = await tryRefresh()
      if (refreshed) return attempt(true)
    }

    if (!response.ok) {
      let body = ''
      try { body = await response.text() } catch {}
      console.error(`kai: API ${response.status} → ${url}`, body)
      const err = new Error(`שגיאת שרת ${response.status}: ${body || response.statusText}`)
      err.status = response.status
      throw err
    }

    return response.json()
  }

  return attempt()
}
