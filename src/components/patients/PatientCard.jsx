import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, MoreHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { formatDate } from '../../utils/formatDate'
import { DOCUMENT_TYPE } from '../../constants/documentType'

// Required documents in display order
const REQUIRED_DOCS = [
  { type: DOCUMENT_TYPE.INITIAL_ASSESSMENT, label: 'אבחון ראשוני' },
  { type: DOCUMENT_TYPE.SESSION_SUMMARY,    label: 'סיכום מפגש' },
  { type: DOCUMENT_TYPE.SERIES_SUMMARY,     label: 'סיכום סדרת טיפולים' },
  { type: DOCUMENT_TYPE.CONTINUATION_REQUEST, label: 'בקשה להמשך טיפול' },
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

// ── Main card ──────────────────────────────────────────────────────────────
export default function PatientCard({ patient, onSelect, onDelete, onOpenDocument }) {
  const [expanded, setExpanded] = useState(false)

  const {
    displayCode, ageRange, treatmentArea,
    lastSessionDate, documentsCount,
    hasInitialAssessment, hasSessionSummary, hasSeriesSummary, hasContinuationRequest,
  } = patient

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
    <div className="rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md">

      {/* ── Clickable top area → workspace navigation ─── */}
      <button
        type="button"
        onClick={onSelect}
        aria-label={`פתיחת מסך העבודה של מטופל ${displayCode}`}
        className="w-full px-5 pt-5 pb-3 text-right focus:outline-none"
      >
        {/* Row 1: avatar + dot  |  ring + menu */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-base font-extrabold text-brand-700">
              {displayCode}
            </span>
            {!hasInitialAssessment && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" title="חסר אבחון ראשוני" />
            )}
          </div>
          <div className="flex items-center gap-2">
            <ProgressRing completed={completedCount} total={totalCount} />
            {onDelete && (
              <div onClick={(e) => e.stopPropagation()}>
                <CardMenu displayCode={displayCode} onDelete={onDelete} />
              </div>
            )}
          </div>
        </div>

        {/* Row 2: age + treatment */}
        <div className="mt-3 space-y-0.5">
          <p className="text-xs text-slate-500">{ageRange}</p>
          <p className="text-xs text-slate-500">{treatmentArea}</p>
        </div>

        {/* Row 3: Next missing (only when not complete) */}
        {nextMissing && (
          <p className="mt-2 text-xs font-medium text-orange-500">
            הבא: {nextMissing.label}
          </p>
        )}
        {!nextMissing && (
          <p className="mt-2 text-xs font-medium text-green-600">הכל הושלם ✓</p>
        )}
      </button>

      {/* ── Expand / collapse toggle ─── */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v) }}
        className="flex w-full items-center justify-end gap-1 px-5 pb-3 text-xs text-slate-400 transition-colors hover:text-slate-600"
      >
        {expanded ? (
          <>הסתר <ChevronUp className="h-3 w-3" /></>
        ) : (
          <>מסמכים <ChevronDown className="h-3 w-3" /></>
        )}
      </button>

      {/* ── Expanded checklist ─── */}
      {expanded && (
        <div
          className="border-t border-slate-100 px-5 py-3 space-y-2"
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
                    Agent
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Bottom stats ─── */}
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
        מפגש אחרון: {formatDate(lastSessionDate) ?? '—'} | {documentsCount}{' '}
        {documentsCount === 1 ? 'מסמך' : 'מסמכים'}
      </p>
    </div>
  )
}
