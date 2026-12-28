// Strips personal identifiers from text IN THE BROWSER, right before it is sent to the AI service.
// Replaces them with neutral placeholders ([ת.ז.], [טלפון], [שם]...). The original text is never altered
// in the app or in the database — only the copy that leaves the device.
//
// HONEST LIMITS (a rule-based filter, not a guarantee):
//   • a name written in free text that is not on the local patient card and not "first name + surname"
//     from the common-names list, can pass;
//   • a birth date written without a birth label, an address without a label, a nickname, a school/clinic name,
//     a rare name, a Latin spelling of a Hebrew name can pass;
//   • audio and images are NOT covered (they are not text).
import { findIdentifyingInfo } from './privacyGuard'

const HEB = '\\u05D0-\\u05EA'
const known = new Set() // names/phrases taken from the clinician's LOCAL patient cards, this session only

export function registerKnownIdentifiers(details) {
  if (!details) return
  for (const key of ['name', 'motherName', 'fatherName']) {
    const v = String(details[key] ?? '').trim()
    if (!v) continue
    known.add(v) // the full phrase
    for (const tok of v.split(/\s+/)) if (tok.replace(/["'׳״-]/g, '').length >= 2) known.add(tok)
  }
  const addr = String(details.address ?? '').trim()
  if (addr.length >= 4) known.add(addr)
}
export function clearKnownIdentifiers() { known.clear() }

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const PHONE = /(?<!\d)(?:\+972[-\s]?|0)(?:5\d|7\d|[23489])[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g
const ID_LABELLED = /((?:ת\.?\s?ז\.?|ת"ז|תעודת\s*זהות|מספר\s*זהות)\s*[:：]?\s*)\d[\d\s-]{3,14}\d/g
const ID_NINE = /(?<!\d)\d{3}[-\s]?\d{3}[-\s]?\d{3}(?!\d)|(?<!\d)\d{8}-\d(?!\d)/g
const DIGIT_RUN = /(?<!\d)\d{7,}(?!\d)/g
const BIRTH = /((?:תאריך\s*(?:ה?לידה)|ת\.?\s?לידה|נולד[הת]?(?:\s+ב(?:תאריך)?)?|יליד[הת]?\s*ב?|ילוד[הת]?\s*ב?)[^\d\n]{0,12})(?:\d{1,2}\s*[\/.\-]\s*\d{1,2}\s*[\/.\-]\s*\d{2,4}|\d{4})/g
const ADDRESS = /((?:כתובת(?:\s*מגורים)?|מען)\s*[:：]\s*)[^\n]{2,90}/g
const NAME_LABEL = new RegExp(`(שם(?:\\s+(?:ה?(?:מטופל|נבדק|ילד|תלמיד|אם|אב)(?:ת|ה)?|מלא|פרטי|משפחה|אמא|אבא|הילד\\/ה|המטופל\\/ת))?\\s*[:：]\\s*)((?:[${HEB}A-Za-z'׳"״\\-]+[ \\t]*){1,4})`, 'g')
const NAME_STOP = new Set(['תאריך', 'ת.ז', 'תעודת', 'טלפון', 'נייד', 'כתובת', 'קופת', 'גיל', 'כיתה', 'מין', 'מספר', 'לידה'])

export function redactForAi(input) {
  let text = String(input ?? '')
  const counts = { email: 0, phone: 0, id: 0, birth: 0, address: 0, name: 0 }
  const sub = (re, repl, key) => { text = text.replace(re, (...a) => { counts[key]++; return typeof repl === 'function' ? repl(...a) : repl }) }

  sub(EMAIL, '[אימייל]', 'email')
  sub(PHONE, '[טלפון]', 'phone')
  sub(ID_LABELLED, (m, label) => `${label}[ת.ז.]`, 'id')
  sub(ID_NINE, '[ת.ז.]', 'id')
  sub(DIGIT_RUN, '[מספר]', 'id')
  sub(BIRTH, (m, label) => `${label}[תאריך לידה]`, 'birth')
  sub(ADDRESS, (m, label) => `${label}[כתובת]`, 'address')
  // names after an explicit label ("שם הנבדק: ...", "שם האם: ...")
  sub(NAME_LABEL, (m, label, words) => {
    const parts = words.trim().split(/\s+/)
    const kept = []
    for (const w of parts) { if (NAME_STOP.has(w)) break; kept.push(w) }
    if (kept.length === 0) return m
    const rest = parts.slice(kept.length).join(' ')
    return `${label}[שם]${rest ? ` ${rest}` : ' '}`
  }, 'name')

  // names known from the local patient card (with Hebrew one/two-letter prefixes: ל, ב, ה, ו, מ, ש, כ)
  const phrases = [...known].sort((a, b) => b.length - a.length)
  for (const p of phrases) {
    const re = new RegExp(`(?<![${HEB}A-Za-z])([והלבכשמ]{0,2})${esc(p)}(?![${HEB}A-Za-z])`, 'gi')
    text = text.replace(re, (m, pre) => { counts.name++; return `${pre}[שם]` })
  }
  // "first name + surname" patterns from the shared privacy guard
  for (const issue of findIdentifyingInfo(text)) {
    if (issue.level === 'warn' && issue.match && text.includes(issue.match)) {
      text = text.split(issue.match).join('[שם]'); counts.name++
    }
  }
  return { text, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) }
}

/** Redacts every string inside a JSON-able payload (objects/arrays/strings). Keys in `skip` are left alone. */
export function redactDeep(value, skip = new Set(['documentType', 'helpType', 'seriesAudience'])) {
  if (typeof value === 'string') return redactForAi(value).text
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, skip))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, skip.has(k) ? v : redactDeep(v, skip)]))
  }
  return value
}
