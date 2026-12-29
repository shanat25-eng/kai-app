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
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useAppView } from '../context/AppViewContext'
import { useConsentStatus, assertDraftAllowed, assertRecordingAllowed, ConsentMissingError } from '../api/consentGate'
import { saveSessionInput, loadSessionInput, clearSessionInput, saveProgress, clearProgress } from '../utils/wizardState'
import { getPatient } from '../api/patients'
import { getLocalPatientDetails } from '../utils/localPatientName'
import { createSession, updateSessionSourceText } from '../api/sessions'
import { createDocument } from '../api/documents'
import { apiUpload } from '../api/client'
import { extractTextLocally, NeedsManualEntry } from '../utils/localText'
import { DOCUMENT_TYPE } from '../constants/documentType'
import {
  generateTreatmentSummary,
  formatSummaryAsText,
  summaryToSections,
} from '../api/documentGeneration'
import { checkForIdentifyingInfo, findIdentifyingInfo } from '../utils/privacyGuard'
import { formatDate } from '../utils/formatDate'

const MAX_SOURCE_CHARS = 20000

const CHECKLIST_ITEMS = [
  { key: 'observed', label: 'מה נצפה אצל המטופל/ת' },
  { key: 'actions', label: 'אילו פעולות ותרגולים בוצעו' },
  { key: 'response', label: 'איך המטופל/ת הגיב/ה' },
  { key: 'goals', label: 'מה המטרות להמשך' },
]

