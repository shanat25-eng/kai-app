import { Router } from 'express'
import { extractPatientDetails } from '../lib/patientDetails.js'

const router = Router()

// POST /api/extract-patient-details  { text } → demographics found in the documents (not stored)
router.post('/', async (req, res) => {
  const { text } = req.body ?? {}
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text is required' })
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured' })
  try {
    res.json(await extractPatientDetails(text, apiKey))
  } catch (err) {
    console.error('kai-server: extract-patient-details failed', err?.name)
    res.status(502).json({ error: `חילוץ הפרטים נכשל: ${err.message}` })
  }
})

export default router
