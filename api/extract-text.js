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

const SUPPORTED_EXTENSIONS = ['txt', 'pdf', 'docx', 'doc', 'jpg', 'jpeg', 'png', 'webp']
const IMAGE_EXTENSIONS  = new Set(['jpg', 'jpeg', 'png', 'webp'])
const IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

async function readRawBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

// OCR via OpenAI Vision — works for JPEG/PNG/WebP
async function extractImageOcr(buffer, ext, apiKey) {
  const mimeType = IMAGE_MIME[ext] ?? 'image/jpeg'
  const base64 = Buffer.from(buffer).toString('base64')
  const dataUrl = `data:${mimeType};base64,${base64}`

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      max_tokens: 4000,
      messages: [{
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
          { type: 'text', text: 'חלצי את כל הטקסט המופיע בתמונה בדיוק כפי שכתוב, כולל עברית ואנגלית. אל תוסיפי הסברים — רק הטקסט עצמו.' },
        ],
      }],
    }),
  })

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(`OCR נכשל: ${resp.status} ${errText.slice(0, 100)}`)
  }
  const data = await resp.json()
  return data.choices?.[0]?.message?.content ?? ''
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
    return res.status(400).json({ error: 'סוג קובץ לא נתמך. יש להעלות PDF, תמונה (JPG/PNG), txt או docx.' })
  }

  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  if (buffer.length > 10 * 1024 * 1024) {
    return res.status(413).json({ error: 'הקובץ גדול מדי. הגודל המקסימלי הוא 10MB.' })
  }

  const apiKey = process.env.OPENAI_API_KEY

  try {
    let text = ''

    if (ext === 'txt') {
      text = buffer.toString('utf-8')
    } else if (ext === 'pdf') {
      const data = await pdfParse(buffer)
      text = data.text
      if (!text?.trim()) {
        // Scanned PDF — no text layer. Rendering to image requires native deps not available here.
        return res.status(422).json({
          error: 'הקובץ הוא כנראה סריקה — אין שכבת טקסט ב-PDF. נסי להעלות תמונה (JPG/PNG) במקום, או הוסיפי תיאור ידני.',
          scanned: true,
        })
      }
    } else if (ext === 'docx' || ext === 'doc') {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer })
      text = result.value
    } else if (IMAGE_EXTENSIONS.has(ext)) {
      if (!apiKey) {
        return res.status(503).json({ error: 'OCR לתמונות אינו מוגדר עדיין (חסר OPENAI_API_KEY)' })
      }
      text = await extractImageOcr(buffer, ext, apiKey)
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
