// Reads patient header details (name, ID, birth date, health fund, parents, phone, address)
// from document text — ENTIRELY IN THE BROWSER, with fixed rules. No AI, no network.
// Only values that sit next to an explicit Hebrew label are taken; nothing is guessed.
// The clinician always confirms the result on screen before anything is used.

const HEB = '\\u0590-\\u05FF'
const COLON = '\\s*[:：]\\s*'
const STOP = new Set([
  'תאריך', 'ת.ז', 'ת.ז.', 'ת"ז', 'תעודת', 'מספר', 'טלפון', 'נייד', 'כתובת', 'קופת', 'קופה', 'גיל', 'כיתה',
  'מין', 'שם', 'לידה', 'נולד', 'נולדה', 'ID', 'עיר', 'יישוב', 'אבחנה', 'אבחון', 'מסגרת', 'גן',
])

// Israeli ID check digit. Flags typing/OCR mistakes; never "fixes" a number.
export function isValidIsraeliId(id) {
  const s = String(id ?? '').replace(/\D/g, '')
  if (s.length < 5 || s.length > 9) return false
  const p = s.padStart(9, '0')
  let sum = 0
  for (let i = 0; i < 9; i++) {
    let n = Number(p[i]) * ((i % 2) + 1)
    if (n > 9) n -= 9
    sum += n
  }
  return sum % 10 === 0
}

function plausibleDate(d, m, y) {
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && dt <= new Date() && y > 1990
}

// First up to 4 name-like words after a label, cut at the first stop word / digit / punctuation.
function takeNameWords(after) {
  const words = after.split(/\s+/).filter(Boolean)
  const out = []
  for (const w of words) {
    const clean = w.replace(/[,;|()]+$/g, '')
    if (!new RegExp(`^[${HEB}A-Za-z'׳"״\\-]{2,}$`).test(clean)) break
    if (STOP.has(clean)) break
    out.push(clean)
    if (/[,;|()]$/.test(w) || out.length >= 4) break
  }
  return out.join(' ')
}

function ev(m) {
  return m.replace(/\s+/g, ' ').trim().split(' ').slice(0, 12).join(' ')
}

function findAll(text, re) { return [...text.matchAll(re)] }

function candidatesFor(text) {
  const c = { name: [], idNumber: [], birthDate: [], healthFund: [], motherName: [], fatherName: [], phone: [], address: [], city: [] }

  // --- names (never "שם האם/האב" for the patient: the label group below does not allow it)
  const nameLabel = new RegExp(`שם(?:\\s+(?:ה?(?:מטופל|נבדק|ילד|תלמיד)(?:ת|ה)?|מלא|הילד\\/ה|המטופל\\/ת))?${COLON}([^\\n]{0,80})`, 'g')
  for (const m of findAll(text, nameLabel)) {
    const v = takeNameWords(m[1])
    if (v.split(' ').length >= 2) c.name.push({ value: v, evidence: ev(m[0]) })
  }
  const first = text.match(new RegExp(`שם\\s*פרטי${COLON}([^\\n]{0,40})`))
  const fam = text.match(new RegExp(`שם\\s*משפחה${COLON}([^\\n]{0,40})`))
  if (first && fam) {
    const f = takeNameWords(first[1]).split(' ')[0]
    const l = takeNameWords(fam[1]).split(' ')[0]
    if (f && l) c.name.push({ value: `${f} ${l}`, evidence: ev(`${first[0]} ${fam[0]}`) })
  }
  for (const [key, who] of [['motherName', '(?:ה?אם|אמא)'], ['fatherName', '(?:ה?אב|אבא)']]) {
    for (const m of findAll(text, new RegExp(`שם\\s*${who}${COLON}([^\\n]{0,80})`, 'g'))) {
      const v = takeNameWords(m[1])
      if (v) c[key].push({ value: v, evidence: ev(m[0]) })
    }
  }

  // --- ID (labelled only; an unlabelled number is used only when exactly one valid one exists)
  const idLabel = /(?:ת\.?\s?ז\.?|ת"ז|תעודת\s*זהות|מספר\s*זהות)\s*[:：]?\s*(\d[\d\s-]{3,14}\d)/g
  for (const m of findAll(text, idLabel)) {
    const digits = m[1].replace(/\D/g, '')
    if (digits.length >= 5 && digits.length <= 9) c.idNumber.push({ value: digits, evidence: ev(m[0]) })
  }
  if (c.idNumber.length === 0) {
    const loose = [...new Set(findAll(text, /(?<!\d)\d{9}(?!\d)/g).map((m) => m[0]).filter(isValidIsraeliId))]
    if (loose.length === 1) c.idNumber.push({ value: loose[0], evidence: 'מספר בן 9 ספרות עם ספרת ביקורת תקינה (ללא תווית)' })
  }

  // --- birth date (needs a birth label)
  const birth = /(?:תאריך\s*(?:ה?לידה)|ת\.?\s?לידה|נולד[הת]?(?:\s+ב(?:תאריך)?)?|יליד[הת]?\s*ב?|ילוד[הת]?\s*ב?)\s*[:：]?\s*(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2,4})/g
  for (const m of findAll(text, birth)) {
    const d = Number(m[1]); const mo = Number(m[2]); let y = Number(m[3])
    if (y < 100) y += y <= new Date().getFullYear() % 100 ? 2000 : 1900
    c.birthDate.push({ value: `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y}`, evidence: ev(m[0]) })
  }

  // --- health fund (only next to "קופת חולים" / "חבר")
  const fund = /(?:קופ(?:ת|ה)(?:\s*חולים)?\s*[:：\-]?\s*|חבר(?:\/ת|ה)?\s*(?:ב)?(?:קופת\s*חולים\s*)?)(כללית|מכבי|מאוחדת|לאומית)/g
  for (const m of findAll(text, fund)) c.healthFund.push({ value: m[1], evidence: ev(m[0]) })

  // --- phone (labelled)
  const phone = /(?:טלפון|נייד|פלאפון|סלולרי|טל\.?)(?:\s*(?:ההורה|האם|האב|בבית|נוסף))?\s*[:：]?\s*((?:\+972[-\s]?|0)\d{1,2}[-\s]?\d{3}[-\s]?\d{4})/g
  for (const m of findAll(text, phone)) c.phone.push({ value: m[1].replace(/\s+/g, ''), evidence: ev(m[0]) })

  // --- address (labelled with a colon)
  for (const m of findAll(text, new RegExp(`(?:כתובת(?:\\s*מגורים)?|מען)${COLON}([^\\n]{3,90})`, 'g'))) {
    const cut = m[1].split(/\s{3,}|\s(?=(?:טלפון|נייד|ת\.?ז|תעודת|תאריך|קופת|גיל)\b)/)[0].trim()
    if (cut.length >= 3) c.address.push({ value: cut, evidence: ev(m[0]) })
  }
  for (const m of findAll(text, new RegExp(`(?:עיר|יישוב|ישוב)(?:\\s*מגורים)?${COLON}([^\\n]{0,40})`, 'g'))) {
    const v = takeNameWords(m[1]).split(' ').slice(0, 3).join(' ')
    if (v) c.city.push({ value: v, evidence: ev(m[0]) })
  }
  return c
}

