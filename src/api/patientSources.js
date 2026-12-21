// Gathers EVERYTHING we know about a patient into one ordered, size-budgeted source text:
//   • session Step-1 notes (sessions.source_text)
//   • previous reports / summaries (documents)
//   • uploaded Patient Documents (files → text extracted via /extract-text)
// Used by report generation and by Angel Help so both read the same material.
import { listSessionsByPatient } from './sessions'
import { getPatientFileBlob } from './patientFiles'
import { apiUpload } from './client'
import { DOCUMENT_TYPE, DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import { formatDate } from '../utils/formatDate'

// ~120k chars ≈ 40-60k tokens of Hebrew — comfortably inside gpt-4o-mini's context.
export const SOURCE_CHAR_BUDGET = 120_000
// Vercel serverless functions reject request bodies above 4.5MB.
const MAX_EXTRACT_BYTES = 4.4 * 1024 * 1024

const fileTextCache = new Map() // fileId → extracted text (session-lifetime)

async function extractFileText(f) {
  if (fileTextCache.has(f.id)) return fileTextCache.get(f.id)
  const ext = f.filePath.split('.').pop()?.toLowerCase()
  const blob = await getPatientFileBlob(f.filePath, f.fileName)
  if (blob.size > MAX_EXTRACT_BYTES) {
    throw new Error(`הקובץ גדול מדי לקריאה אוטומטית (${(blob.size / 1048576).toFixed(1)}MB, מקסימום 4.4MB). כווצי אותו או פצלי לשני קבצים.`)
  }
  const fd = new FormData()
  fd.append('file', blob, `document.${ext}`)
  const { text } = await apiUpload('/extract-text', fd)
  if (!text) throw new Error('לא נמצא טקסט בקובץ')
  fileTextCache.set(f.id, text)
  return text
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

/**
 * Splits the budget fairly so EVERY source keeps a share (short ones stay whole,
 * long ones are trimmed) — no single big file may crowd the others out.
 */
export function fitSourcesToBudget(sources, budget = SOURCE_CHAR_BUDGET) {
  const total = sources.reduce((n, s) => n + s.text.length, 0)
  if (total <= budget) return sources
  const alloc = new Array(sources.length).fill(0)
  let remaining = budget
  let open = sources.map((_, i) => i)
  while (open.length > 0 && remaining > 0) {
    const share = Math.floor(remaining / open.length)
    const stillOpen = []
    for (const i of open) {
      const need = sources[i].text.length - alloc[i]
      if (need <= share) {
        alloc[i] += need
        remaining -= need
      } else {
        stillOpen.push(i)
      }
    }
    if (stillOpen.length === open.length) {
      for (const i of stillOpen) alloc[i] += share
      break
    }
    open = stillOpen
  }
  return sources.map((s, i) =>
    alloc[i] >= s.text.length ? s : { ...s, text: s.text.slice(0, alloc[i]) + '\n[... קוצר בגלל אורך]', truncated: true },
  )
}

export function formatSources(sources) {
  return sources
    .map((s, i) => `--- מקור ${i + 1}/${sources.length}: ${s.label} (${formatDate(s.date)}) ---\n${s.text}`)
    .join('\n\n')
}

/**
 * @param {object} p
 * @param {string} p.patientId
 * @param {Array}  p.docs            clinical documents already loaded (listDocumentsByPatient)
 * @param {Array}  p.files           patient files already loaded (listPatientFiles)
 * @param {Set<string>|null} p.selectedIds  ids of docs/files to include; null = all. Sessions are always included.
 * @param {string} [p.excludeDocId]  e.g. the report being edited
 * @returns {Promise<{sources, failed:{name,reason}[], scanned:string[], counts:object}>}
 */
export async function gatherPatientSources({ patientId, docs = [], files = [], selectedIds = null, excludeDocId = null }) {
  const sources = []
  const failed = []
  const scanned = []
  const inc = (id) => !selectedIds || selectedIds.has(id)

  // 1. sessions (always)
  const sessions = await listSessionsByPatient(patientId)
  const emptySessionIds = new Set()
  for (const s of sessions) {
    if (s.sourceText?.trim()) {
      sources.push({ kind: 'session', label: 'הערות מפגש (שלב 1)', date: s.sessionDate ?? s.createdAt, text: s.sourceText.trim() })
    } else {
      emptySessionIds.add(s.id)
    }
  }

  // 2. previous reports / summaries
  for (const d of docs) {
    if (d.id === excludeDocId || !inc(d.id)) continue
    const text = (d.finalText || d.generatedText || '').trim()
    if (!text) continue
    // A session summary duplicates its own raw notes — only use it when the raw notes are missing
    if (d.documentType === DOCUMENT_TYPE.SESSION_SUMMARY && d.sessionId && !emptySessionIds.has(d.sessionId)) continue
    const label = DOCUMENT_TYPE_CONFIG[d.documentType]?.label ?? d.documentType
    sources.push({ kind: 'document', label: `מסמך קודם: ${label}`, date: d.createdAt, text })
  }

  // 3. uploaded Patient Documents (extract in parallel, 3 at a time)
  const chosenFiles = files.filter((f) => inc(f.id))
  await mapLimit(chosenFiles, 3, async (f) => {
    try {
      const text = await extractFileText(f)
      sources.push({ kind: 'file', label: `קובץ בתיק: ${f.fileName}${f.category ? ` [${f.category}]` : ''}`, date: f.uploadedAt, text: text.trim() })
    } catch (err) {
      console.error('kai: file extraction failed', f.fileName, err.message)
      if (err.message?.includes('סריקה') || err.message?.includes('scanned')) scanned.push(f.fileName)
      else failed.push({ name: f.fileName, reason: err.message })
    }
  })

  sources.sort((a, b) => new Date(a.date ?? 0) - new Date(b.date ?? 0))
  const counts = {
    sessions: sources.filter((s) => s.kind === 'session').length,
    documents: sources.filter((s) => s.kind === 'document').length,
    files: sources.filter((s) => s.kind === 'file').length,
  }
  const chars = sources.reduce((n, s) => n + s.text.length, 0)
  console.log(`kai: patient sources — sessions=${counts.sessions} documents=${counts.documents} files=${counts.files} chars=${chars} failed=${failed.length} scanned=${scanned.length}`)
  return { sources, failed, scanned, counts }
}
