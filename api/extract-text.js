import { requireAuthenticatedUser } from './_auth.js'

export const config = {
  api: {
    bodyParser: false,
  },
  maxDuration: 60, // OCR of scanned PDFs can take longer than the 10s default
}


// Lazy-loaded so a load-time failure in a heavy dependency can never crash the whole function.
// unpdf = pdf.js bundled for serverless: no canvas / DOMMatrix / native modules needed
// (pdf-parse v2 died on Vercel with "DOMMatrix is not defined").
async function extractPdfText(buffer) {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(buffer))
  const { text } = await extractText(pdf, { mergePages: true })
  return (text ?? '').trim()
}

async function extractDocxText(buffer) {
  const mod = await import('mammoth')
  const mammoth = mod.default ?? mod
  const result = await mammoth.extractRawText({ buffer })
  return result.value ?? ''
}

// OCR for scanned PDFs (no text layer). OpenAI reads the PDF's page images directly —
// no local rendering, so nothing here depends on canvas/DOMMatrix. gpt-4o is clearly more
// accurate on Hebrew than the mini model, which matters for clinical text.
const OCR_NOTE = '[הטקסט חולץ מסריקה באמצעות OCR — ייתכנו שגיאות זיהוי, במיוחד בספרות, תאריכים ושמות]\n'
async function extractPdfOcr(buffer, apiKey) {
  const base64 = Buffer.from(buffer).toString('base64')
  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(55000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'gpt-4o',
      max_tokens: 8000,
      temperature: 0,
      messages: [{
        role: 'user',
        content: [
          { type: 'file', file: { filename: 'document.pdf', file_data: `data:application/pdf;base64,${base64}` } },
          { type: 'text', text: 'This PDF is a scan (images of pages). Transcribe ALL the text you see on ALL the page images, exactly as written (Hebrew and English, keep dates and numbers exactly). Output only the transcription, no commentary. If you truly see no readable text, output exactly: NO_TEXT' },
        ],
      }],
    }),
  })
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(`OCR נכשל: ${resp.status} ${errText.slice(0, 120)}`)
  }
  const data = await resp.json()
  const out = (data.choices?.[0]?.message?.content ?? '').trim()
  return out === 'NO_TEXT' || out.includes('NO_TEXT') ? '' : out
}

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
    console.error('kai-api: multipart parse failed in extract-text', err?.name)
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
      try {
        text = await extractPdfText(buffer)
      } catch (pdfErr) {
        console.error('kai: pdf extraction failed', pdfErr?.name)
        return res.status(422).json({ error: `לא הצלחתי לקרוא את ה-PDF (${pdfErr.message}). ייתכן שהקובץ פגום או מוגן בסיסמה.` })
      }
      if ((text?.trim().length ?? 0) < 30) {
        // No usable text layer → scanned PDF → OCR it
        if (!apiKey) {
          return res.status(503).json({ error: 'הקובץ הוא סריקה ו-OCR אינו מוגדר (חסר OPENAI_API_KEY)', scanned: true })
        }
        try {
          const ocrText = await extractPdfOcr(buffer, apiKey)
          if (ocrText.length > (text?.trim().length ?? 0)) text = OCR_NOTE + ocrText
          console.log(`kai: scanned PDF OCR'd — ${text.length} chars`)
        } catch (ocrErr) {
          console.error('kai: pdf OCR failed', ocrErr?.name)
          // A short but real text layer is still better than nothing — only fail when there is no text at all
          if (text?.trim()) return res.status(200).json({ text: text.trim() })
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
        console.error('kai-api: mammoth failed', mammothErr?.name)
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

    return res.status(200).json({ text: trimmed })
  } catch (err) {
    console.error('kai-api: extract-text failed', err?.name)
    return res.status(502).json({ error: `חילוץ הטקסט נכשל: ${err.message}` })
  }
}
