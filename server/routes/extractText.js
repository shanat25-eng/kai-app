import { Router } from 'express'
import { createRequire } from 'module'
import multer from 'multer'
import mammoth from 'mammoth'

// pdf-parse הוא CJS — לא עובד עם import ישיר ב-ESM
const require = createRequire(import.meta.url)
const pdfParse = require('pdf-parse')

const router = Router()

// קבצים בזיכרון בלבד — לא נשמרים לדיסק
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
})

const SUPPORTED_EXTENSIONS = ['txt', 'pdf', 'docx', 'doc', 'jpg', 'jpeg', 'png', 'webp']
const IMAGE_EXTENSIONS  = new Set(['jpg', 'jpeg', 'png', 'webp'])
const IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

// OCR via OpenAI Vision — works for JPEG/PNG/WebP
async function extractImageOcr(buffer, ext, apiKey) {
  const mimeType = IMAGE_MIME[ext] ?? 'image/jpeg'
  const base64 = buffer.toString('base64')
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

// POST /api/extract-text
// מקבל קובץ (txt / pdf / docx / jpg / png / webp), מחזיר { text }
router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'לא הועלה קובץ' })
  }

  const ext = req.file.originalname.split('.').pop()?.toLowerCase()
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return res.status(400).json({ error: 'סוג קובץ לא נתמך. יש להעלות PDF, תמונה (JPG/PNG), txt או docx.' })
  }

  const buffer = req.file.buffer
  const apiKey = process.env.OPENAI_API_KEY

  try {
    let text = ''

    if (ext === 'txt') {
      text = buffer.toString('utf-8')
    } else if (ext === 'pdf') {
      const data = await pdfParse(buffer)
      text = data.text
      if (!text?.trim()) {
        return res.status(422).json({
          error: 'הקובץ הוא כנראה סריקה — אין שכבת טקסט ב-PDF. נסי להעלות תמונה (JPG/PNG) במקום, או הוסיפי תיאור ידני.',
          scanned: true,
        })
      }
    } else if (ext === 'docx' || ext === 'doc') {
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
    res.json({ text: trimmed })
  } catch (err) {
    console.error('kai-server: extract-text failed', err)
    res.status(502).json({ error: `חילוץ הטקסט נכשל: ${err.message}` })
  }
})

export default router
