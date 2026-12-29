import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Sparkles,
  ShieldAlert,
  TriangleAlert,
  RotateCcw,
  Save,
  Mic,
  Square,
  Loader2,
  Upload,
  CheckSquare,
  Square as EmptySquare,
  FileText,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useAppView } from '../context/AppViewContext'
import { useConsentStatus, assertDraftAllowed, assertRecordingAllowed, ConsentMissingError } from '../api/consentGate'
import { getPatient } from '../api/patients'
import { createDocument, listDocumentsByPatient } from '../api/documents'
import { listSessionsByPatient } from '../api/sessions'
import { listLocalDocuments, addLocalDocument, LOCAL_DOC_ACCEPT } from '../api/localDocuments'
import { extractTextLocally, NeedsManualEntry } from '../utils/localText'
import { gatherPatientSources, fitSourcesToBudget, formatSources } from '../api/patientSources'
import { generateClinicalDocument } from '../api/documentGeneration'
import { apiUpload } from '../api/client'
import { DOCUMENT_TYPE, DOCUMENT_TYPE_CONFIG } from '../constants/documentType'
import StatusBadge from '../components/common/StatusBadge'
import { checkForIdentifyingInfo, findIdentifyingInfo } from '../utils/privacyGuard'
import { formatDate } from '../utils/formatDate'

const AUDIO_UPLOAD_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'wav', 'webm']
const AUDIO_UPLOAD_MAX_BYTES = 25 * 1024 * 1024
const TEXT_UPLOAD_EXTENSIONS = ['txt', 'pdf', 'docx']
const TEXT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

const DOC_META = {
  [DOCUMENT_TYPE.INITIAL_ASSESSMENT]: {
    title: 'אבחון ראשוני חדש',
    subtitle:
      'הקליטי בחופשיות או הקלידי את ממצאי האבחון. אם האבחון מיועד לוועדה — הזכירי זאת בתיאור כדי שיכלל סעיף המלצות לוועדה.',
    usesPriorDocs: false,
    notesLabel: 'תיאור וממצאי האבחון',
    notesPlaceholder:
      'תארי בחופשיות סיבת הפניה, רקע, שיתוף פעולה, ממצאים בשפה/היגוי/תקשורת, והמלצות ראשוניות...',
    checklistTitle: 'נקודות שכדאי להזכיר באבחון',
    checklist: [
      { key: 'ref', label: 'סיבת הפניה ורקע כללי' },
      { key: 'imp', label: 'תקשורת, משחק ושיתוף פעולה' },
      { key: 'lang', label: 'ממצאי שפה (הבנה והבעה)' },
      { key: 'speech', label: 'ממצאי היגוי, דיבור ותפקודי פה' },
      { key: 'sum', label: 'סיכום והתרשמות קלינית' },
      { key: 'rec', label: 'המלצות ומטרות ראשוניות' },
      { key: 'committee', label: 'המלצות לוועדה / מסגרת חינוכית (אם רלוונטי)' },
    ],
  },
  [DOCUMENT_TYPE.SERIES_SUMMARY]: {
    title: 'סיכום סדרת טיפולים חדש',
    subtitle:
      'בחרי את המסמכים הקודמים של המטופל/ת שמהם ייבנה סיכום הסדרה. ציייני בשדה למטה את מספר המפגשים בסדרה והתדירות — מלאכית לא תמציא מספר.',
    usesPriorDocs: true,
    notesLabel: 'כתבי כאן ב-2 משפטים מה היה בטיפול',
    notesPlaceholder:
      'לדוגמה: 12 מפגשים, שיפור בשפה, להמשיך פעם בשבוע',
    checklistTitle: 'מה כדאי לכלול בסיכום סדרה',
    checklist: [
      { key: 'scope', label: 'מספר מפגשים בסדרה ותדירות' },
      { key: 'goals', label: 'מטרות שנקבעו בתחילת הסדרה' },
      { key: 'prog', label: 'מה השתפר — עם דוגמאות מהתיעוד' },
      { key: 'gaps', label: 'מה עדיין לא הושג — עם דוגמאות' },
      { key: 'rec', label: 'המלצות להמשך / לוועדה / לבית' },
    ],
  },
  [DOCUMENT_TYPE.CONTINUATION_REQUEST]: {
    title: 'בקשה להמשך סדרת טיפולים',
    subtitle:
      'בחרי את האבחון וסיכומי המפגשים הרלוונטיים, וצייני את מספר המפגשים המבוקש — מלאכית תכין טיוטת בקשה מנומקת. מספר המפגשים נקבע על ידך.',
    usesPriorDocs: true,
    notesLabel: 'היקף הטיפול המבוקש ודגשים',
    notesPlaceholder:
      'לדוגמה: מבקשת סדרת טיפולים נוספת בתדירות של אחת לשבוע לצורך הטמעת היגוי ש/ס בדיבור ספונטני. מספר מפגשים מבוקש: ___',
    checklistTitle: 'מה חשוב להזכיר בבקשה להמשך',
    checklist: [
      { key: 'done', label: 'התקדמות שהושגה עד כה' },
      { key: 'gaps', label: 'פערים שעדיין קיימים' },
      { key: 'why', label: 'למה נדרש המשך טיפול דווקא עכשיו' },
      { key: 'goals', label: 'מטרות לתקופה המבוקשת' },
      { key: 'count', label: 'מספר מפגשים ותדירות מבוקשת' },
    ],
  },
}

