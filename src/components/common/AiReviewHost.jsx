import { useEffect, useRef, useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { setAiReviewHandler } from '../../api/aiReview'

// Review screen shown before any text is sent to the AI service.
export default function AiReviewHost() {
  const [req, setReq] = useState(null) // { title, text, counts, total, resolve }
  const [text, setText] = useState('')
  const okRef = useRef(null)

  useEffect(() => {
    setAiReviewHandler((r) => new Promise((resolve) => { setText(r.text); setReq({ ...r, resolve }) }))
    return () => setAiReviewHandler(null)
  }, [])
  useEffect(() => { if (req) okRef.current?.focus() }, [req])

  if (!req) return null
  const done = (value) => { req.resolve(value); setReq(null) }
  const parts = []
  if (req.counts.id) parts.push(`${req.counts.id} מספרי זהות/ספרות`)
  if (req.counts.phone) parts.push(`${req.counts.phone} טלפונים`)
  if (req.counts.email) parts.push(`${req.counts.email} אימיילים`)
  if (req.counts.name) parts.push(`${req.counts.name} שמות`)
  if (req.counts.birth) parts.push(`${req.counts.birth} תאריכי לידה`)
  if (req.counts.address) parts.push(`${req.counts.address} כתובות`)

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="ai-review-title">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="space-y-2 border-b border-slate-100 p-4">
          <h2 id="ai-review-title" className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
            זה מה שיישלח לשירות ה-AI
          </h2>
          <p className="text-sm text-slate-600">{req.title}. לפני השליחה הוסרו פרטים מזהים במכשיר שלך. קראי, ומחקי כל פרט מזהה שנשאר (שם, כתובת, תאריך לידה). אפשר לערוך את הטקסט.</p>
          <p className={`flex items-start gap-1.5 rounded-lg px-3 py-2 text-sm ${req.total ? 'bg-success-50 text-success-700' : 'bg-caution-50 text-caution-700'}`}>
            {req.total ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
            {req.total ? `הוסרו אוטומטית: ${parts.join(', ')}.` : 'לא זוהו פרטים להסרה אוטומטית. כדאי לקרוא בעצמך לפני השליחה: שמות נדירים, כתובות ושמות מוסדות עלולים לעבור.'}
          </p>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="הטקסט שיישלח"
          dir="auto"
          className="min-h-[40dvh] flex-1 resize-none border-0 p-4 text-sm leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
        />
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 p-4 sm:flex-row sm:justify-start">
          <button type="button" onClick={() => done(null)} className="min-h-12 rounded-xl border border-slate-300 px-5 py-2 text-base font-semibold text-slate-700 hover:bg-slate-50">
            ביטול, לא לשלוח
          </button>
          <button ref={okRef} type="button" onClick={() => done(text)} disabled={!text.trim()} className="min-h-12 rounded-xl bg-brand-600 px-5 py-2 text-base font-bold text-white hover:bg-brand-700 disabled:bg-slate-300">
            אישור ושליחה
          </button>
        </div>
      </div>
    </div>
  )
}
