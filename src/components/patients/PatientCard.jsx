import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal, Trash2 } from 'lucide-react'
import { formatDate } from '../../utils/formatDate'

function CardMenu({ displayCode, onDelete }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function close(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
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

export default function PatientCard({ patient, onSelect, onDelete }) {
  const { displayCode, ageRange, treatmentArea, lastSessionDate, documentsCount, hasInitialAssessment } = patient

  const body = (
    <div className="flex flex-col gap-4">
      {/* Row 1: avatar + dot + menu */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-base font-extrabold text-brand-700">
            {displayCode}
          </span>
          {!hasInitialAssessment && (
            <span
              className="h-2 w-2 rounded-full bg-red-500 shrink-0"
              title="חסר אבחון ראשוני"
            />
          )}
        </div>
        {onDelete && <CardMenu displayCode={displayCode} onDelete={onDelete} />}
      </div>

      {/* Row 2: age + area */}
      <div className="space-y-1">
        <p className="text-xs text-slate-500">{ageRange}</p>
        <p className="text-xs text-slate-500">{treatmentArea}</p>
      </div>

      {/* Row 3: last session + doc count */}
      <p className="border-t border-slate-100 pt-3 text-xs text-slate-400">
        מפגש אחרון: {formatDate(lastSessionDate) ?? '—'} | {documentsCount}{' '}
        {documentsCount === 1 ? 'מסמך' : 'מסמכים'}
      </p>
    </div>
  )

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-label={`פתיחת מסך העבודה של מטופל ${displayCode}`}
        className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 text-right transition-all hover:border-brand-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-1"
      >
        {body}
      </button>
    )
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md">
      {body}
    </div>
  )
}
