import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, MoreHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { formatDate } from '../../utils/formatDate'
import { DOCUMENT_TYPE } from '../../constants/documentType'

// Required documents in display order
const REQUIRED_DOCS = [
  { type: DOCUMENT_TYPE.INITIAL_ASSESSMENT, label: 'אבחון ראשוני' },
  { type: DOCUMENT_TYPE.SESSION_SUMMARY,    label: 'סיכום מפגש' },
  { type: DOCUMENT_TYPE.SERIES_SUMMARY,     label: 'סיכום סדרת טיפולים' },
  { type: DOCUMENT_TYPE.CONTINUATION_REQUEST, label: 'בקשה להמשך סדרת טיפולים' },
]

// ── Circular progress ring ─────────────────────────────────────────────────
function ProgressRing({ completed, total }) {
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100)
  const r = 15
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - pct / 100)
  const done = pct === 100

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center" aria-label={`${completed} מתוך ${total} מסמכים`}>
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 38 38">
        {/* track */}
        <circle cx="19" cy="19" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
        {/* progress */}
        <circle
          cx="19" cy="19" r={r}
          fill="none"
          stroke={done ? '#22c55e' : '#3b82f6'}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.4s ease, stroke 0.3s ease' }}
        />
      </svg>
      <span className={`absolute text-[10px] font-bold leading-none ${done ? 'text-green-600' : 'text-blue-600'}`}>
        {done ? '✓' : `${completed}/${total}`}
      </span>
    </div>
  )
}

// ── Three-dot menu ─────────────────────────────────────────────────────────
function CardMenu({ displayCode, onDelete }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function close(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
        aria-label="אפשרויות נוספות"
        className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-400"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-1 min-w-[140px] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setOpen(false); onDelete() }}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            מחק מטופל
          </button>
        </div>
      )}
    </div>
  )
}

// ── Main card — horizontal list row ───────────────────────────────────────
export default function PatientCard({ patient, onSelect, onDelete, onOpenDocument }) {
  const [expanded, setExpanded] = useState(false)

  const {
    displayCode, ageRange, treatmentArea,
    lastSessionDate, documentsCount,
    hasInitialAssessment, hasSessionSummary, hasSeriesSummary, hasContinuationRequest,
    workflowBucket,
  } = patient

  const needsAttention = workflowBucket !== 'done'

  const docStatus = {
    [DOCUMENT_TYPE.INITIAL_ASSESSMENT]:   hasInitialAssessment  ?? false,
    [DOCUMENT_TYPE.SESSION_SUMMARY]:      hasSessionSummary     ?? false,
    [DOCUMENT_TYPE.SERIES_SUMMARY]:       hasSeriesSummary      ?? false,
    [DOCUMENT_TYPE.CONTINUATION_REQUEST]: hasContinuationRequest ?? false,
  }

  const completedCount = Object.values(docStatus).filter(Boolean).length
  const totalCount = REQUIRED_DOCS.length
  const nextMissing = REQUIRED_DOCS.find((d) => !docStatus[d.type])

  return (
    <div className={`rounded-xl border bg-white transition-shadow hover:shadow-sm ${needsAttention ? 'border-purple-200' : 'border-slate-200'}`}>

      {/* ── Main row ─── */}
      <div className="flex items-center gap-3 px-4 py-3">

        {/* Avatar + red dot */}
        <div className="relative shrink-0">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-sm font-extrabold text-brand-700">
            {displayCode}
          </span>
          {needsAttention && (
            <span
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-purple-500"
              title="נדרשת תשומת לב"
            />
          )}
        </div>

        {/* Middle: name + meta line — clickable → workspace */}
        <button
          type="button"
          onClick={onSelect}
          aria-label={`פתיחת מסך העבודה של מטופל ${displayCode}`}
          className="min-w-0 flex-1 text-right focus:outline-none"
        >
          <p className="truncate text-sm font-semibold text-slate-900">{displayCode}</p>
          <p className="truncate text-xs text-slate-400">
            {[ageRange, treatmentArea].filter(Boolean).join(' · ')}
          </p>
          {nextMissing
            ? <p className="text-[11px] font-medium text-purple-600">נדרש: {nextMissing.label}</p>
            : <p className="text-[11px] font-medium text-green-600">הכל הושלם ✓</p>}
        </button>

        {/* Ring */}
        <ProgressRing completed={completedCount} total={totalCount} />

        {/* Expand toggle */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v) }}
          aria-label={expanded ? 'הסתר רשימת מסמכים' : 'הצג רשימת מסמכים'}
          className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600 focus:outline-none"
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {/* Three-dot menu */}
        {onDelete && (
          <div onClick={(e) => e.stopPropagation()}>
            <CardMenu displayCode={displayCode} onDelete={onDelete} />
          </div>
        )}
      </div>

      {/* ── Expanded checklist ─── */}
      {expanded && (
        <div
          className="border-t border-slate-100 px-4 pb-3 pt-2 space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          {REQUIRED_DOCS.map(({ type, label }) => {
            const done = docStatus[type]
            return (
              <div key={type} className="flex items-center justify-between gap-2">
                <div className={`flex items-center gap-2 text-xs ${done ? 'text-slate-700' : 'text-slate-400'}`}>
                  {done
                    ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
                    : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
                  <span className={done ? 'font-medium' : ''}>{label}</span>
                </div>
                {!done && onOpenDocument && (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(type)}
                    className="flex shrink-0 items-center gap-1 rounded-md bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-700 transition-colors hover:bg-brand-100"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    מלאכית ✨
                  </button>
                )}
              </div>
            )
          })}
          <p className="pt-1 text-[11px] text-slate-400">
            מפגש אחרון: {formatDate(lastSessionDate) ?? '—'} · {documentsCount}{' '}
            {documentsCount === 1 ? 'מסמך' : 'מסמכים'}
          </p>
        </div>
      )}
    </div>
  )
}