export default function CreateSessionSummaryScreen() {
  const { clinician } = useAuth()
  const { selectedPatientId, backToPatientWorkspace, openDocumentEdit, wizard } = useAppView()
  const consent = useConsentStatus(selectedPatientId)
  const [inputReady, setInputReady] = useState(false) // saved input (autosave) has been loaded

  const [patient, setPatient] = useState(null)
  const [isLoadingPatient, setIsLoadingPatient] = useState(true)
  const [patientLoadError, setPatientLoadError] = useState(null)

  const [step, setStep] = useState('input') // 'input' | 'clarify' | 'draft' | 'saved'

  const [sessionDate, setSessionDate] = useState(() => todayIsoDate())
  const [sourceText, setSourceText] = useState('')
  const [checkedPoints, setCheckedPoints] = useState({})
  const [formErrors, setFormErrors] = useState({})

  const [draftSummary, setDraftSummary] = useState(null)
  const [savedDocumentId, setSavedDocumentId] = useState(null)

  const [clarifyQuestions, setClarifyQuestions] = useState([])
  const [clarifyAnswers, setClarifyAnswers] = useState({})

  const [isGenerating, setIsGenerating] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [nameWarning, setNameWarning] = useState(null)

  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordError, setRecordError] = useState(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])

  // Session row created automatically when a file is uploaded, so source_text is in the DB immediately
  const autoSessionIdRef = useRef(null)
  const [autoSaveStatus, setAutoSaveStatus] = useState(null) // null | 'saved' | 'error'
  const [isExtractingFile, setIsExtractingFile] = useState(false)
  const [fileExtractError, setFileExtractError] = useState(null)
  const [uploadedFileName, setUploadedFileName] = useState(null)

  const isAudioBusy = isRecording || isTranscribing

  useEffect(() => {
    let cancelled = false
    async function loadPatient() {
      if (!selectedPatientId) {
        setIsLoadingPatient(false)
        return
      }
      setIsLoadingPatient(true)
      setPatientLoadError(null)
      try {
        const result = await getPatient(selectedPatientId)
        if (cancelled) return
        setPatient(result)
        getLocalPatientDetails(result?.displayCode).catch(() => {}) // loads the on-device names so they are removed from text before it is saved
      } catch (err) {
        if (cancelled) return
        console.error('kai: failed to load patient in create-session-summary', err)
        setPatientLoadError('אירעה שגיאה בטעינת פרטי המטופל. חזרי למסך העבודה ונסי שוב.')
      } finally {
        if (!cancelled) setIsLoadingPatient(false)
      }
    }
    loadPatient()
    return () => {
      cancelled = true
    }
  }, [selectedPatientId])

  // Autosave of this step (date + what happened), encrypted in this browser only, so a refresh or going back loses nothing.
  useEffect(() => {
    let cancelled = false
    setInputReady(false)
    if (!selectedPatientId) return
    loadSessionInput(selectedPatientId).then((d) => {
      if (cancelled) return
      if (d) {
        if (d.sessionDate) setSessionDate(d.sessionDate)
        if (d.sourceText) setSourceText(d.sourceText)
        if (d.checkedPoints) setCheckedPoints(d.checkedPoints)
        if (d.savedDocumentId) setSavedDocumentId(d.savedDocumentId)
      }
      setInputReady(true)
    })
    return () => { cancelled = true }
  }, [selectedPatientId])

  useEffect(() => {
    if (!inputReady || !selectedPatientId) return
    if (!sourceText.trim() && !savedDocumentId) { clearSessionInput(selectedPatientId); return }
    const t = setTimeout(() => saveSessionInput(selectedPatientId, { sessionDate, sourceText, checkedPoints, savedDocumentId }), 600)
    return () => clearTimeout(t)
  }, [inputReady, selectedPatientId, sessionDate, sourceText, checkedPoints, savedDocumentId])

  function startOverFromSaved() {
    handleReset()
    clearSessionInput(selectedPatientId)
    clearProgress(selectedPatientId)
  }

  function validateInput() {
    const errors = {}
    if (!sessionDate) {
      errors.sessionDate = 'נא לבחור תאריך מפגש'
    } else if (sessionDate > todayIsoDate()) {
      errors.sessionDate = 'תאריך המפגש לא יכול להיות בעתיד'
    }
    if (!sourceText.trim()) {
      errors.sourceText = 'נא להקליט או להזין תיאור של מה שקרה במפגש'
    } else {
      const privacyCheck = checkForIdentifyingInfo(sourceText)
      if (privacyCheck.flagged) {
        errors.sourceText = `⚠ ${privacyCheck.reason}. אנא הסירי כל פרט מזהה לפני המשך.`
      }
    }
    setFormErrors(errors)
    if (Object.keys(errors).length > 0) return false

    const names = findIdentifyingInfo(sourceText).filter((i) => i.level === 'warn')
    if (names.length > 0 && nameWarning !== sourceText) {
      setNameWarning(sourceText)
      setFormErrors({
        sourceText: `⚠ נראה שיש כאן שם: "${names[0].match}". אם זה שם — מחקי אותו. אם לא — לחצי שוב כדי להמשיך.`,
      })
      return false
    }
    return true
  }

  async function handleGenerate() {
    if (!validateInput()) return
    setIsGenerating(true)
    try {
      await assertDraftAllowed(selectedPatientId)
      const result = await generateTreatmentSummary(sourceText)
      if (result.needsClarification) {
        setClarifyQuestions(result.questions)
        setClarifyAnswers({})
        setStep('clarify')
      } else {
        setDraftSummary(result)
        setStep('draft')
      }
    } catch (err) {
      console.error('kai: generation failed:', err.message, err)
      setFormErrors({ sourceText: err instanceof ConsentMissingError ? err.message : describeGenerationError(err) })
    } finally {
      setIsGenerating(false)
    }
  }

  async function handleSubmitClarifications(skipAnswers = false) {
    setIsGenerating(true)
    try {
      const clarifications = skipAnswers
        ? null
        : clarifyQuestions
            .map((q, i) => (clarifyAnswers[i]?.trim() ? `${q}\n${clarifyAnswers[i].trim()}` : ''))
            .filter(Boolean)
            .join('\n\n') || null

      const result = await generateTreatmentSummary(sourceText, clarifications)
      // הסיבוב השני תמיד מחזיר סיכום (השרת לא שואל פעמיים)
      setDraftSummary(result)
      setStep('draft')
    } catch (err) {
      console.error('kai: generation after clarification failed:', err.message, err)
      setFormErrors({ sourceText: describeGenerationError(err) })
      setStep('input')
    } finally {
      setIsGenerating(false)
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
        stream.getTracks().forEach((track) => track.stop())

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
      console.error('kai: microphone access failed', err)
      setRecordError(err instanceof ConsentMissingError ? err.message : describeMicError(err))
    }
  }

  function handleStopRecording() {
    mediaRecorderRef.current?.stop()
    setIsRecording(false)
  }

  async function handleUploadAudioFile(file) {
    if (!file) return
    setRecordError(null)

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!AUDIO_UPLOAD_EXTENSIONS.includes(extension)) {
      setRecordError('סוג הקובץ לא נתמך. ניתן להעלות קבצי mp3, m4a, ogg, wav או webm.')
      return
    }
    if (file.size > AUDIO_UPLOAD_MAX_BYTES) {
      setRecordError('הקובץ גדול מדי. הגודל המקסימלי הוא 25MB.')
      return
    }
    try { await assertRecordingAllowed(selectedPatientId) } catch (err) { setRecordError(err.message); return }
    await transcribeAndAppend(file, file.name)
  }

  // Persists the notes as a session right away (create once, then update the same row).
  async function autoSaveSession(text) {
    setAutoSaveStatus(null)
    if (!selectedPatientId || !clinician?.id) return
    // Same privacy rule as the normal save path: never persist text with hard identifying info
    const blocks = findIdentifyingInfo(text).filter((i) => i.level === 'block')
    if (blocks.length > 0) {
      setAutoSaveStatus('error')
      setFileExtractError(`⚠ ${blocks[0].reason} בקובץ. הטקסט לא נשמר בתיק — הסירי פרטים מזהים ונסי שוב.`)
      return
    }
    const stored = text.length > MAX_SOURCE_CHARS ? text.slice(0, MAX_SOURCE_CHARS) + '\n[... קוצר לאחסון]' : text
    try {
      if (autoSessionIdRef.current) {
        await updateSessionSourceText(autoSessionIdRef.current, { sourceText: stored })
      } else {
        const session = await createSession(
          { patientId: selectedPatientId, sessionDate: sessionDate > todayIsoDate() ? todayIsoDate() : sessionDate, inputMethod: 'typed', sourceText: stored },
          clinician.id,
        )
        autoSessionIdRef.current = session.id
      }
      console.log(`kai: auto-saved session notes (${stored.length} chars) for patient ${selectedPatientId}`)
      setAutoSaveStatus('saved')
    } catch (err) {
      console.error('kai: auto-save of uploaded file failed', err)
      setAutoSaveStatus('error')
      setFileExtractError(`הקובץ נקרא אך השמירה בתיק נכשלה (${err?.message ?? 'שגיאה'}). הטקסט לא ייכלל בדוחות עד שתישמר.`)
    }
  }

  async function handleUploadTextFile(file) {
    if (!file) return
    setFileExtractError(null)
    setUploadedFileName(null)

    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!TEXT_UPLOAD_EXTENSIONS.includes(ext)) {
      setFileExtractError('סוג קובץ לא נתמך. יש להעלות קובץ txt, pdf או docx.')
      return
    }
    if (file.size > TEXT_UPLOAD_MAX_BYTES) {
      setFileExtractError('הקובץ גדול מדי. הגודל המקסימלי הוא 10MB.')
      return
    }

    setIsExtractingFile(true)
    try {
      // read in the browser: the file is never uploaded
      const text = await extractTextLocally(file, file.name)
      const newText = sourceText.trim() ? `${sourceText.trim()}\n\n${text}` : text
      setSourceText(newText)
      setUploadedFileName(file.name)
      await autoSaveSession(newText)
      if (formErrors.sourceText) {
        setFormErrors((prev) => ({ ...prev, sourceText: null }))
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
      const { transcript, _mock } = await apiUpload('/transcribe', formData)

      setSourceText((prev) => (prev ? `${prev}\n\n${transcript}` : transcript))
      if (formErrors.sourceText) {
        setFormErrors((prev) => ({ ...prev, sourceText: null }))
      }
      if (_mock) {
        setRecordError('⚠ זהו תמלול לדוגמה (mock), לא תמלול אמיתי — בדקי את הגדרות ה-Backend.')
      }
    } catch (err) {
      console.error('kai: transcription failed:', err.message, err)
      if (err instanceof ConsentMissingError) { setRecordError(err.message); return }
      if (err?.demo) {
        setRecordError('במצב הדגמה אי אפשר להפוך הקלטה לטקסט, כי זה משתמש בשירות AI חיצוני. אפשר להקליד את התיאור בתיבה שמתחת.')
        return
      }
      setRecordError('לא הצלחנו להפוך את ההקלטה לטקסט, וההקלטה לא נשמרה. מה עושים: נסי להקליט שוב, או העלי קובץ שמע, או הקלידי את תיאור המפגש בתיבה שמתחת ולחצי "צרי טיוטת דוח".')
    } finally {
      setIsTranscribing(false)
    }
  }

  function toggleChecklistPoint(key) {
    setCheckedPoints((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function handleBackToEdit() {
    setStep('input')
  }

  function handleReset() {
    autoSessionIdRef.current = null
    setAutoSaveStatus(null)
    setSourceText('')
    setCheckedPoints({})
    setSessionDate(todayIsoDate())
    setDraftSummary(null)
    setSavedDocumentId(null)
    setFormErrors({})
    setSaveError(null)
    setRecordError(null)
    setFileExtractError(null)
    setUploadedFileName(null)
    setClarifyQuestions([])
    setClarifyAnswers({})
    setStep('input')
  }

  async function handleSaveDraft() {
    if (!draftSummary || !selectedPatientId) return
    setIsSaving(true)
    setSaveError(null)

    const savedSourceText =
      sourceText.length > MAX_SOURCE_CHARS
        ? sourceText.slice(0, MAX_SOURCE_CHARS) + '\n[... קוצר לאחסון]'
        : sourceText

    const generatedText = formatSummaryAsText(draftSummary)

    try {
      const session = autoSessionIdRef.current
        ? await updateSessionSourceText(autoSessionIdRef.current, { sourceText: savedSourceText, sessionDate })
        : await createSession(
            {
              patientId: selectedPatientId,
              sessionDate,
              inputMethod: 'typed',
              sourceText: savedSourceText,
            },
            clinician.id,
          )

      const savedDocument = await createDocument(
        {
          patientId: selectedPatientId,
          documentType: DOCUMENT_TYPE.SESSION_SUMMARY,
          sessionId: session.id,
          sourceText: null,
          generatedText,
          sections: summaryToSections(draftSummary),
          validationResult: draftSummary.validation ?? null,
        },
        clinician.id,
      )

      setSavedDocumentId(savedDocument.id)
      await saveSessionInput(selectedPatientId, { sessionDate, sourceText, checkedPoints, savedDocumentId: savedDocument.id })
      saveProgress(selectedPatientId, { step: 5, documentId: savedDocument.id })
      // straight to editing; the edit screen shows a small "saved" confirmation
      openDocumentEdit(savedDocument.id, { justSaved: true })
    } catch (err) {
      console.error('kai: failed to save session summary draft', err)
      setSaveError(`שמירת הטיוטה נכשלה (${err?.message ?? 'שגיאה לא ידועה'}). נסי שוב.`)
    } finally {
      setIsSaving(false)
    }
  }

  if (!selectedPatientId) {
    return (
      <div className="space-y-4">
        <BackLink onClick={backToPatientWorkspace} label="חזרה" />
        <ErrorCard message="לא נבחר מטופל. חזרי למסך המטופלים ובחרי מטופל." />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {!wizard && (
        <BackLink
          onClick={backToPatientWorkspace}
          label={step === 'saved' ? 'חזרה למסך העבודה' : 'חזרה למסך העבודה של המטופל'}
        />
      )}

      <PatientContextBar
        patient={patient}
        isLoading={isLoadingPatient}
        loadError={patientLoadError}
      />

      {step === 'input' && savedDocumentId && (
        <div data-testid="saved-draft-banner" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <span>הטיוטה מהטקסט הזה כבר נשמרה. הטקסט שכתבת נשמר כאן אוטומטית.</span>
          <span className="flex flex-wrap gap-2">
            <button type="button" onClick={() => openDocumentEdit(savedDocumentId)} className="min-h-11 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">המשך לעריכה</button>
            <button type="button" onClick={startOverFromSaved} className="min-h-11 rounded-lg border border-blue-300 bg-white px-4 text-sm font-semibold text-blue-800 hover:bg-blue-100">סיכום חדש מההתחלה</button>
          </span>
        </div>
      )}

      {step === 'input' && (
        <InputStep
          sessionDate={sessionDate}
          onSessionDateChange={setSessionDate}
          sourceText={sourceText}
          onSourceTextChange={(val) => {
            setSourceText(val)
            if (formErrors.sourceText) setFormErrors((prev) => ({ ...prev, sourceText: null }))
          }}
          checkedPoints={checkedPoints}
          onToggleChecklistPoint={toggleChecklistPoint}
          formErrors={formErrors}
          onGenerate={handleGenerate}
          draftBlocked={consent.draftBlocked}
          recordBlocked={consent.recordBlocked}
          consentReason={consent.recordReason}
          isGenerating={isGenerating}
          isRecording={isRecording}
          isTranscribing={isTranscribing}
          isAudioBusy={isAudioBusy}
          recordError={recordError}
          onStartRecording={handleStartRecording}
          onStopRecording={handleStopRecording}
          onUploadAudioFile={handleUploadAudioFile}
          isExtractingFile={isExtractingFile}
          fileExtractError={fileExtractError}
          uploadedFileName={uploadedFileName}
          onUploadTextFile={handleUploadTextFile}
        />
      )}

      {step === 'clarify' && (
        <ClarifyStep
          questions={clarifyQuestions}
          answers={clarifyAnswers}
          onAnswerChange={(i, val) => setClarifyAnswers((prev) => ({ ...prev, [i]: val }))}
          onSubmit={() => handleSubmitClarifications(false)}
          onSkip={() => handleSubmitClarifications(true)}
          isGenerating={isGenerating}
        />
      )}

      {step === 'draft' && draftSummary && (
        <DraftStep
          summary={draftSummary}
          sessionDate={sessionDate}
          onBackToEdit={handleBackToEdit}
          onReset={handleReset}
          onSave={handleSaveDraft}
          isSaving={isSaving}
          saveError={saveError}
        />
      )}

      {step === 'saved' && (
        <SavedStep
          onBackToWorkspace={backToPatientWorkspace}
          onCreateAnother={handleReset}
          onEditNow={() => openDocumentEdit(savedDocumentId)}
        />
      )}
    </div>
  )
}

function BackLink({ onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
    >
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  )
}

function PatientContextBar({ patient, isLoading, loadError }) {
  if (isLoading) {
    return (
      <div
        className="h-12 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
        aria-hidden="true"
      />
    )
  }
  if (loadError) return <ErrorCard message={loadError} />
  if (!patient) return <ErrorCard message="פרטי המטופל לא נמצאו." />
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-bold text-brand-700">
        {patient.displayCode}
      </span>
      <span className="text-sm text-slate-500">
        {patient.ageRange} · {patient.treatmentArea}
      </span>
    </div>
  )
}

// Plain-Hebrew explanations. Display text only; the technical detail stays in the console log.
function describeMicError(err) {
  const name = err?.name
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'הדפדפן הזה לא מאפשר הקלטה (או שהאתר לא נפתח בחיבור מאובטח). מה עושים: פתחי את K.ai בכרום או בספארי עדכניים, או העלי קובץ שמע, או הקלידי את התיאור בתיבה שמתחת.'
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'הדפדפן חסם את המיקרופון, ולכן ההקלטה לא התחילה. מה עושים: לחצי על סמל המנעול (או המיקרופון) שליד כתובת האתר בראש הדפדפן, בחרי "אפשר" למיקרופון, ולחצי שוב "התחלת הקלטה". אפשר גם להעלות קובץ שמע, או להקליד את התיאור בתיבה שמתחת.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'לא נמצא מיקרופון במכשיר. מה עושים: חברי מיקרופון או אוזניות עם מיקרופון ונסי שוב, או העלי קובץ שמע, או הקלידי את התיאור בתיבה שמתחת.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'המיקרופון תפוס על ידי תוכנה אחרת. מה עושים: סגרי תוכנות שמשתמשות במיקרופון (למשל שיחת וידאו) ונסי שוב, או הקלידי את התיאור בתיבה שמתחת.'
  }
  return 'לא הצלחנו להפעיל את המיקרופון. מה עושים: נסי שוב, או העלי קובץ שמע, או הקלידי את התיאור בתיבה שמתחת.'
}

function describeGenerationError(err) {
  if (err?.demo) return 'במצב הדגמה אי אפשר ליצור טיוטה, כי זה משתמש בשירות AI חיצוני. הטקסט שלך נשאר בתיבה.'
  const code = err?.status ? ` (קוד ${err.status})` : ''
  return `לא הצלחנו ליצור את הטיוטה${code}. הטקסט שלך נשמר כאן בתיבה ולא נמחק. מה עושים: המתיני רגע ולחצי שוב "צרי טיוטת דוח". אם זה חוזר, העתיקי את הטקסט לקובץ ופני לתמיכה.`
}

function InputStep({
  sessionDate,
  onSessionDateChange,
  sourceText,
  onSourceTextChange,
  checkedPoints,
  onToggleChecklistPoint,
  formErrors,
  onGenerate,
  draftBlocked,
  recordBlocked,
  consentReason,
  isGenerating,
  isRecording,
  isTranscribing,
  isAudioBusy,
  recordError,
  onStartRecording,
  onStopRecording,
  onUploadAudioFile,
  isExtractingFile,
  fileExtractError,
  uploadedFileName,
  onUploadTextFile,
}) {
  const audioFileInputRef = useRef(null)
  const textFileInputRef = useRef(null)

  return (
    <section aria-label="הזנת תיאור המפגש" className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">סיכום מפגש טיפולי חדש</h1>
        <p className="mt-1 text-sm font-semibold text-slate-800">
          <span className="rounded-md bg-brand-50 px-2 py-0.5 text-brand-700">סוג הדוח: סיכום מפגש טיפולי</span>
        </p>
        <p className="mt-2 text-sm text-slate-700">
          הקליטי בחופשיות או הקלידי מה קרה במפגש — K.ai תסדר את הכל לטיוטת סיכום מובנית ב-6 סעיפים.
        </p>
        <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-slate-800">
          <li><span className="font-bold text-brand-700">שלב 1:</span> הקלטה (או הקלדה)</li>
          <li><span className="font-bold text-brand-700">שלב 2:</span> לחיצה על "צרי טיוטת דוח"</li>
          <li><span className="font-bold text-brand-700">שלב 3:</span> בדיקת הטיוטה ושמירה</li>
        </ol>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-caution-500 bg-caution-50 px-3 py-2.5 text-sm text-caution-700">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium">
          אין להזין שמות, ת.ז, מספרי טלפון או כל פרט מזהה אחר בטקסט המפגש.
        </p>
      </div>

      {consentReason && (
        <p role="alert" data-testid="consent-block" className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{consentReason} (הכפתורים חסומים עד להשלמת ההסכמה למעלה.)
        </p>
      )}

      <div>
        <label htmlFor="sessionDate" className="mb-1 block text-sm font-medium text-slate-700">
          תאריך המפגש <span className="text-red-500">*</span>
        </label>
        <input
          id="sessionDate"
          type="date"
          value={sessionDate}
          onChange={(e) => onSessionDateChange(e.target.value)}
          max={todayIsoDate()}
          className={`w-full max-w-xs rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
            formErrors.sessionDate
              ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
              : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
          }`}
        />
        {formErrors.sessionDate && (
          <p className="mt-1 flex items-start gap-1 text-sm text-red-800" role="alert">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {formErrors.sessionDate}
          </p>
        )}
      </div>

      {/* פריסה דו-עמודתית: הקלטה + טקסט מימין, וצ'ק-ליסט תזכורת בצד משמאל */}
      <div className="grid gap-5 lg:grid-cols-[1fr_270px] lg:items-start">
        <div className="space-y-4">
          {/* כרטיס הקלטה מרכזי */}
          <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-6 text-center">
            <button
              type="button"
              onClick={isRecording ? onStopRecording : onStartRecording}
              disabled={!isRecording && (isAudioBusy || recordBlocked)}
              className={`flex min-h-16 w-full max-w-sm items-center justify-center gap-3 rounded-2xl px-8 py-4 text-xl font-bold text-white shadow-md transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                isRecording
                  ? 'bg-red-700 hover:bg-red-800 focus-visible:ring-red-700'
                  : 'bg-brand-700 hover:bg-brand-900 focus-visible:ring-brand-700'
              }`}
            >
              {isRecording ? (
                <Square className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Mic className="h-7 w-7" aria-hidden="true" />
              )}
              {isRecording ? 'עצירת הקלטה' : 'התחלת הקלטה'}
            </button>

            {/* סטטוס בטקסט + אייקון (לא רק צבע). הקורא-מסך מקריא שינויי מצב. */}
            <div role="status" aria-live="polite" className="min-h-6 space-y-1">
              {isRecording && (
                <p className="flex items-center justify-center gap-2 text-base font-bold text-red-800">
                  <span aria-hidden="true">●</span> מקליטה עכשיו. כשסיימת, לחצי "עצירת הקלטה".
                </p>
              )}
              {isTranscribing && (
                <p className="flex items-center justify-center gap-2 text-base font-bold text-brand-700">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  מעבדת את ההקלטה לטקסט… זה לוקח כמה שניות.
                </p>
              )}
              {!isRecording && !isTranscribing && (
                <p className="text-sm text-slate-700">
                  {sourceText.trim() ? 'אפשר להוסיף עוד הקלטה, או להמשיך ל"צרי טיוטת דוח".' : 'לחצי על הכפתור כדי להתחיל. אפשר לדבר בחופשיות.'}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => audioFileInputRef.current?.click()}
              disabled={isAudioBusy || recordBlocked}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              או העלאת קובץ שמע
            </button>
            <input
              ref={audioFileInputRef}
              type="file"
              accept={AUDIO_UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
              className="hidden"
              onChange={(e) => {
                onUploadAudioFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />

            {recordError && (
              <div role="alert" className="flex w-full items-start gap-2 rounded-lg border border-red-700 bg-red-50 px-3 py-2 text-start text-sm text-red-900">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p><span className="font-bold">שימי לב: </span>{recordError}</p>
              </div>
            )}
          </div>

          {/* טקסט המפגש (מתמלא מהתמלול, פתוח תמיד לעריכה או להקלדה ישירה) */}
          <div>
            <label htmlFor="sourceText" className="mb-1 block text-sm font-medium text-slate-700">
              תיאור המפגש <span className="text-red-500">*</span>
            </label>
            <textarea
              id="sourceText"
              rows={8}
              value={sourceText}
              onChange={(e) => onSourceTextChange(e.target.value)}
              placeholder="התמלול יופיע כאן אוטומטית (אפשר גם להקליד או להוסיף הקלטה נוספת)..."
              className={`w-full resize-y rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
                formErrors.sourceText
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500'
              }`}
            />
            {formErrors.sourceText ? (
              <p className="mt-1 flex items-start gap-1 text-sm text-red-800" role="alert">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {formErrors.sourceText}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-600">{sourceText.length} תווים</p>
            )}

            {/* העלאת קובץ טקסט */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => textFileInputRef.current?.click()}
                disabled={isExtractingFile || isAudioBusy}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isExtractingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isExtractingFile ? 'מחלצת טקסט מהקובץ…' : 'העלאת קובץ טקסט (.docx / .pdf / .txt)'}
              </button>
              <input
                ref={textFileInputRef}
                type="file"
                accept={TEXT_UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
                className="hidden"
                onChange={(e) => {
                  onUploadTextFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              {uploadedFileName && !fileExtractError && (
                <span className="flex items-center gap-1 text-xs text-success-700">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  נטען: {uploadedFileName}
                </span>
              )}
              {uploadedFileName && !fileExtractError && (
                <span className="w-full text-xs text-success-700">
                  {autoSaveStatus === 'saved'
                    ? 'הטקסט נשמר אוטומטית בתיק המטופל ויכלל בדוחות.'
                    : ''}
                </span>
              )}
              {fileExtractError && (
                <p className="flex items-start gap-1 text-xs text-red-600">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {fileExtractError}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating || isAudioBusy || draftBlocked}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-brand-700 px-6 py-3 text-base font-bold text-white transition-colors hover:bg-brand-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              {isGenerating ? 'מכינה את הטיוטה…' : 'צרי טיוטת דוח'}
            </button>
            <div role="status" aria-live="polite" className="min-h-5 text-sm font-medium text-slate-800">
              {isGenerating && (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  מכינה את הטיוטה. זה יכול לקחת עד דקה, נא לא לסגור את הדף.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* צ'ק-ליסט בצד — תזכורת נוחה בזמן ההקלטה כדי שלא יישכח כלום */}
        <aside
          aria-label="נקודות שכדאי להזכיר"
          className="rounded-xl border border-brand-200 bg-brand-50/50 p-4"
        >
          <h2 className="text-sm font-bold text-brand-800">נקודות שכדאי להזכיר</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            אפשר לסמן תוך כדי דיבור — לא חובה לענות על הכל.
          </p>
          <ul className="mt-3 space-y-2">
            {CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(checkedPoints[item.key])
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => onToggleChecklistPoint(item.key)}
                    className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                      checked
                        ? 'border-success-200 bg-success-50 text-success-700 line-through'
                        : 'border-white bg-white text-slate-700 hover:border-brand-200'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden="true" />
                    ) : (
                      <EmptySquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            דברי ברצף טבעי — K.ai יפצל ל-6 סעיפים, ובמה שלא הוזכר יכתוב "לא צוין בתיאור המפגש".
          </p>
        </aside>
      </div>
    </section>
  )
}

function ClarifyStep({ questions, answers, onAnswerChange, onSubmit, onSkip, isGenerating }) {
  const hasAnyAnswer = questions.some((_, i) => answers[i]?.trim())

  return (
    <section aria-label="שאלות הבהרה" className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">שאלות הבהרה</h1>
        <p className="mt-1 text-sm text-slate-500">
          K.ai זיהתה שחסר מידע לסיכום מלא. ענו על השאלות הבאות כדי לקבל תוצאה מדויקת יותר.
        </p>
      </div>

      <div className="space-y-4">
        {questions.map((question, i) => (
          <div key={i} className="rounded-xl border border-brand-200 bg-white px-4 py-3">
            <label
              htmlFor={`clarify-${i}`}
              className="mb-2 block text-sm font-medium text-slate-800"
            >
              {question}
            </label>
            <textarea
              id={`clarify-${i}`}
              rows={3}
              value={answers[i] ?? ''}
              onChange={(e) => onAnswerChange(i, e.target.value)}
              placeholder="הקלידי את תשובתך כאן…"
              className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onSkip}
          disabled={isGenerating}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          דלגי וצרי בכל זאת
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={isGenerating || !hasAnyAnswer}
          className="flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {isGenerating ? 'מייצרת סיכום…' : 'צרי סיכום עם ההבהרות'}
        </button>
      </div>
    </section>
  )
}

function DraftStep({
  summary,
  sessionDate,
  onBackToEdit,
  onReset,
  onSave,
  isSaving,
  saveError,
}) {
  return (
    <section aria-label="טיוטת הסיכום" className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">טיוטת סיכום מפגש</h1>
          <p className="mt-1 text-sm text-slate-700">
            מפגש מתאריך {formatDate(sessionDate)} · טיוטה טרם נשמרה
          </p>
        </div>
      </div>

      <div role="status" className="flex items-start gap-2 rounded-lg border border-success-600 bg-success-50 px-3 py-2.5 text-success-700">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="text-base font-bold">הטיוטה מוכנה. עברי עליה, ואם היא נראית טוב לחצי למטה על "שמירה והמשך לעריכה".</p>
      </div>

      {/* באנר הסבר שקוף על מקור הטיוטה. שלב 5: טקסט עודכן לנייטרלי — כבר לא
          "סטאב זמני", אבל עדיין לא כל הסעיפים מופרדים בנפרד ע"י ה-AI. */}
      <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm text-brand-700">
        <p>
          <span className="font-semibold">שימי לב:</span> הטיוטה נכתבה ע"י AI. אחרי השמירה אפשר לערוך כל סעיף ולאשר.
          {!summary.sectionsSeparated && ' חלק מהסעיפים עדיין לא מופרדים — התוכן המלא מופיע תחת "מה עלה במפגש".'}
        </p>
      </div>

      <SummarySection label="סיכום קצר" content={summary.shortSummary} />
      <SummarySection label="מה עלה במפגש" content={summary.whatHappened} />
      <SummarySection label="פעולות והתערבויות שבוצעו" content={summary.actions} />
      <SummarySection label="תגובת המטופל" content={summary.patientResponse} />
      <SummarySection label="מטרות להמשך" content={summary.futureGoals} />

      {/* שלב 6: אין העתקה/הורדה לפני אישור. ההעתקה עברה למסך העריכה, אחרי "קראתי ואני מאשרת". */}
      <p className="text-xs text-slate-500">העתקה והורדה יתאפשרו אחרי אישור המסמך.</p>

      {saveError && (
        <div
          role="alert"
          className="rounded-xl border-2 border-red-500 bg-red-50 px-4 py-4 text-red-800"
        >
          <div className="mb-2 flex items-center gap-2 font-bold">
            <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            שגיאה בשמירה
          </div>
          <pre className="whitespace-pre-wrap break-all text-sm leading-relaxed">{saveError}</pre>
        </div>
      )}

      {/* פעולות: חזרה לעריכה / איפוס / שמירה כטיוטה. אין כאן "אישור סופי" —
          זה יגיע בשלב 6 אחרי שיהיה מסך עריכה. כרגע השמירה מסמנת status='generated'. */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={onBackToEdit}
          className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
        >
          חזרה לעריכת המקור
        </button>
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          איפוס
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={isSaving}
          className="flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {isSaving ? 'שומרת…' : 'שמירה והמשך לעריכה'}
        </button>
      </div>
    </section>
  )
}

function SummarySection({ label, content, actionButton }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-700">{label}</h3>
        {actionButton ?? (
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
            נכתב ע"י AI
          </span>
        )}
      </div>
      <p className="whitespace-pre-wrap border-s-2 border-brand-200 ps-3 text-sm leading-relaxed text-slate-800">{content}</p>
    </div>
  )
}

function SavedStep({ onBackToWorkspace, onCreateAnother, onEditNow }) {
  return (
    <section
      aria-label="הטיוטה נשמרה"
      className="flex flex-col items-center gap-4 rounded-xl border border-success-100 bg-success-50 px-6 py-16 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-100">
        <Check className="h-6 w-6 text-success-700" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h2 className="text-base font-bold text-success-700">הטיוטה נשמרה בהצלחה</h2>
        <p className="max-w-sm text-sm text-slate-600">
          המסמך נוסף להיסטוריית המטופל בסטטוס "טיוטה".
        </p>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onCreateAnother}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          יצירת טיוטה נוספת
        </button>
        <button
          type="button"
          onClick={onBackToWorkspace}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          חזרה למסך העבודה של המטופל
        </button>
        <button
          type="button"
          onClick={onEditNow}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          לעריכה ואישור
        </button>
      </div>
    </section>
  )
}

function ErrorCard({ message }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  )
}

// ---- עזרים ----

const AUDIO_UPLOAD_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'wav', 'webm']
const AUDIO_UPLOAD_MAX_BYTES = 25 * 1024 * 1024

const TEXT_UPLOAD_EXTENSIONS = ['txt', 'pdf', 'docx']
const TEXT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

function todayIsoDate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
