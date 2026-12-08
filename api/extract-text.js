import { createRequire } from 'module'
import { requireAuthenticatedUser } from './_auth.js'

export const config = {
  api: {
    bodyParser: false,
  },
}

// pdf-parse הוא CJS — לא עובד עם import ישיר ב-ESM
const require = createRequire(import.meta.url)
const pdfParse = require('pdf-parse')

const SUPPORTED_EXTENSIONS = ['txt', 'pdf', 'docx', 'doc']

async function readRawBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const authUser = await requireAuthenticatedUser(req, res)
  if (!authUser) return

  let file
  try {
    const rawBuf = await readRawBody(req)
    const contentType = req.headers['content-type'] || ''
    const form = await new Response(rawBuf, {
      headers: { 'content-type': contentType },
    }).formData()
    file = form.get('file')
  } catch (err) {
    console.error('kai-api: multipart parse failed in extract-text', err)
    return res.status(400).json({ error: 'שגיאה בקריאת הקובץ' })
  }

  if (!file || typeof file === 'string') {
    return res.status(400).json({ error: 'לא הועלה קובץ' })
  }

  const ext = (file.name || '').split('.').pop()?.toLowerCase()
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return res.status(400).json({ error: 'סוג קובץ לא נתמך. יש להעלות קובץ txt, pdf או docx.' })
  }

  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  if (buffer.length > 10 * 1024 * 1024) {
    return res.status(413).json({ error: 'הקובץ גדול מדי. הגודל המקסימלי הוא 10MB.' })
  }

  try {
    let text = ''

    if (ext === 'txt') {
      text = buffer.toString('utf-8')
    } else if (ext === 'pdf') {
      const data = await pdfParse(buffer)
      text = data.text
    } else if (ext === 'docx' || ext === 'doc') {
      // mammoth — ESM תקין
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer })
      text = result.value
    }

    const trimmed = text?.trim()
    if (!trimmed) {
      return res.status(422).json({ error: 'הקובץ ריק — לא נמצא טקסט לחלץ.' })
    }

    return res.status(200).json({ text: trimmed })
  } catch (err) {
    console.error('kai-api: extract-text failed', err)
    return res.status(502).json({ error: `חילוץ הטקסט נכשל: ${err.message}` })
  }
}
