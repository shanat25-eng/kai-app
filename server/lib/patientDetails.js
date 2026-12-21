// Patient-demographics extraction from the clinician's own documents, ON DEMAND.
// Nothing is stored — the result goes back to the browser, which shows it for approval.

const SYSTEM = `You extract patient demographic details from Hebrew clinical documents (reports to health funds, summaries from previous clinicians, follow-up notes). Return ONLY valid JSON.
Rules:
- Extract ONLY what is explicitly written. Never guess, never infer, never compute. If a value is not written, use an empty string.
- If several documents give different values for the same field, return the value that appears most often and set "conflict" to a short Hebrew note describing the disagreement.
- "evidence" must be a SHORT verbatim quote (max 12 words) from the source that contains the value, plus the source number, e.g. "מקור 3: ת.ז. 123456782".`

const PROMPT = (text) => `From the documents below extract these fields about the PATIENT (the child/patient being treated, not the clinician).
Return exactly this JSON:
{
  "name":       { "value": "full patient name", "evidence": "" },
  "idNumber":   { "value": "9 digits only, no spaces or dashes", "evidence": "" },
  "birthDate":  { "value": "DD/MM/YYYY", "evidence": "" },
  "healthFund": { "value": "one of: כללית, מכבי, מאוחדת, לאומית, or empty", "evidence": "" },
  "motherName": { "value": "", "evidence": "" },
  "fatherName": { "value": "", "evidence": "" },
  "phone":      { "value": "phone number as written, digits and dashes only", "evidence": "" },
  "address":    { "value": "street, house number, city as written", "evidence": "" },
  "conflict": ""
}

Documents:
${text}`

// Israeli ID check digit (Luhn-style). Used to flag OCR/typing mistakes — never to "fix" the number.
export function isValidIsraeliId(id) {
  const s = String(id ?? '').replace(/\D/g, '')
  if (s.length < 5 || s.length > 9) return false
  const padded = s.padStart(9, '0')
  let sum = 0
  for (let i = 0; i < 9; i++) {
    let n = Number(padded[i]) * ((i % 2) + 1)
    if (n > 9) n -= 9
    sum += n
  }
  return sum % 10 === 0
}

function isPlausibleDate(ddmmyyyy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy ?? '')
  if (!m) return false
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(y, mo - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && dt <= new Date() && y > 1990
}

const field = (f) => ({ value: String(f?.value ?? '').trim(), evidence: String(f?.evidence ?? '').trim() })

export async function extractPatientDetails(text, apiKey) {
  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(50000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'gpt-4o',
      temperature: 0,
      max_tokens: 700,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: PROMPT(text.slice(0, 90000)) },
      ],
    }),
  })
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(`OpenAI ${resp.status}: ${errText.slice(0, 100)}`)
  }
  const data = await resp.json()
  const p = JSON.parse(data.choices?.[0]?.message?.content ?? '{}')

  const out = {
    name: field(p.name),
    idNumber: field(p.idNumber),
    birthDate: field(p.birthDate),
    healthFund: field(p.healthFund),
    motherName: field(p.motherName),
    fatherName: field(p.fatherName),
    phone: field(p.phone),
    address: field(p.address),
    conflict: String(p.conflict ?? '').trim(),
  }
  out.idNumber.value = out.idNumber.value.replace(/\D/g, '').slice(0, 9)
  out.idNumber.valid = out.idNumber.value ? isValidIsraeliId(out.idNumber.value) : null
  out.birthDate.valid = out.birthDate.value ? isPlausibleDate(out.birthDate.value) : null
  if (!['כללית', 'מכבי', 'מאוחדת', 'לאומית'].includes(out.healthFund.value)) out.healthFund.value = ''
  console.log(`kai: extract-patient-details textChars=${text.length} found=${Object.entries(out).filter(([, v]) => v?.value).map(([k]) => k).join(',') || 'none'}`)
  return out
}
