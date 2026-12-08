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

const SUPPORTED_TYPES = {
  'text/plain': extractTxt,
  'application/pdf': extractPdf,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractDocx,
  'application/msword': extractDocx,
}

const SUPPORTED_EXTENSIONS = ['txt', 'pdf', 'docx', 'doc']

// POST /api/extract-text
// מקבל קובץ (txt / pdf / docx), מחזיר { text }
router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'לא הועלה קובץ' })
  }

  const ext = req.file.originalname.split('.').pop()?.toLowerCase()
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return res.status(400).json({ error: 'סוג קובץ לא נתמך. יש להעלות קובץ txt, pdf או docx.' })
  }

  // mime-type מה-browser לא תמיד אמין — נסה לפי סיומת
  let extractFn = SUPPORTED_TYPES[req.file.mimetype]
  if (!extractFn) {
    if (ext === 'txt') extractFn = extractTxt
    else if (ext === 'pdf') extractFn = extractPdf
    else if (ext === 'docx' || ext === 'doc') extractFn = extractDocx
  }

  if (!extractFn) {
    return res.status(400).json({ error: 'לא ניתן לחלץ טקסט מסוג קובץ זה.' })
  }

  try {
    const text = await extractFn(req.file.buffer)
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

async function extractTxt(buffer) {
  return buffer.toString('utf-8')
}

async function extractPdf(buffer) {
  const data = await pdfParse(buffer)
  return data.text
}

async function extractDocx(buffer) {
  const result = await mammoth.extractRawText({ buffer })
  return result.value
}

export default router
