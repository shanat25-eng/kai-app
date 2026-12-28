import { requireAuthenticatedUser } from './_auth.js'
import { extractPatientDetails } from '../server/lib/patientDetails.js'

// POST { text } → demographics found in the clinician's documents. Nothing is stored server-side.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const authUser = await requireAuthenticatedUser(req, res)
  if (!authUser) return

  const { text } = req.body ?? {}
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text is required' })

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured' })

  try {
    return res.status(200).json(await extractPatientDetails(text, apiKey))
  } catch (err) {
    console.error('kai-api: extract-patient-details failed', err?.name)
    return res.status(502).json({ error: `חילוץ הפרטים נכשל: ${err.message}` })
  }
}