/**
 * @param {{label:string,text:string}[]} sources
 * @returns the same shape the old AI route returned:
 *   { name:{value,evidence}, idNumber:{value,evidence,valid}, birthDate:{...,valid}, healthFund, motherName, fatherName, phone, address, conflict }
 */
export function extractDetailsLocally(sources) {
  const keys = ['name', 'idNumber', 'birthDate', 'healthFund', 'motherName', 'fatherName', 'phone', 'address', 'city']
  const tally = Object.fromEntries(keys.map((k) => [k, new Map()]))
  for (const s of sources) {
    const cands = candidatesFor(s.text ?? '')
    for (const k of keys) {
      for (const cand of cands[k]) {
        // the same value read in a shorter/longer form (e.g. a cut-off address) counts as one candidate: keep the longer
        let key = cand.value
        for (const existing of tally[k].keys()) {
          if (existing === key) break
          if (existing.startsWith(key)) { key = existing; break }
          if (key.startsWith(existing) && k !== 'idNumber') {
            const old = tally[k].get(existing); tally[k].delete(existing); tally[k].set(key, old); break
          }
        }
        const prev = tally[k].get(key) ?? { n: 0, evidence: `${s.label}: ${cand.evidence}` }
        prev.n += 1
        tally[k].set(key, prev)
      }
    }
  }
  const out = {}
  const conflicts = []
  for (const k of keys) {
    const ranked = [...tally[k].entries()].sort((a, b) => b[1].n - a[1].n)
    out[k] = ranked.length ? { value: ranked[0][0], evidence: ranked[0][1].evidence } : { value: '', evidence: '' }
    if (ranked.length > 1) conflicts.push(`${k === 'name' ? 'שם' : k === 'idNumber' ? 'ת.ז.' : k === 'birthDate' ? 'תאריך לידה' : k === 'phone' ? 'טלפון' : k === 'address' ? 'כתובת' : k === 'healthFund' ? 'קופה' : 'הורים'}: ${ranked.map((r) => r[0]).join(' / ')}`)
  }
  out.idNumber.valid = out.idNumber.value ? isValidIsraeliId(out.idNumber.value) : null
  const bm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(out.birthDate.value)
  out.birthDate.valid = bm ? plausibleDate(Number(bm[1]), Number(bm[2]), Number(bm[3])) : (out.birthDate.value ? false : null)
  out.conflict = conflicts.join(' · ')
  return out
}
