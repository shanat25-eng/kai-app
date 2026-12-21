import { Router } from 'express'
import multer from 'multer'


const router = Router()

// קבצים בזיכרון בלבד — לא נשמרים לדיסק
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
})

// Lazy-loaded so a load-time failure in a heavy dependency can never crash the whole function
// (that produced FUNCTION_INVOCATION_FAILED for every file type, even .txt).
// pdf-parse v2 exposes a PDFParse class (no callable default export like v1).
async function extractPdfText(buffer) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: new Uint8Array(buffer) })
  try {
    const result = await parser.getText()
    return (result.text ?? '').replace(/^-- \d+ of \d+ --$/gm, '')
  } finally {
    await parser.destroy().catch(() => {})
  }
}

async function extractDocxText(buffer) {
  const mod = await import('mammoth')
  const mammoth = mod.default ?? mod
  const result = await mammoth.extractRawText({ buffer })
  return result.value ?? ''
}

// OCR for scanned PDFs (no text layer): render pages to PNG, then OCR each page with the image OCR.
const OCR_MAX_PAGES = 8
async function extractPdfOcr(buffer, apiKey) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: new Uint8Array(buffer) })
  try {
    const shots = await parser.getScreenshot({ scale: 2, first: OCR_MAX_PAGES })
    const pages = shots.pages.slice(0, OCR_MAX_PAGES)
    const texts = await Promise.all(
      pages.map(async (p) => {
        const t = (await extractImageOcr(Buffer.from(p.data), 'png', apiKey)).trim()
        return t === 'NO_TEXT' ? '' : t
      }),
    )
    const out = texts.filter(Boolean).join('\n\n')
    return shots.total > OCR_MAX_PAGES ? `${out}\n\n[נקראו ${OCR_MAX_PAGES} העמודים הראשונים מתוך ${shots.total}]` : out
  } finally {
    await parser.destroy().catch(() => {})
  }
}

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
          { type: 'text', text: 'חלצי את כל הטקסט המופיע בתמונה בדיוק כפי שכתוב, כולל עברית ואנגלית. אל תוסיפי הסברים — רק הטקסט עצמו. אם אין בתמונה טקסט קריא, החזירי בדיוק: NO_TEXT' },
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
      try {
        text = await extractPdfText(buffer)
      } catch (pdfErr) {
        console.error('kai: pdf extraction failed', pdfErr)
        return res.status(422).json({ error: `לא הצלחתי לקרוא את ה-PDF (${pdfErr.message}). ייתכן שהקובץ פגום או מוגן בסיסמה.` })
      }
      if ((text?.trim().length ?? 0) < 30) {
        // No usable text layer → scanned PDF → OCR it
        if (!apiKey) {
          return res.status(503).json({ error: 'הקובץ הוא סריקה ו-OCR אינו מוגדר (חסר OPENAI_API_KEY)', scanned: true })
        }
        try {
          const ocrText = await extractPdfOcr(buffer, apiKey)
          if (ocrText.length > (text?.trim().length ?? 0)) text = ocrText
          console.log(`kai: scanned PDF OCR'd — ${text.length} chars`)
        } catch (ocrErr) {
          console.error('kai: pdf OCR failed', ocrErr)
          return res.status(422).json({ error: `הקובץ הוא סריקה וה-OCR נכשל: ${ocrErr.message}` })
        }
      }
      if (!text?.trim()) {
        return res.status(422).json({
          error: 'הקובץ הוא כנראה סריקה — אין שכבת טקסט ב-PDF. נסי להעלות תמונה (JPG/PNG) במקום, או הוסיפי תיאור ידני.',
          scanned: true,
        })
      }
    } else if (ext === 'docx' || ext === 'doc') {
      try {
        text = await extractDocxText(buffer)
      } catch (mammothErr) {
        console.error('kai-server: mammoth failed', mammothErr)
        return res.status(422).json({
          error: 'לא הצלחתי לקרוא את קובץ ה-Word. נסי להעתיק-הדביק את הטקסט ישירות בשדה למטה.',
          scanned: true,
        })
      }
    } else if (IMAGE_EXTENSIONS.has(ext)) {
      if (!apiKey) {
        return res.status(503).json({ error: 'OCR לתמונות אינו מוגדר עדיין (חסר OPENAI_API_KEY)' })
      }
      text = await extractImageOcr(buffer, ext, apiKey)
      if (text.trim() === 'NO_TEXT') text = ''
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
