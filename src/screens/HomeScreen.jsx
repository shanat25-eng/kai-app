import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CircleAlert,
  Play,
  UserRoundPlus,
} from 'lucide-react'
import { useAppView } from '../context/AppViewContext'
import { listTodaySessions } from '../api/sessions'
import { supabase } from '../api/supabaseClient'
import { DOCUMENT_STATUS } from '../constants/documentStatus'
import { DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import PatientFormModal from '../components/patients/PatientFormModal'

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

// ---------------------------------------------------------------------------
// Basket shell
// ---------------------------------------------------------------------------

function Basket({ color, Icon, title, badge, children, empty }) {
  const colors = {
    green: {
      header: 'bg-green-50 border-green-200',
      title: 'text-green-800',
      icon: 'text-green-600',
      badge: 'bg-green-100 text-green-800',
      border: 'border-green-200',
    },
    yellow: {
      header: 'bg-amber-50 border-amber-200',
      title: 'text-amber-800',
      icon: 'text-amber-600',
      badge: 'bg-amber-100 text-amber-800',
      border: 'border-amber-200',
    },
    red: {
      header: 'bg-red-50 border-red-200',
      title: 'text-red-800',
      icon: 'text-red-600',
      badge: 'bg-red-100 text-red-800',
      border: 'border-red-200',
    },
  }
  const c = colors[color]
  const isEmpty = !children || (Array.isArray(children) && children.length === 0)

  return (
    <section className={`overflow-hidden rounded-2xl border ${c.border} bg-white shadow-sm`}>
      <div className={`flex items-center justify-between border-b px-6 py-4 ${c.header}`}>
        <div className="flex items-center gap-3">
          <Icon className={`h-6 w-6 ${c.icon}`} aria-hidden="true" />
          <h2 className={`text-xl font-bold ${c.title}`}>{title}</h2>
        </div>
        {badge && (
          <span className={`rounded-full px-3 py-1 text-base font-semibold ${c.badge}`}>
            {badge}
          </span>
        )}
      </div>
      <div className="divide-y divide-slate-100">
        {isEmpty ? (
          <p className="px-6 py-5 text-base text-slate-400">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Row components
// ---------------------------------------------------------------------------

function SessionRow({ session, onStart }) {
  return (
    <div className="flex items-center justify-between gap-4 px-6 py-4">
      <div className="flex flex-col gap-1">
        <span className="text-lg font-bold text-slate-800">{session.patientCode ?? '—'}</span>
        {session.treatmentArea && (
          <span className="text-base text-slate-500">{session.treatmentArea}</span>
        )}
      </div>
      <button
        type="button"
        onClick={onStart}
        className="flex shrink-0 items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2"
      >
        <Play className="h-5 w-5" aria-hidden="true" />
        התחל מפגש
      </button>
    </div>
  )
}

function DocRow({ doc, urgent, onComplete }) {
  const typeLabel = DOCUMENT_TYPE_CONFIG[doc.document_type]?.label ?? 'מסמך'
  const patientCode = doc.patient?.display_code ?? '—'
  const daysOld = Math.floor((Date.now() - new Date(doc.created_at).getTime()) / (1000 * 60 * 60 * 24))

  return (
    <div className="flex items-center justify-between gap-4 px-6 py-4">
      <div className="flex flex-col gap-1">
        <span className="text-lg font-bold text-slate-800">{patientCode}</span>
        <span className="text-base text-slate-500">
          {typeLabel}
          {urgent && daysOld > 0 && (
            <span className="mr-2 text-red-600 font-semibold">· לפני {daysOld} ימים</span>
          )}
        </span>
      </div>
      <button
        type="button"
        onClick={onComplete}
        className="flex shrink-0 items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2"
      >
        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        השלם עכשיו
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export default function HomeScreen() {
  const { openPatientWorkspace, openDocumentByPatient } = useAppView()
  const [todaySessions, setTodaySessions] = useState([])
  const [incompleteDocs, setIncompleteDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [showNewPatient, setShowNewPatient] = useState(false)

  useEffect(() => {
    async function load() {
      const [sessionsResult, docsResult] = await Promise.allSettled([
        listTodaySessions(),
        supabase
          .from('documents')
          .select('id, patient_id, document_type, status, created_at, patient:patient_id(id, display_code)')
          .neq('status', DOCUMENT_STATUS.APPROVED)
          .order('created_at', { ascending: false }),
      ])

      if (sessionsResult.status === 'fulfilled') {
        setTodaySessions(sessionsResult.value)
      }
      if (docsResult.status === 'fulfilled' && !docsResult.value.error) {
        setIncompleteDocs(docsResult.value.data ?? [])
      }
      setLoading(false)
    }
    load()
  }, [])

  const { urgentDocs, normalDocs } = useMemo(() => {
    const cutoff = Date.now() - SEVEN_DAYS_MS
    return {
      urgentDocs: incompleteDocs.filter((d) => new Date(d.created_at).getTime() < cutoff),
      normalDocs: incompleteDocs.filter((d) => new Date(d.created_at).getTime() >= cutoff),
    }
  }, [incompleteDocs])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <span className="text-lg text-slate-400">טוען...</span>
      </div>
    )
  }

  return (
    <>
      {/* Top action bar */}
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800">k.ai — קלינאית תקשורת</h1>
          <p className="mt-1 text-base text-slate-500">
            {new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewPatient(true)}
          className="flex items-center gap-2 rounded-xl bg-brand-600 px-6 py-3 text-lg font-bold text-white shadow-sm transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2"
        >
          <UserRoundPlus className="h-5 w-5" aria-hidden="true" />
          + מטופל חדש
        </button>
      </div>

      {/* Baskets */}
      <div className="space-y-6">
        <Basket
          color="green"
          Icon={Calendar}
          title="מה לעשות היום"
          badge={todaySessions.length > 0 ? `${todaySessions.length} מפגשים` : null}
          empty="אין מפגשים היום"
        >
          {todaySessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              onStart={() => openPatientWorkspace(session.patientId)}
            />
          ))}
        </Basket>

        <Basket
          color="yellow"
          Icon={CircleAlert}
          title="מה חסר"
          badge={normalDocs.length > 0 ? `חסר: ${normalDocs.length} פריטים` : null}
          empty="הכל מסודר, אין פריטים חסרים"
        >
          {normalDocs.map((doc) => (
            <DocRow
              key={doc.id}
              doc={doc}
              onComplete={() => openDocumentByPatient(doc.patient_id, doc.id)}
            />
          ))}
        </Basket>

        <Basket
          color="red"
          Icon={AlertTriangle}
          title="אל תחמיצי — דחוף"
          badge={urgentDocs.length > 0 ? `${urgentDocs.length} דחופים` : null}
          empty="הכל תקין, אין פריטים דחופים"
        >
          {urgentDocs.map((doc) => (
            <DocRow
              key={doc.id}
              doc={doc}
              urgent
              onComplete={() => openDocumentByPatient(doc.patient_id, doc.id)}
            />
          ))}
        </Basket>
      </div>

      {showNewPatient && (
        <PatientFormModal
          onClose={() => setShowNewPatient(false)}
          onSubmit={() => setShowNewPatient(false)}
        />
      )}
    </>
  )
}