// Builds a 2-sentence notes pre-fill from existing clinical documents.
// Returns '' when there is nothing useful to show (no sessions, no sections).
function buildAutoFillNotes(docs) {
  const sessions = docs.filter((d) => d.documentType === DOCUMENT_TYPE.SESSION_SUMMARY)
  const parts = []
  if (sessions.length > 0) parts.push(`${sessions.length} מפגשים`)
  const newest = docs[docs.length - 1]
  const insightSection = newest?.sections?.find((s) =>
    ['clinicalSummary', 'progressDescription', 'progressWithExamples'].includes(s.key),
  )
  const insightText = insightSection?.text?.trim()
  if (insightText && !insightText.startsWith('לא נמצא מידע')) {
    const excerpt = insightText.replace(/\n+/g, ' ').slice(0, 120).trim()
    if (excerpt) parts.push(excerpt)
  }
  return parts.join('. ')
}

// Loads ALL session Step-1 notes for a patient, with diagnostics.
// Falls back to the saved session-summary document text when a session's raw notes are empty.
async function loadAllSessionNotes(patientId, docs = []) {
  const sessions = await listSessionsByPatient(patientId)
  const withText = sessions.filter((s) => s.sourceText?.trim())
  console.log(`kai: sessions for patient ${patientId} — ${sessions.length} found, ${withText.length} with sourceText, ${sessions.length - withText.length} empty`)
  const parts = withText.map(
    (s) => `--- מפגש ${formatDate(s.sessionDate)} (פרטי מפגש, שלב 1) ---\n${s.sourceText.trim()}`,
  )
  // Fallback: session-summary documents linked to sessions with no raw notes
  const emptyIds = new Set(sessions.filter((s) => !s.sourceText?.trim()).map((s) => s.id))
  for (const d of docs) {
    if (d.documentType !== DOCUMENT_TYPE.SESSION_SUMMARY) continue
    if (d.sessionId && !emptyIds.has(d.sessionId)) continue
    const t = (d.finalText || d.generatedText || '').trim()
    if (t) parts.push(`--- סיכום מפגש ${formatDate(d.createdAt)} (פרטי מפגש, שלב 1) ---\n${t}`)
  }
  const text = parts.join('\n\n')
  console.log(`kai: session notes loaded — ${parts.length} entries, ${text.length} chars`)
  return { text, count: parts.length }
}

