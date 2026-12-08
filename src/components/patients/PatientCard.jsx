import { useEffect, useRef, useState } from 'react'
import { Calendar, FileText, MoreHorizontal, Trash2 } from 'lucide-react'
import { formatDate } from '../../utils/formatDate'
import StatusBadge from '../common/StatusBadge'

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
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-400"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-1 min-w-[140px] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setOpen(false); onDelete() }}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-base text-red-600 hover:bg-red-50"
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
  const { displayCode, ageRange, treatmentArea, lastSessionDate, documentsCount, representativeStatus, statusLine, workflowBucket } = patient

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-bold text-brand-700">
          {displayCode}
        </span>
        {onDelete && <CardMenu displayCode={displayCode} onDelete={onDelete} />}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
        <div>
          <span className="text-slate-400">קבוצת גיל: </span>
          {ageRange}
        </div>
        <div>
          <span className="text-slate-400">תחום טיפול: </span>
          {treatmentArea}
        </div>
      </div>

      {statusLine && (
        <div className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
          workflowBucket === 'done'
            ? 'bg-success-50 text-success-700'
            : 'bg-caution-50 text-caution-700'
        }`}>
          <span>{workflowBucket === 'done' ? '✅' : '⚠'}</span>
          <span>{statusLine}</span>
        </div>
      )}

      <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
          <span>מפגש אחרון: {formatDate(lastSessionDate)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {documentsCount} {documentsCount === 1 ? 'מסמך' : 'מסמכים'}
          </span>
          <StatusBadge status={representativeStatus} />
        </div>
      </div>
    </>
  )

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-label={`פתיחת מסך העבודה של מטופל ${displayCode}`}
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-right transition-all hover:border-brand-200 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-1"
      >
        {body}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-sm">
      {body}
    </div>
  )
}
