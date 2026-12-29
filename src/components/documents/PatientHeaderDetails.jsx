import { useEffect, useRef, useState } from 'react'
import { Check, FileSearch, Loader2, TriangleAlert, UserRound } from 'lucide-react'
import { getLocalPatientDetails, setLocalPatientDetails, hasUnreadableLocalDetails } from '../../utils/localPatientName'
import { listLocalDocuments, LOCAL_DOC_ACCEPT } from '../../api/localDocuments'
import { extractTextLocally, NeedsManualEntry } from '../../utils/localText'
import { extractDetailsLocally } from '../../utils/localDetails'

// Patient details that appear in the printed/exported report header.
// Source of truth = the patient card (kept encrypted in THIS browser only — never in Supabase).
// When the card is empty, "העתק פרטים מהמסמכים" reads them from the clinician's own documents
// for approval. Approved values go into the report header; optionally also into the local card.

const FIELDS = [
  { key: 'name', label: 'שם מלא' },
  { key: 'idNumber', label: 'ת.ז.' },
  { key: 'birthDate', label: 'תאריך לידה (DD/MM/YYYY)' },
  { key: 'healthFund', label: 'קופת חולים' },
  { key: 'motherName', label: 'שם האם' },
  { key: 'fatherName', label: 'שם האב' },
  { key: 'phone', label: 'טלפון' },
  { key: 'address', label: 'כתובת' },
]

function calcAge(ddmmyyyy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy ?? '')
  if (!m) return null
  const birth = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  const now = new Date()
  if (Number.isNaN(birth.getTime()) || birth > now) return null
  let years = now.getFullYear() - birth.getFullYear()
  let months = now.getMonth() - birth.getMonth()
  if (now.getDate() < birth.getDate()) months--
  if (months < 0) { years--; months += 12 }
  if (years === 0) return `${months} חודשים`
  return months === 0 ? `${years} שנים` : `${years} שנים ו-${months} חודשים`
}