export default function CreateClinicalDocumentScreen() {
  const { clinician } = useAuth()
  const {
    selectedPatientId, selectedDocumentType, backToPatientWorkspace, openDocumentEdit, wizard,
    continuationAutoGenerate,
  } = useAppView()
  const consent = useConsentStatus(selectedPatientId)

  const docType = selectedDocumentType || DOCUMENT_TYPE.INITIAL_ASSESSMENT
  const meta = DOC_META[docType] ?? DOC_META[DOCUMENT_TYPE.INITIAL_ASSESSMENT]
  const isAutoMode = continuationAutoGenerate && docType === DOCUMENT_TYPE.CONTINUATION_REQUEST

  const [patient, setPatient] = useState(null)
  const [priorDocs, setPriorDocs] = useState([])
  const [selectedDocIds, setSelectedDocIds] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [autoMissingData, setAutoMissingData] = useState(false) // no docs to auto-generate from

  const [step, setStep] = useState('input') // 'input' | 'generating' | 'draft'
  const [notesText, setNotesText] = useState('')
  const [checkedPoints, setCheckedPoints] = useState({})
  const [formError, setFormError] = useState(null)
  const [nameWarning, setNameWarning] = useState(null)

  const [draft, setDraft] = useState(null) // { sections, generatedText, validation }
  const [sourceSummary, setSourceSummary] = useState(null) // { text: string, isLowData: boolean }
  const [isGenerating, setIsGenerating] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const [seriesAudience, setSeriesAudience] = useState('continuation')
  const [audienceOtherText, setAudienceOtherText] = useState('')
  const [scanHint, setScanHint] = useState(false) // true when files were scanned PDFs with no text layer
  const [sessionStats, setSessionStats] = useState(null) // { count, chars } of saved session notes available to the AI
  const [autoFilled, setAutoFilled] = useState(false) // true when form was pre-filled from existing docs

  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordError, setRecordError] = useState(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const audioFileInputRef = useRef(null)
  const isAudioBusy = isRecording || isTranscribing

  const [isExtractingFile, setIsExtractingFile] = useState(false)
  const [fileExtractError, setFileExtractError] = useState(null)
  const [uploadedFileName, setUploadedFileName] = useState(null)
  const textFileInputRef = useRef(null)
  const pickDocsRef = useRef(null)
  const [pickDocsError, setPickDocsError] = useState(null)

  async function handlePickDocs(fileList) {
    const files = [...(fileList ?? [])]
    if (!files.length || !selectedPatientId) return
    setPickDocsError(null)
    const errors = []
    for (const f of files) {
      try {
        const entry = await addLocalDocument(selectedPatientId, f)
        setPriorDocs((prev) => [{ ...entry, _kind: 'file', createdAt: entry.uploadedAt, documentType: '_file' }, ...prev])
        setSelectedDocIds((prev) => [...prev, entry.id])
      } catch (err) {
        errors.push(`${f.name}: ${err.message}`)
      }
    }
    if (errors.length) setPickDocsError(errors.join('\n'))
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!selectedPatientId) {
        setIsLoading(false)
        return
      }
      setIsLoading(true)
      setLoadError(null)
      setAutoMissingData(false)
      try {
        // Auto-mode always needs docs regardless of meta.usesPriorDocs
        const [p, docs, files] = await Promise.all([
          getPatient(selectedPatientId),
          (meta.usesPriorDocs || isAutoMode)
            ? listDocumentsByPatient(selectedPatientId)
            : Promise.resolve([]),
          // documents are not stored: only the ones she picked in this session (text read in the browser)
          meta.usesPriorDocs
            ? Promise.resolve(listLocalDocuments(selectedPatientId))
            : Promise.resolve([]),
        ])
        if (cancelled) return

        // Merge clinical docs + patient-uploaded files into one list
        const fileEntries = files.map((f) => ({
          ...f,
          _kind: 'file',
          createdAt: f.uploadedAt,
          documentType: '_file',
        }))
        const merged = [...docs, ...fileEntries]
        console.log(`kai: prior docs loaded for patient ${selectedPatientId} — ${docs.length} clinical docs, ${files.length} uploaded files`)

        setPatient(p)
        setPriorDocs(merged)
        if (meta.usesPriorDocs) {
          try {
            const loaded = await loadAllSessionNotes(selectedPatientId, docs)
            if (!cancelled) setSessionStats({ count: loaded.count, chars: loaded.text.length })
          } catch (err) {
            console.error('kai: failed to count session notes', err)
          }
        }
        setSelectedDocIds(merged.map((d) => d.id))

        // Restore form state saved before a session-expiry logout
        let hasRestoredState = false
        try {
          const raw = localStorage.getItem(`kai_pending_${selectedPatientId}`)
          if (raw) {
            const saved = JSON.parse(raw)
            if (Date.now() - saved.savedAt < 24 * 60 * 60 * 1000) {
              if (Array.isArray(saved.selectedDocIds)) setSelectedDocIds(saved.selectedDocIds)
              if (saved.notesText)         setNotesText(saved.notesText)
              if (saved.seriesAudience)    setSeriesAudience(saved.seriesAudience)
              if (saved.audienceOtherText) setAudienceOtherText(saved.audienceOtherText)
              if (saved.checkedPoints)     setCheckedPoints(saved.checkedPoints)
              hasRestoredState = true
            }
            localStorage.removeItem(`kai_pending_${selectedPatientId}`)
          }
        } catch {}

        // Auto-fill from clinical docs when loading fresh (no saved state, not auto-mode)
        if (!cancelled && !hasRestoredState && !isAutoMode && meta.usesPriorDocs && docs.length > 0) {
          const autoNotes = buildAutoFillNotes(docs)
          if (autoNotes) {
            setNotesText(autoNotes)
            const allChecked = {}
            for (const item of meta.checklist) allChecked[item.key] = true
            setCheckedPoints(allChecked)
            setAutoFilled(true)
          }
        }

        // Auto-mode: immediately generate from existing docs
        if (isAutoMode && !cancelled) {
          const assessments = docs.filter((d) => d.documentType === DOCUMENT_TYPE.INITIAL_ASSESSMENT)
          const sessions = docs.filter((d) => d.documentType === DOCUMENT_TYPE.SESSION_SUMMARY)
          if (assessments.length === 0 && sessions.length === 0) {
            setAutoMissingData(true)
            setIsLoading(false)
            return
          }
          // Build source summary for display in draft footer
          const srcParts = []
          if (assessments.length > 0) srcParts.push(`אבחון מ-${formatDate(assessments[0].createdAt)}`)
          if (sessions.length > 0) srcParts.push(`${sessions.length} סיכומי מפגשים`)
          const totalDocs = assessments.length + sessions.length
          setSourceSummary({
            text: `מבוסס על: ${srcParts.join(' + ')}`,
            isLowData: totalDocs < 2,
          })

          setIsLoading(false)
          setStep('generating')
          setIsGenerating(true)
          try {
            const sourceParts = []
            let autoSessionCount = 0
            try {
              const loaded = await loadAllSessionNotes(selectedPatientId, docs)
              if (loaded.text) sourceParts.push(loaded.text)
              autoSessionCount = loaded.count
            } catch (err) {
              console.error('kai: failed to load session notes (auto mode)', err)
            }
            for (const d of assessments) {
              sourceParts.push(`--- אבחון ראשוני (${formatDate(d.createdAt)}) ---\n${d.finalText || d.generatedText || ''}`)
            }
            for (const d of sessions) {
              sourceParts.push(`--- סיכום מפגש (${formatDate(d.createdAt)}) ---\n${d.finalText || d.generatedText || ''}`)
            }
            sourceParts.push('--- הנחיה לבקשה ---\nמספר המפגשים המבוקש: הקלינאית תקבע. יש לכלול מטרות מדידות לתקופת הטיפול הבאה, נימוק קליני להמשך ופירוט הפערים שנותרו. אין להמציא מספר מפגשים ספציפי.')
            const result = await generateClinicalDocument({
              documentType: DOCUMENT_TYPE.CONTINUATION_REQUEST,
              sourceText: sourceParts.join('\n\n'),
              patientContext: p ? { ageRange: p.ageRange, treatmentArea: p.treatmentArea, sessionCount: autoSessionCount || undefined } : undefined,
            })
            if (!cancelled) {
              setDraft(result)
              setStep('draft')
            }
          } catch (err) {
            if (!cancelled) {
              console.error('kai: auto continuation request failed:', err)
              setFormError(`שגיאה ביצירת הטיוטה האוטומטית: ${err.message}`)
              setStep('input')
            }
          } finally {
            if (!cancelled) setIsGenerating(false)
          }
          return
        }
      } catch (err) {
        if (cancelled) return
        console.error('kai: failed to load clinical doc context', err)
        setLoadError('אירעה שגיאה בטעינת נתוני המטופל. נסי שוב.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [selectedPatientId, docType, isAutoMode])

  function togglePriorDoc(id) {
    setSelectedDocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
    setFormError(null)
  }

  function buildCombinedSourceText(fileTexts = {}, allSessionNotes = '') {
    const parts = []
    // Always prepend ALL session Step-1 notes (auto-included, no manual selection needed)
    if (allSessionNotes) parts.push(allSessionNotes)
    if (meta.usesPriorDocs && selectedDocIds.length > 0) {
      const chosen = priorDocs.filter((d) => selectedDocIds.includes(d.id))
      for (const d of chosen) {
        if (d._kind === 'file') {
          const text = fileTexts[d.id]
          if (text) parts.push(`--- קובץ: ${d.fileName} ---\n${text}`)
        } else {
          const typeLabel = DOCUMENT_TYPE_CONFIG[d.documentType]?.label ?? d.documentType
          const docText = d.finalText || d.generatedText || ''
          if (docText) parts.push(`--- ${typeLabel} (${formatDate(d.createdAt)}) ---\n${docText}`)
        }
      }
    }
    if (notesText.trim()) {
      parts.push(`--- הערות / תיאור מהקלינאית ---\n${notesText.trim()}`)
    }
    return parts.join('\n\n')
  }

  function validate() {
    const combined = buildCombinedSourceText()
    // A selected patient file has no pre-extracted text yet — that happens at generate time.
    // So treat any selected file as "has content" for validation purposes.
    const hasSelectedFile = selectedDocIds.some((id) => priorDocs.find((d) => d.id === id)?._kind === 'file')
    if (!combined.trim() && !hasSelectedFile && !notesText.trim() && !(sessionStats?.count > 0)) {
      setFormError(
        meta.usesPriorDocs
          ? 'נא לבחור לפחות מסמך קודם אחד או להזין תיאור/הקלטה'
          : 'נא להקליט או להזין את ממצאי האבחון',
      )
      return false
    }
    // Scan notes text (the only user-editable part) for identifying info
    const privacy = checkForIdentifyingInfo(notesText)
    if (privacy.flagged) {
      setFormError(`⚠ ${privacy.reason}. אנא הסירי כל פרט מזהה לפני המשך.`)
      return false
    }
    // Also scan the full combined text (includes prior doc text) for hard blocks —
    // prior docs are already approved but a defensive full pass is cheap
    const combinedBlocks = findIdentifyingInfo(combined).filter((i) => i.level === 'block')
    if (combinedBlocks.length > 0) {
      setFormError(`⚠ ${combinedBlocks[0].reason} בטקסט המקור. אנא הסירי לפני המשך.`)
      return false
    }
    const names = findIdentifyingInfo(notesText).filter((i) => i.level === 'warn')
    if (names.length > 0 && nameWarning !== notesText) {
      setNameWarning(notesText)
      setFormError(
        `⚠ נראה שיש כאן שם: "${names[0].match}". אם זה שם — מחקי אותו. אם לא — לחצי שוב כדי להמשיך.`,
      )
      return false
    }
    setFormError(null)
    return true
  }

  async function handleGenerate() {
    if (!validate()) return
    try { await assertDraftAllowed(selectedPatientId) } catch (err) { setFormError(err.message); return }
    setIsGenerating(true)

    // Gather EVERYTHING for this patient, ordered by date: session notes + previous reports
    // + uploaded Patient Documents (text extracted now). Selection only filters docs/files.
    let gathered = { sources: [], failed: [], scanned: [], counts: { sessions: 0, documents: 0, files: 0 } }
    if (meta.usesPriorDocs && selectedPatientId) {
      try {
        gathered = await gatherPatientSources({
          patientId: selectedPatientId,
          docs: priorDocs.filter((d) => d._kind !== 'file'),
          files: priorDocs.filter((d) => d._kind === 'file'),
          selectedIds: new Set(selectedDocIds),
        })
      } catch (err) {
        console.error('kai: failed to gather patient sources', err)
        setFormError(`שגיאה בטעינת חומרי המטופל/ת: ${err.message}`)
        setIsGenerating(false)
        return
      }
    }
    const failedFiles = gathered.failed
    const scannedFiles = gathered.scanned
    const fitted = fitSourcesToBudget(gathered.sources)
    const sessionNotesCount = gathered.counts.sessions
    const sourceCount = fitted.length
    const sourceLabels = fitted.map((x) => x.label)

    const parts = []
    if (fitted.length > 0) parts.push(formatSources(fitted))
    if (notesText.trim()) parts.push(`--- הערות / תיאור מהקלינאית ---\n${notesText.trim()}`)
    const combinedSourceText = parts.join('\n\n')
    console.log(
      `kai: sourceText built — ${combinedSourceText.length} chars from ${sourceCount} sources ` +
      `(sessions=${gathered.counts.sessions}, documents=${gathered.counts.documents}, files=${gathered.counts.files}); ` +
      `truncated=${fitted.filter((x) => x.truncated).length}`,
    )
    if (!combinedSourceText.trim()) {
      if (failedFiles.length > 0) {
        setFormError(
          `לא הצלחנו לקרוא את הקבצים שנבחרו, ולכן לא נוצרה טיוטה:\n` +
          failedFiles.map((x) => `• ${x.name}: ${x.reason}`).join('\n'),
        )
      } else if (scannedFiles.length > 0) {
        setScanHint(true)   // show amber inline hint, not a scary red error
        setFormError(null)
      } else {
        setFormError('נא לבחור לפחות מסמך קודם אחד או להזין תיאור/הקלטה')
      }
      setIsGenerating(false)
      return
    }

    // Build source summary for draft footer
    const usedDocs = meta.usesPriorDocs ? priorDocs.filter((d) => selectedDocIds.includes(d.id)) : []
    const srcParts = []
    const asmts = usedDocs.filter((d) => d.documentType === DOCUMENT_TYPE.INITIAL_ASSESSMENT)
    const sess = usedDocs.filter((d) => d.documentType === DOCUMENT_TYPE.SESSION_SUMMARY)
    const uploadedFiles = usedDocs.filter((d) => d._kind === 'file')
    if (asmts.length > 0) srcParts.push('אבחון ראשוני')
    if (sess.length > 0) srcParts.push(`${sess.length} סיכומי מפגשים`)
    if (uploadedFiles.length > 0) srcParts.push(`${uploadedFiles.length} קבצים`)
    if (notesText.trim()) srcParts.push('הערות קלינאית')
    setSourceSummary({
      text:
        (srcParts.length > 0 ? `מבוסס על: ${srcParts.join(' + ')}` : 'מבוסס על הערות ידניות') +
        (failedFiles.length + scannedFiles.length > 0
          ? ` · ⚠ לא נקראו ולא נכללו: ${[...failedFiles.map((x) => `${x.name} (${x.reason})`), ...scannedFiles.map((n) => `${n} (סריקה ללא טקסט)`)].join('; ')}`
          : ''),
      isLowData: usedDocs.length + (notesText.trim() ? 1 : 0) <= 1,
    })
    try {
      const ctx = patient ? { ageRange: patient.ageRange, treatmentArea: patient.treatmentArea } : {}
      if (sessionNotesCount > 0) ctx.sessionCount = sessionNotesCount
      if (sourceCount > 0) { ctx.sourceCount = sourceCount; ctx.sourceLabels = sourceLabels }
      if (docType === DOCUMENT_TYPE.SERIES_SUMMARY) {
        ctx.seriesAudience = seriesAudience
        if (seriesAudience === 'other') ctx.audienceOtherText = audienceOtherText.trim()
      }
      const result = await generateClinicalDocument({
        documentType: docType,
        sourceText: combinedSourceText,
        patientContext: Object.keys(ctx).length > 0 ? ctx : undefined,
      })
      setDraft(result)
      setStep('draft')
    } catch (err) {
      console.error('kai: generateClinicalDocument failed:', err.message, err)
      if (err.status === 401) {
        // Session expired and refresh failed — save form state so it survives re-login
        try {
          localStorage.setItem(
            `kai_pending_${selectedPatientId}`,
            JSON.stringify({ selectedDocIds, notesText, seriesAudience, audienceOtherText, checkedPoints, savedAt: Date.now() }),
          )
        } catch {}
        setFormError('You were logged out, everything is saved. Login again to continue.')
      } else {
        setFormError(`שגיאה ביצירת הטיוטה: ${err.message}`)
      }
    } finally {
      setIsGenerating(false)
    }
  }

  async function handleSaveAndEdit() {
    if (!draft || !selectedPatientId) return
    setIsSaving(true)
    setSaveError(null)
    try {
      const saved = await createDocument(
        {
          patientId: selectedPatientId,
          documentType: docType,
          sourceDocuments: meta.usesPriorDocs ? selectedDocIds : [],
          sourceText: notesText.trim().slice(0, 2000) || null,
          generatedText: draft.generatedText,
          sections: draft.sections,
          validationResult: draft.validation ?? null,
        },
        clinician.id,
      )
      openDocumentEdit(saved.id)
    } catch (err) {
      console.error('kai: save clinical document failed', err)
      setSaveError(err instanceof ConsentMissingError ? err.message : `שמירת המסמך נכשלה (${err?.message ?? 'שגיאה'}). נסי שוב.`)
    } finally {
      setIsSaving(false)
    }
  }

  async function handleStartRecording() {
    setRecordError(null)
    try {
      await assertRecordingAllowed(selectedPatientId)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      audioChunksRef.current = []
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const mime = mediaRecorder.mimeType || 'audio/webm'
        const audioBlob = new Blob(audioChunksRef.current, { type: mime })
        if (audioBlob.size === 0) {
          setRecordError('לא נקלט קול מהמיקרופון. בדקי שהמיקרופון מחובר ולא מושתק.')
          return
        }
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
        await transcribeAndAppend(audioBlob, `recording.${ext}`)
      }
      mediaRecorder.start(250)
      mediaRecorderRef.current = mediaRecorder
      setIsRecording(true)
    } catch (err) {
      console.error('kai: mic failed', err)
      setRecordError(err instanceof ConsentMissingError ? err.message : 'לא ניתן לגשת למיקרופון. בדקי הרשאות בדפדפן.')
    }
  }

  function handleStopRecording() {
    mediaRecorderRef.current?.stop()
    setIsRecording(false)
  }

  async function handleUploadAudio(file) {
    if (!file) return
    setRecordError(null)
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!AUDIO_UPLOAD_EXTENSIONS.includes(ext)) {
      setRecordError('סוג הקובץ לא נתמך (mp3, m4a, ogg, wav, webm).')
      return
    }
    if (file.size > AUDIO_UPLOAD_MAX_BYTES) {
      setRecordError('הקובץ גדול מדי (מקסימום 25MB).')
      return
    }
    try { await assertRecordingAllowed(selectedPatientId) } catch (err) { setRecordError(err.message); return }
    await transcribeAndAppend(file, file.name)
  }

  async function handleUploadTextFile(file) {
    if (!file) return
    setFileExtractError(null)
    setUploadedFileName(null)
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!TEXT_UPLOAD_EXTENSIONS.includes(ext)) {
      setFileExtractError('אפשר להשתמש רק בקובצי Word (docx), טקסט (txt) ו-PDF עם טקסט. תמונות וסריקות לא נקראות ולא נשלחות.')
      return
    }
    if (file.size > TEXT_UPLOAD_MAX_BYTES) {
      setFileExtractError('הקובץ גדול מדי (מקסימום 10MB).')
      return
    }
    setIsExtractingFile(true)
    try {
      // read in the browser: the file is never uploaded
      const text = await extractTextLocally(file, file.name)
      if (text) {
        setNotesText((prev) => (prev ? `${prev}\n\n${text}` : text))
        setUploadedFileName(file.name)
        setFormError(null)
      }
    } catch (err) {
      console.error('kai: local text read failed:', err?.name)
      setFileExtractError(err instanceof NeedsManualEntry
        ? 'ה-PDF הוא כנראה סריקה (אין בו טקסט). סריקות לא נקראות ולא נשלחות. אפשר להעתיק את הטקסט לקובץ Word או txt.'
        : 'לא הצלחתי לקרוא את הקובץ. ייתכן שהוא פגום או מוגן בסיסמה.')
    } finally {
      setIsExtractingFile(false)
    }
  }

  async function transcribeAndAppend(audio, filename) {
    setIsTranscribing(true)
    try {
      await assertRecordingAllowed(selectedPatientId) // no recording / transcription without informed consent
      const formData = new FormData()
      formData.append('file', audio, filename)
      const { transcript } = await apiUpload('/transcribe', formData)
      if (transcript) {
        setNotesText((prev) => (prev ? `${prev}\n\n${transcript}` : transcript))
        setFormError(null)
      }
    } catch (err) {
      console.error('kai: transcribe failed:', err.message, err)
      if (err instanceof ConsentMissingError) { setRecordError(err.message); return }
      setRecordError(`התמלול נכשל: ${err.message}. הקלידי ידנית בשדה "${meta.notesLabel}" ולחצי לייצור הטיוטה.`)
    } finally {
      setIsTranscribing(false)
    }
  }

  if (!selectedPatientId) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={backToPatientWorkspace}
          className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה
        </button>
        <p className="text-sm text-red-600">לא נבחר מטופל.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {!wizard && (
        <button
          type="button"
          onClick={backToPatientWorkspace}
          className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה למטופל
        </button>
      )}

      {isLoading ? (
        <div className="h-12 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
      ) : loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      ) : patient ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-bold text-brand-700">
            {patient.displayCode}
          </span>
          <span className="text-sm text-slate-500">
            {patient.ageRange} · {patient.treatmentArea}
          </span>
        </div>
      ) : null}

      {/* ── Auto-generate: missing data ── */}
      {isAutoMode && autoMissingData && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-5 text-center space-y-3">
          <p className="text-sm font-semibold text-amber-800">
            אין מספיק נתונים ליצירה אוטומטית
          </p>
          <p className="text-xs text-amber-700">
            כדי שהמלאכית תוכל לכתוב בקשת המשך, יש צורך לפחות באבחון ראשוני אחד או סיכום מפגש אחד.
          </p>
          <button
            type="button"
            onClick={() => setAutoMissingData(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-50"
          >
            המשך ביצירה ידנית
          </button>
        </div>
      )}

      {/* ── Auto-generate: spinner while generating ── */}
      {step === 'generating' && (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-brand-200 bg-brand-50 px-6 py-10">
          <Loader2 className="h-9 w-9 animate-spin text-brand-500" aria-hidden="true" />
          <div className="text-center space-y-1">
            <p className="text-base font-semibold text-brand-800">מלאכית מנתחת את התיק הרפואי…</p>
            <p className="text-xs text-brand-600">קוראת אבחון וסיכומי מפגשים, ומכינה טיוטת בקשה מנומקת</p>
          </div>
        </div>
      )}

      {step === 'input' && !autoMissingData && (
        <section className="space-y-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">{meta.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
          </div>

          {docType === DOCUMENT_TYPE.SERIES_SUMMARY && (
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 space-y-3" dir="rtl">
              <p className="text-sm font-bold text-brand-800">לאיזה גורם מיועד הסיכום?</p>
              <p className="text-xs text-slate-600">מלאכית תשנה את הדגש והשפה בהתאם לנמען — אותן עובדות, מיקוד שונה.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { value: 'continuation', emoji: '🏥', label: 'המשך טיפול', desc: 'קופ"ח / ועדה — דגש קליני' },
                  { value: 'vaadat',       emoji: '🏫', label: 'ועדת חינוך',  desc: 'זכ"א / שילוב — דגש פדגוגי-למידה' },
                  { value: 'bituach_leumi', emoji: '📋', label: 'ביטוח לאומי', desc: 'נכות / קצבה — דגש תפקודי' },
                  { value: 'other',        emoji: '✏️', label: 'אחר',         desc: 'לנידון: כתבי את המטרה' },
                ].map(({ value, emoji, label, desc }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setSeriesAudience(value)}
                    className={`flex flex-col rounded-xl border p-3 text-right transition-colors ${
                      seriesAudience === value
                        ? 'border-brand-400 bg-white ring-2 ring-brand-300'
                        : 'border-slate-200 bg-white hover:border-brand-200 hover:bg-brand-50'
                    }`}
                  >
                    <span className="mb-1 text-xl" role="img" aria-hidden="true">{emoji}</span>
                    <span className="text-sm font-semibold text-slate-900">{label}</span>
                    <span className="mt-0.5 text-[11px] text-slate-500 leading-tight">{desc}</span>
                  </button>
                ))}
              </div>
              {seriesAudience === 'other' && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="shrink-0 text-sm font-medium text-slate-600">לנידון:</span>
                  <input
                    type="text"
                    value={audienceOtherText}
                    onChange={(e) => setAudienceOtherText(e.target.value)}
                    placeholder="גורם ביטוחי פרטי, מכון שיקומי, בית-ספר..."
                    className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    dir="rtl"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-caution-500 bg-caution-50 px-3 py-2.5 text-sm text-caution-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="font-medium">
              אין להזין שמות פרטיים, ת.ז, מספרי טלפון או כל פרט מזהה אחר.
            </p>
          </div>

          {autoFilled && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
              <span>מולא אוטומטית מהטיפולים הקודמים — אנא אמתי וערכי לפני יצירת הטיוטה.</span>
              <button type="button" onClick={() => setAutoFilled(false)} className="font-bold text-blue-500 hover:text-blue-700">×</button>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-[1fr_270px] lg:items-start">
            <div className="space-y-4">
              {meta.usesPriorDocs && sessionStats && (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    sessionStats.count > 0
                      ? 'border-green-200 bg-green-50 text-green-800'
                      : 'border-amber-300 bg-amber-50 text-amber-800'
                  }`}
                >
                  {sessionStats.count > 0
                    ? `הדוח ייבנה אוטומטית מ-${sessionStats.count} מפגשים שמורים (${sessionStats.chars.toLocaleString()} תווים) + הקבצים והמסמכים שנבחרו.`
                    : 'לא נמצאו הערות מפגש שמורות למטופל/ת. טקסט שהועלה במסך "סיכום מפגש" נשמר רק אחרי יצירת טיוטה ולחיצה על שמירה. אפשר גם להעלות קובץ כאן בשדה התיאור.'}
                </div>
              )}

              {meta.usesPriorDocs && (
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-800">
                      מסמכים קודמים שייכללו כבסיס ({selectedDocIds.length}/{priorDocs.length})
                    </h2>
                    {priorDocs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDocIds(
                            selectedDocIds.length === priorDocs.length ? [] : priorDocs.map((d) => d.id),
                          )
                        }
                        className="text-xs font-medium text-brand-700 hover:underline"
                      >
                        {selectedDocIds.length === priorDocs.length ? 'בטל בחירה' : 'בחר הכל'}
                      </button>
                    )}
                  </div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => pickDocsRef.current?.click()}
                      className="flex min-h-10 items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-700 hover:bg-brand-100"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" /> בחירת מסמך מהמחשב
                    </button>
                    <span className="text-xs text-slate-600">נקרא במכשיר בלבד, לא נשמר ולא עולה לענן.</span>
                  </div>
                  {pickDocsError && <p role="alert" className="mb-2 whitespace-pre-line text-xs text-red-600">{pickDocsError}</p>}
                  <input
                    ref={pickDocsRef}
                    type="file"
                    multiple
                    accept={LOCAL_DOC_ACCEPT}
                    className="hidden"
                    onChange={(e) => { handlePickDocs(e.target.files); e.target.value = '' }}
                  />
                  {priorDocs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      אין עדיין מסמכים — אפשר לבחור מסמך מהמחשב, או להקליט או להקליד ישירות למטה.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {priorDocs.map((d) => {
                        const checked = selectedDocIds.includes(d.id)
                        const isFile = d._kind === 'file'
                        const label = isFile
                          ? d.fileName
                          : (DOCUMENT_TYPE_CONFIG[d.documentType]?.label ?? d.documentType)
                        return (
                          <label
                            key={d.id}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                              checked
                                ? 'border-brand-300 bg-brand-50/50'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePriorDoc(d.id)}
                                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                              />
                              {isFile
                                ? <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                : <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              }
                              <span className="font-medium text-slate-800">{label}</span>
                              <span className="text-slate-400">{formatDate(d.createdAt)}</span>
                            </span>
                            {!isFile && <StatusBadge status={d.status} />}
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-5 text-center">
                <button
                  type="button"
                  onClick={isRecording ? handleStopRecording : handleStartRecording}
                  disabled={!isRecording && (isAudioBusy || consent.recordBlocked)}
                  className={`flex h-16 w-16 items-center justify-center rounded-full text-white shadow-md transition-all disabled:opacity-60 ${
                    isRecording
                      ? 'animate-pulse bg-red-600 hover:bg-red-700'
                      : 'bg-brand-600 hover:bg-brand-700'
                  }`}
                >
                  {isRecording ? <Square className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
                </button>
                <p className="text-sm font-medium text-slate-700">
                  {isRecording
                    ? 'מקליטה… לחצי שוב לעצירה ותמלול'
                    : isTranscribing
                      ? 'מתמללת את ההקלטה…'
                      : 'לחצי להקלטה חופשית'}
                </p>
                {isTranscribing && (
                  <span className="inline-flex items-center gap-1 text-xs text-brand-700">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    מעבדת שמע…
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={isAudioBusy || consent.recordBlocked}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  או העלאת קובץ שמע
                </button>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept={AUDIO_UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
                  className="hidden"
                  onChange={(e) => {
                    handleUploadAudio(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                {recordError && (
                  <p className="flex items-start gap-1 text-xs text-red-600">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {recordError}
                  </p>
                )}
              </div>

              <div>
                {/* Hint shown when files can't be read (scanned PDFs, unreadable Word) */}
                {scanHint && !notesText.trim() && (
                  <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
                    <p className="text-sm font-semibold text-amber-800">
                      לא הצלחתי לקרוא את הקבצים שבחרת (סריקה או Word לא נתמך).
                    </p>
                    <p className="mt-1 text-sm text-amber-700">
                      ↓ העתיקי-הדביקי את הטקסט, או כתבי תיאור קצר — ואני אצור טיוטה
                    </p>
                  </div>
                )}
                <label htmlFor="docNotes" className="mb-1 block text-sm font-medium text-slate-700">
                  {meta.notesLabel}
                </label>
                <textarea
                  id="docNotes"
                  rows={7}
                  value={notesText}
                  onChange={(e) => {
                    setNotesText(e.target.value)
                    setFormError(null)
                    if (e.target.value.trim()) setScanHint(false)
                  }}
                  placeholder={meta.notesPlaceholder}
                  className={`w-full resize-y rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
                    formError
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                      : (scanHint && !notesText.trim())
                        ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-500'
                        : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
                  }`}
                />
                {formError && (
                  <p className="mt-1 flex items-start gap-1 whitespace-pre-line text-xs text-red-600">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {formError}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => textFileInputRef.current?.click()}
                    disabled={isExtractingFile || isAudioBusy}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {isExtractingFile ? 'קוראת…' : 'קריאת קובץ מהמחשב (docx / txt / PDF)'}
                  </button>
                  {uploadedFileName && (
                    <span className="text-xs text-success-700">✓ {uploadedFileName}</span>
                  )}
                  {fileExtractError && (
                    <p className="text-xs text-red-600">{fileExtractError}</p>
                  )}
                </div>
                <input
                  ref={textFileInputRef}
                  type="file"
                  accept={TEXT_UPLOAD_EXTENSIONS.map((e) => `.${e}`).join(',')}
                  className="hidden"
                  onChange={(e) => {
                    handleUploadTextFile(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>

              {(() => {
                const needsDescription = scanHint && !notesText.trim()
                const buttonDisabled = isGenerating || isAudioBusy || needsDescription || consent.draftBlocked
                const buttonLabel = isGenerating
                  ? 'מייצרת טיוטה…'
                  : needsDescription
                    ? 'כתבי תיאור קצר כדי להמשיך ↑'
                    : 'צור/י טיוטת מסמך'
                return (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={buttonDisabled}
                      className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-70 ${
                        needsDescription
                          ? 'bg-amber-500 cursor-not-allowed'
                          : 'bg-brand-600 hover:bg-brand-700'
                      }`}
                    >
                      <Sparkles className="h-4 w-4" />
                      {buttonLabel}
                    </button>
                  </div>
                )
              })()}
            </div>

            <aside className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
              <h2 className="text-sm font-bold text-brand-800">{meta.checklistTitle}</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                תזכורת נוחה — אפשר לסמן תוך כדי דיבור.
              </p>
              <ul className="mt-3 space-y-2">
                {meta.checklist.map((item) => {
                  const checked = Boolean(checkedPoints[item.key])
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckedPoints((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                          checked
                            ? 'border-success-200 bg-success-50 text-success-700 line-through'
                            : 'border-white bg-white text-slate-700 hover:border-brand-200'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-success-600" />
                        ) : (
                          <EmptySquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        )}
                        <span>{item.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </aside>
          </div>
        </section>
      )}

      {step === 'draft' && draft && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {isAutoMode ? '✨ מלאכית הכינה טיוטה עבורך' : `טיוטת ${DOCUMENT_TYPE_CONFIG[docType]?.label}`}
              </h1>
              <p className="text-xs text-slate-500">
                שמרי את הטיוטה כדי לערוך סעיף-סעיף, לאשר ולייצא ל-Word או PDF.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setStep('input'); setAutoMissingData(false) }}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAutoMode ? 'ערוך ידנית' : 'חזרה לעריכת קלט'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {draft.sections.map((sec) => (
              <div key={sec.key} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <h3 className="mb-1.5 text-sm font-bold text-slate-700">{sec.label}</h3>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{sec.text}</p>
              </div>
            ))}
          </div>

          {/* Sources footer */}
          {sourceSummary && (
            <div className="space-y-1">
              {sourceSummary.isLowData && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  ⚠ מבוסס על מעט נתונים — נא לבדוק את הטיוטה בקפידה לפני אישור
                </p>
              )}
              <p className="text-xs text-slate-400">{sourceSummary.text}</p>
              {docType === DOCUMENT_TYPE.SERIES_SUMMARY && (() => {
                const audienceLabel = { continuation: 'המשך טיפול', vaadat: 'ועדת חינוך', bituach_leumi: 'ביטוח לאומי', other: audienceOtherText || 'אחר' }[seriesAudience]
                return <p className="text-xs text-brand-600">דגש: {audienceLabel}</p>
              })()}
            </div>
          )}

          {consent.recordReason && (
            <p role="alert" data-testid="consent-block" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
              {consent.recordReason} (הכפתורים חסומים עד להשלמת ההסכמה למעלה.)
            </p>
          )}

          {saveError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {saveError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleSaveAndEdit}
              disabled={isSaving}
              className="flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {isSaving ? 'שומרת…' : 'שמירה ומעבר לעריכה ואישור'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
