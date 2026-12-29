// Records the clinician's acceptance of the usage agreement, on her behalf, from the server.
// Used only as a fallback when her browser cannot reach the database directly (the direct call is tried first).
// It writes with HER OWN token (not an admin key), so the database rules (RLS) apply exactly as for a direct call,
// and the row always belongs to the verified signed-in user — whatever the request body says.
import { requireAuthenticatedUser } from './_auth.js'

const MAX_SIGNATURE_CHARS = 600_000

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const user = await requireAuthenticatedUser(req, res)
  if (!user) return

  const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body ?? {})
  const version = typeof body.version === 'string' && body.version.length <= 16 ? body.version : null
  const sig = body.signatureData
  const signatureData = typeof sig === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(sig) && sig.length <= MAX_SIGNATURE_CHARS ? sig : null
  if (!version) return res.status(400).json({ error: 'גרסת הסכם לא תקינה' })

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const token = String(req.headers?.authorization || req.headers?.Authorization || '').replace(/^Bearer\s+/i, '').trim()

  try {
    const resp = await fetch(`${supabaseUrl}/rest/v1/clinician_agreements?on_conflict=clinician_id`, {
      method: 'POST',
      headers: {
        apikey: anon,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({ clinician_id: user.id, agreed_at: new Date().toISOString(), version, signature_data: signatureData }),
    })
    if (!resp.ok) {
      let detail = {}
      try { detail = await resp.json() } catch { /* not json */ }
      console.error('accept-agreement: database refused', resp.status, detail?.code)
      return res.status(502).json({ error: 'מסד הנתונים סירב לשמור את ההסכמה', code: detail?.code ?? String(resp.status), message: detail?.message })
    }
    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('accept-agreement failed:', err?.name)
    return res.status(502).json({ error: 'השרת לא הצליח להגיע למסד הנתונים' })
  }
}

function safeParse(s) { try { return JSON.parse(s) } catch { return {} } }
