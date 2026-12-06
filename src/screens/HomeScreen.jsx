import { useEffect, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { apiUpload } from '../api/client'
import { supabase } from '../api/supabaseClient'
import { DOCUMENT_STATUS } from '../constants/documentStatus'
import { DOCUMENT_TYPE_CONFIG } from '../constants/documentType'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayKey() {
  return new Date().toISOString().split('T')[0]
}

function todayLabel() {
  return new Date().toLocaleDateString('he-IL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function storageKey() {
  return `kai-daily-list-${todayKey()}`
}

function loadItems() {
  try {
    return JSON.parse(localStorage.getItem(storageKey()) ?? '[]')
  } catch {
    return []
  }
}

function saveItems(items) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(items))
  } catch {}
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
}

const TYPE_CONFIG = {
  meeting:    { label: 'מפגש',    bg: 'bg-blue-100',  text: 'text-blue-700',  border: 'border-blue-200',  dot: 'bg-blue-500' },
  reminder:   { label: 'תזכורת',  bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  completion: { label: 'השלמה',   bg: 'bg-green-100', text: 'text-green-700', border: 'border-green-200', dot: 'bg-green-500' },
}

const TEMPLATES = [
  {
    category: 'טיפולים',
    items: [
      { text: 'פגישת טיפול',         type: 'meeting' },
      { text: 'הערכה / אבחון',        type: 'meeting' },
      { text: 'פגישת קליטה',          type: 'meeting' },
      { text: 'פגישה קבוצתית',        type: 'meeting' },
      { text: 'כתיבת סיכום מפגש',     type: 'completion' },
    ],
  },
  {
    category: 'מסמכים',
    items: [
      { text: 'השלמת טופס הסכמה',           type: 'completion' },
      { text: 'השלמת טופס אנמנזה',          type: 'completion' },
      { text: 'קבלת חתימת הורה',            type: 'completion' },
      { text: 'שליחת דוח / סיכום',          type: 'completion' },
      { text: 'סריקת מסמך וצירוף לתיק',     type: 'completion' },
      { text: 'עדכון תיק מטופל',             type: 'completion' },
    ],
  },
  {
    category: 'שיחה עם הורים',
    items: [
      { text: 'התקשרות להורה',          type: 'reminder' },
      { text: 'שליחת וואטסאפ להורה',    type: 'reminder' },
      { text: 'פגישת הדרכת הורים',      type: 'meeting' },
      { text: 'עדכון הורה על התקדמות',  type: 'reminder' },
      { text: 'תיאום פגישה עם הורה',    type: 'reminder' },
    ],
  },
  {
    category: 'טיפול בפניות',
    items: [
      { text: 'חזרה לפנייה חדשה',        type: 'reminder' },
      { text: 'בדיקת פנייה ממתינה',      type: 'reminder' },
      { text: 'אישור / דחיית פנייה',     type: 'reminder' },
      { text: 'תיאום מטופל חדש',         type: 'reminder' },
      { text: 'מענה להודעת מטופל',       type: 'reminder' },
    ],
  },
  {
    category: 'אחר',
    items: [
      { text: 'הכנת חומרים לפגישה',          type: 'reminder' },
      { text: 'הכנת תוכנית טיפול',           type: 'completion' },
      { text: 'מעקב אחר תשלום',              type: 'reminder' },
      { text: 'תיאום עם גן / בית-ספר',      type: 'reminder' },
      { text: 'הזמנת ציוד / חומרים',        type: 'reminder' },
    ],
  },
]

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function TemplatePicker({ onAdd }) {
  const [openCat, setOpenCat] = useState(TEMPLATES[0].category)

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
      <p className="text-base font-semibold text-slate-600 mb-1">בחרי מהרשימה המהירה:</p>
      {TEMPLATES.map(({ category, items }) => {
        const isOpen = openCat === category
        return (
          <div key={category} className="rounded-xl border border-slate-100">
            <button
              type="button"
              onClick={() => setOpenCat(isOpen ? null : category)}
              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-base font-medium text-slate-700 hover:bg-slate-50 rounded-xl"
            >
              {category}
              {isOpen
                ? <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                : <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />}
            </button>
            {isOpen && (
              <div className="flex flex-wrap gap-2 px-4 pb-3 pt-1">
                {items.map((tpl) => {
                  const c = TYPE_CONFIG[tpl.type]
                  return (
                    <button
                      key={tpl.text}
                      type="button"
                      onClick={() => onAdd({ id: newId(), text: tpl.text, type: tpl.type, time: null, done: false, autoId: null })}
                      className={`rounded-full border px-3 py-1.5 text-base font-medium transition-colors hover:opacity-80 ${c.bg} ${c.text} ${c.border}`}
                    >
                      {tpl.text}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function TypePill({ type }) {
  const c = TYPE_CONFIG[type] ?? TYPE_CONFIG.reminder
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-medium ${c.bg} ${c.text} ${c.border}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  )
}

function AddItemForm({ initialText = '', onAdd, onCancel, autoFocus }) {
  const [text, setText] = useState(initialText)
  const [type, setType] = useState('meeting')
  const [time, setTime] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  function handleSubmit(e) {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed) return
    onAdd({ id: newId(), text: trimmed, type, time: time || null, done: false, autoId: null })
    setText('')
    setTime('')
    setType('meeting')
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <input
        ref={inputRef}
        aria-label="פריט חדש לרשימת היום"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="מה להוסיף?"
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        dir="rtl"
      />
      <div className="flex flex-wrap items-center gap-3">
        {/* Type selector */}
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
            <button
              key={key}
              type="button"
              onClick={() => setType(key)}
              className={`rounded-lg px-3 py-1.5 text-base font-medium transition-colors ${
                type === key ? `${cfg.bg} ${cfg.text}` : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {cfg.label}
            </button>
          ))}
        </div>

        {/* Time */}
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-700 focus:border-brand-500 focus:outline-none"
        />

        <div className="flex gap-2 mr-auto">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-200 px-4 py-2 text-base font-medium text-slate-600 hover:bg-slate-50"
            >
              ביטול
            </button>
          )}
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            הוסף
          </button>
        </div>
      </div>
    </form>
  )
}

function TodoItem({ item, onToggle, onDelete }) {
  const c = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.reminder
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
      item.done ? 'border-slate-100 bg-slate-50' : `border-slate-200 bg-white`
    }`}>
      {/* Checkbox */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={item.done ? 'סמן כלא-בוצע' : 'סמן כבוצע'}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition-colors ${
          item.done
            ? 'border-success-500 bg-success-500 text-white'
            : `${c.border} bg-white hover:${c.bg}`
        }`}
      >
        {item.done && <Check className="h-4 w-4" aria-hidden="true" />}
      </button>

      {/* Text + meta */}
      <div className="min-w-0 flex-1">
        <p className={`text-lg leading-snug ${item.done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
          {item.text}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <TypePill type={item.type} />
          {item.time && (
            <span className="text-sm text-slate-400">{item.time}</span>
          )}
        </div>
      </div>

      {/* Delete */}
      <button
        type="button"
        onClick={onDelete}
        aria-label="מחק פריט"
        className="shrink-0 rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export default function HomeScreen() {
  const [items, setItems] = useState(loadItems)
  const [showAddForm, setShowAddForm] = useState(false)

  // Mic state: 'idle' | 'recording' | 'transcribing' | 'confirming'
  const [micState, setMicState] = useState('idle')
  const [micError, setMicError]   = useState(null)
  const [transcript, setTranscript] = useState('')

  const mediaRecorderRef = useRef(null)
  const audioChunksRef   = useRef([])

  // Persist to localStorage whenever items change
  useEffect(() => { saveItems(items) }, [items])

  // Auto-inject "completion" items from incomplete documents (once per mount)
  useEffect(() => {
    async function injectMissingDocs() {
      try {
        const { data } = await supabase
          .from('documents')
          .select('id, document_type, patient:patient_id(display_code)')
          .neq('status', DOCUMENT_STATUS.APPROVED)
        if (!data?.length) return

        setItems((prev) => {
          const existingAutoIds = new Set(prev.map((i) => i.autoId).filter(Boolean))
          const toAdd = data
            .filter((doc) => !existingAutoIds.has(doc.id))
            .map((doc) => ({
              id: newId(),
              autoId: doc.id,
              text: `השלמת ${DOCUMENT_TYPE_CONFIG[doc.document_type]?.label ?? 'מסמך'} — ${doc.patient?.display_code ?? '—'}`,
              type: 'completion',
              time: null,
              done: false,
            }))
          if (!toAdd.length) return prev
          const updated = [...prev, ...toAdd]
          saveItems(updated)
          return updated
        })
      } catch {
        // silent — daily list works even without Supabase data
      }
    }
    injectMissingDocs()
  }, [])

  // ---------------------------------------------------------------------------
  // Item actions
  // ---------------------------------------------------------------------------

  function addItem(item) {
    setItems((prev) => {
      const updated = [...prev, item]
      saveItems(updated)
      return updated
    })
    setShowAddForm(false)
  }

  function toggleItem(id) {
    setItems((prev) => {
      const updated = prev.map((i) => i.id === id ? { ...i, done: !i.done } : i)
      saveItems(updated)
      return updated
    })
  }

  function deleteItem(id) {
    setItems((prev) => {
      const updated = prev.filter((i) => i.id !== id)
      saveItems(updated)
      return updated
    })
  }

  // ---------------------------------------------------------------------------
  // Microphone
  // ---------------------------------------------------------------------------

  async function startRecording() {
    setMicError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      audioChunksRef.current = []
      const mediaRecorder = new MediaRecorder(stream)

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const mime = mediaRecorder.mimeType || 'audio/webm'
        const blob = new Blob(audioChunksRef.current, { type: mime })
        if (blob.size === 0) {
          setMicError('לא נקלט קול. בדקי שהמיקרופון מחובר.')
          setMicState('idle')
          return
        }
        setMicState('transcribing')
        try {
          const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
          const fd = new FormData()
          fd.append('file', blob, `rec.${ext}`)
          const { transcript: text } = await apiUpload('/transcribe', fd)
          setTranscript(text)
          setMicState('confirming')
        } catch (err) {
          setMicError(`התמלול נכשל: ${err.message}`)
          setMicState('idle')
        }
      }

      mediaRecorder.start(250)
      mediaRecorderRef.current = mediaRecorder
      setMicState('recording')
    } catch {
      setMicError('לא ניתן לגשת למיקרופון — בדקי הרשאות.')
      setMicState('idle')
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop()
  }

  function confirmTranscript(item) {
    addItem(item)
    setTranscript('')
    setMicState('idle')
    setMicError(null)
  }

  function cancelTranscript() {
    setTranscript('')
    setMicState('idle')
    setMicError(null)
  }

  // ---------------------------------------------------------------------------
  // Derived
  // ---------------------------------------------------------------------------

  const pending = items.filter((i) => !i.done)
  const done    = items.filter((i) => i.done)

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="mx-auto max-w-2xl space-y-6" dir="rtl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-extrabold text-slate-800">רשימת היום</h1>
        <p className="mt-0.5 text-base text-slate-500">{todayLabel()}</p>
      </div>

      {/* Action bar */}
      <div className="flex items-center gap-3">
        {/* Microphone */}
        {micState === 'idle' && (
          <button
            type="button"
            onClick={startRecording}
            className="flex flex-1 items-center justify-center gap-3 rounded-2xl bg-brand-600 px-6 py-4 text-lg font-bold text-white shadow-sm transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2"
          >
            <Mic className="h-6 w-6" aria-hidden="true" />
            דברי ואוסיף לרשימה
          </button>
        )}

        {micState === 'recording' && (
          <button
            type="button"
            onClick={stopRecording}
            className="flex flex-1 items-center justify-center gap-3 rounded-2xl bg-red-600 px-6 py-4 text-lg font-bold text-white shadow-sm transition-colors hover:bg-red-700 animate-pulse"
          >
            <span className="h-3 w-3 rounded-full bg-white" />
            מקליט... לחצי לעצור
          </button>
        )}

        {micState === 'transcribing' && (
          <div className="flex flex-1 items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 text-lg font-medium text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ממלל...
          </div>
        )}

        {/* Manual add button — only when form closed and mic idle */}
        {micState === 'idle' && !showAddForm && (
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            aria-label="הוסף פריט ידנית"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white text-slate-400 transition-colors hover:border-brand-400 hover:text-brand-600"
          >
            <Plus className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Mic error */}
      {micError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
          {micError}
        </p>
      )}

      {/* Transcript confirmation */}
      {micState === 'confirming' && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5 space-y-4">
          <p className="text-base font-semibold text-brand-800">מה שמעתי:</p>
          <p className="text-lg text-slate-800 leading-relaxed">{transcript}</p>
          <AddItemForm
            initialText={transcript}
            onAdd={confirmTranscript}
            onCancel={cancelTranscript}
            autoFocus={false}
          />
        </div>
      )}

      {/* Template picker + manual form */}
      {showAddForm && micState === 'idle' && (
        <div className="space-y-3">
          <TemplatePicker onAdd={(item) => {
            setItems((prev) => {
              const updated = [...prev, item]
              saveItems(updated)
              return updated
            })
          }} />
          <AddItemForm
            onAdd={addItem}
            onCancel={() => setShowAddForm(false)}
            autoFocus={false}
          />
        </div>
      )}

      {/* Pending items */}
      {pending.length === 0 && done.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-lg text-slate-400">הרשימה ריקה — לחצי על המיקרופון או + כדי להתחיל</p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-2">
          {pending.map((item) => (
            <TodoItem
              key={item.id}
              item={item}
              onToggle={() => toggleItem(item.id)}
              onDelete={() => deleteItem(item.id)}
            />
          ))}
        </div>
      )}

      {/* Done section */}
      {done.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 pb-1">
            <CheckCircle2 className="h-5 w-5 text-success-600" aria-hidden="true" />
            <span className="text-base font-semibold text-success-700">בוצע ({done.length})</span>
          </div>
          {done.map((item) => (
            <TodoItem
              key={item.id}
              item={item}
              onToggle={() => toggleItem(item.id)}
              onDelete={() => deleteItem(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
