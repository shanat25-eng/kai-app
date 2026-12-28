// Reads text out of a patient file IN THE BROWSER (no upload, no AI).
// Supported: txt, docx, and PDFs that have a text layer.
// Scans / images / PDFs without text are NOT read: the caller shows "fill in manually".
// Heavy libraries are loaded only when needed.

export class NeedsManualEntry extends Error {
  constructor(reason) { super(reason); this.name = 'NeedsManualEntry' }
}

export async function extractTextLocally(blob, fileName) {
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase()
  if (ext === 'txt') return (await blob.text()).trim()
  if (ext === 'docx') {
    const mod = await import('mammoth/mammoth.browser.js')
    const mammoth = mod.default ?? mod
    const { value } = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() })
    return (value ?? '').trim()
  }
  if (ext === 'pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf')
    const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()))
    const { text } = await extractText(pdf, { mergePages: true })
    const t = (text ?? '').trim()
    if (t.length < 30) throw new NeedsManualEntry('scan')
    return t
  }
  // images, legacy .doc, anything else
  throw new NeedsManualEntry('unsupported')
}