export default function PatientHeaderDetails({ patient, documentId, overrides, onOverridesChange }) {
  const [card, setCard] = useState(null)
  const [isReading, setIsReading] = useState(false)
  const [error, setError] = useState(null)
  const [proposal, setProposal] = useState(null) // { conflict, rows: [{key,label,value,evidence,valid,cardValue,include}] }
  const [savedToCard, setSavedToCard] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const pickRef = useRef(null)
  const [expanded, setExpanded] = useState(false) // collapsed by default: a long list of "missing" rows pushed the report itself off a phone screen

  useEffect(() => {
    let cancelled = false
    getLocalPatientDetails(patient?.displayCode).then((d) => { if (!cancelled) setCard(d) })
    hasUnreadableLocalDetails(patient?.displayCode).then((u) => { if (!cancelled) setUnreadable(u) })
    return () => { cancelled = true }
  }, [patient?.displayCode])

  async function handleReadFromDocuments(pickedFiles) {
    setIsReading(true)
    setError(null)
    setSavedToCard(false)
    try {
      // Everything below happens in THIS browser: files are downloaded from the patient file, read locally, matched with
      // fixed rules. No text from the documents is sent to the AI service or to our server.
      // documents are not stored: use what she picked now + what is already in memory this session.
      // Picked files are read and DISCARDED (not added to the in-memory list).
      const sources = listLocalDocuments(patient.id).map((d) => ({ label: d.fileName, text: d.text }))
      const manual = []
      for (const f of pickedFiles ?? []) {
        try {
          const text = await extractTextLocally(f, f.name)
          if (text) sources.push({ label: f.name, text })
        } catch (err) {
          manual.push(f.name)
          if (!(err instanceof NeedsManualEntry)) console.error('kai: local read failed', err?.name)
        }
      }
      if (sources.length === 0 && manual.length === 0) {
        setError('לא נבחרו מסמכים. בחרי קובץ Word, טקסט או PDF עם טקסט, או מלאי ידנית.')
        return
      }
      if (sources.length === 0) {
        setError('המסמכים הם סריקות או תמונות, ואינם נקראים אוטומטית (מטעמי פרטיות הם לא נשלחים לשירות חיצוני). אפשר למלא את הפרטים ידנית.')
        return
      }
      const gathered = { failed: manual, scanned: [] }
      const result = extractDetailsLocally(sources)
      const merged = { ...card, ...overrides }
      const rows = FIELDS.map(({ key, label }) => {
        const f = result[key] ?? {}
        const cardValue = (merged[key] ?? '').trim()
        return {
          key, label,
          value: f.value ?? '',
          evidence: f.evidence ?? '',
          valid: f.valid ?? null,
          cardValue,
          // empty in the card → pre-checked; differs from the card → left for her to decide
          include: Boolean(f.value) && !cardValue,
        }
      }).filter((r) => r.value)
      if (rows.length === 0) {
        setError('לא זוהו פרטי מטופל במסמכים (שם, ת.ז., תאריך לידה, קופה, הורים).')
        return
      }
      setProposal({ conflict: result.conflict ?? '', rows, failed: gathered.failed.length + gathered.scanned.length })
    } catch (err) {
      console.error('kai: reading patient details from documents failed', err)
      setError('לא הצלחתי לקרוא פרטים מהמסמכים. אפשר למלא ידנית.')
    } finally {
      setIsReading(false)
    }
  }

  function setRow(key, patch) {
    setProposal((p) => ({ ...p, rows: p.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }))
  }

  async function handleApprove(alsoSaveToCard) {
    const picked = {}
    for (const r of proposal.rows) if (r.include && r.value.trim()) picked[r.key] = r.value.trim()
    onOverridesChange({ ...overrides, ...picked })
    if (alsoSaveToCard && patient?.displayCode) {
      const fresh = await getLocalPatientDetails(patient.displayCode) // never merge into a stale copy
      await setLocalPatientDetails(patient.displayCode, { ...fresh, ...picked })
      setCard({ ...fresh, ...picked })
      setUnreadable(false)
      setSavedToCard(true)
    }
    setProposal(null)
  }

  const shown = { ...(card ?? {}), ...overrides }
  const age = calcAge(shown.birthDate)
  const filledCount = FIELDS.filter(({ key }) => (shown[key] ?? '').toString().trim()).length
  const showList = expanded || filledCount === FIELDS.length

  return (
    <section aria-label="פרטי מטופל בכותרת הדוח" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <UserRound className="h-4 w-4 text-brand-500" aria-hidden="true" />
          פרטי מטופל בכותרת הדוח
        </h2>
        <button
          type="button"
          onClick={() => pickRef.current?.click()}
          disabled={isReading || !patient?.id}
          className="flex min-h-10 items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-60"
        >
          {isReading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />}
          {isReading ? 'קוראת את המסמכים…' : 'העתק פרטים מהמסמכים'}
        </button>
      </div>

      <input
        ref={pickRef}
        type="file"
        multiple
        accept={LOCAL_DOC_ACCEPT}
        className="hidden"
        onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) handleReadFromDocuments(f) }}
      />
      {!showList && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <p>
            {filledCount === 0
              ? 'עוד לא הוזנו פרטים. מה שחסר יופיע בקובץ כקו ריק (____) ואפשר להשלים אותו ידנית.'
              : `הוזנו ${filledCount} מתוך ${FIELDS.length} פרטים. מה שחסר יופיע בקובץ כקו ריק (____).`}
          </p>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            הצגת הפרטים
          </button>
        </div>
      )}
      <dl className={`grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2 ${showList ? '' : 'hidden'}`}>
        {FIELDS.map(({ key, label }) => {
          const fromDocs = overrides[key] && overrides[key] !== (card?.[key] ?? '')
          return (
            <div key={key} className="flex gap-2">
              <dt className="text-slate-500">{label.replace(' (DD/MM/YYYY)', '')}:</dt>
              <dd className={shown[key] ? 'text-slate-900' : 'text-slate-600'}>
                {shown[key] || 'חסר'}
                {key === 'birthDate' && age ? ` (גיל ${age})` : ''}
                {fromDocs && <span className="mr-1 text-xs text-brand-600"> · מהמסמכים</span>}
              </dd>
            </div>
          )
        })}
      </dl>
      <p className="mt-2 text-xs text-slate-600">
        הפרטים נשמרים בדפדפן בלבד (מוצפנים) ואינם נשמרים בענן. הם מופיעים בכותרת של קובץ ה-Word/PDF.
      </p>
      {unreadable && (
        <p className="mt-2 flex items-start gap-1 text-xs text-amber-700">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          בכרטיס המטופל נשמרו פרטים בסשן קודם של הדפדפן, אך הם אינם קריאים עכשיו (מפתח ההצפנה נמחק בסגירת הדפדפן). לכן הם לא מופיעים בכותרת. שמירה בכרטיס תחליף אותם.
        </p>
      )}
      {savedToCard && (
        <p className="mt-1 flex items-center gap-1 text-xs text-success-700">
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> נשמר בכרטיס המטופל (מקומי, עד היציאה מהמערכת).
        </p>
      )}
      {error && (
        <p className="mt-2 flex items-start gap-1 text-xs text-red-600">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}

      {proposal && (
        <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-bold text-amber-900">זוהה מהמסמכים — נא לאשר</p>
          <p className="text-xs text-amber-800">
            הקריאה נעשית בדפדפן בלבד, בלי AI ובלי שליחה החוצה. בדקי במיוחד ת.ז. ותאריך לידה מול המסמך המקורי. אפשר לערוך את הערך לפני האישור.
          </p>
          {proposal.conflict && (
            <p className="flex items-start gap-1 text-xs font-medium text-red-700">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> סתירה בין המסמכים: {proposal.conflict}
            </p>
          )}
          {proposal.failed > 0 && (
            <p className="text-xs text-amber-800">שימי לב: {proposal.failed} קבצים (סריקות, תמונות או קבצים לא נתמכים) לא נקראו ולכן לא נבדקו. אפשר למלא ידנית.</p>
          )}
          {proposal.rows.map((r) => (
            <div key={r.key} className="rounded-lg border border-amber-100 bg-white p-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={r.include}
                  onChange={(e) => setRow(r.key, { include: e.target.checked })}
                />
                {r.label}
              </label>
              <input
                type="text"
                dir="auto"
                value={r.value}
                onChange={(e) => setRow(r.key, { value: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1 text-sm"
              />
              {r.evidence && <p className="mt-1 text-xs text-slate-500">מקור: {r.evidence}</p>}
              {r.cardValue && r.cardValue !== r.value && (
                <p className="mt-1 text-xs text-amber-700">בכרטיס כרגע: {r.cardValue}</p>
              )}
              {r.key === 'idNumber' && r.valid === false && (
                <p className="mt-1 flex items-start gap-1 text-xs font-medium text-red-600">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ספרת הביקורת של הת.ז. אינה תקינה — ייתכנה טעות קריאה או הקלדה. אמתי מול המקור.
                </p>
              )}
              {r.key === 'birthDate' && r.valid === false && (
                <p className="mt-1 flex items-start gap-1 text-xs font-medium text-red-600">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  התאריך אינו תקין או אינו בפורמט DD/MM/YYYY. אמתי מול המקור.
                </p>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => handleApprove(false)} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700">
              אשרי והוסיפי לכותרת הדוח
            </button>
            <button type="button" onClick={() => handleApprove(true)} className="rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
              אשרי ושמרי גם בכרטיס המטופל
            </button>
            <button type="button" onClick={() => setProposal(null)} className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100">
              ביטול
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
