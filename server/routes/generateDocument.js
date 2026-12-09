import { Router } from 'express'
import { getOpenAIClient } from '../lib/openaiClient.js'
import { validateTranscript } from '../validation.js'

const router = Router()

const DOC_TEMPLATES = {
  initial_assessment: {
    title: 'אבחון ראשוני — שפה ודיבור',
    role: 'הכן טיוטת דוח אבחון ראשוני מקצועית בקלינאות תקשורת בישראל (סגנון מכון להתפתחות הילד / קופת חולים) על בסיס תיאור הקלינאית בלבד.',
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע כללי וסיבת ההפניה' },
      { key: 'generalImpression', label: 'התרשמות כללית ושיתוף פעולה במפגש' },
      { key: 'languageFindings', label: 'ממצאי אבחון — הבנה והבעת שפה' },
      { key: 'speechAndOralFindings', label: 'ממצאי אבחון — מובנות דיבור, היגוי ותפקודי פה' },
      { key: 'clinicalSummary', label: 'סיכום קליני' },
      { key: 'recommendationsAndGoals', label: 'המלצות ומטרות ראשוניות לטיפול' },
    ],
  },
  series_summary: {
    title: 'דוח סיכום טיפול שפה ודיבור',
    role: 'הכן טיוטת דוח סיכום סדרת טיפולים מקצועית בקלינאות תקשורת בישראל (סגנון קופת חולים / התפתחות הילד) על בסיס סיכומי המפגשים, האבחון והערות הקלינאית שצורפו בלבד.',
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע כללי וסיבת ההפניה לטיפול' },
      { key: 'cooperationAndParents', label: 'שיתוף הפעולה ומעורבות ההורים' },
      { key: 'treatmentGoals', label: 'מטרות הטיפול שנקבעו לסדרה' },
      { key: 'courseAndProgress', label: 'מהלך הטיפול ומידת ההתקדמות במטרות' },
      { key: 'summaryAndRecommendations', label: 'סיכום והמלצות' },
    ],
  },
  continuation_request: {
    title: 'בקשת המשך טיפול שפה ודיבור',
    role: 'הכן טיוטת בקשה מקצועית ומנומקת להמשך טיפול בקלינאות תקשורת בישראל (לקופת חולים / ועדה / מכון להתפתחות הילד) על בסיס התיעוד הקליני שצורף בלבד.',
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע וסיבת הפניה' },
      { key: 'cooperationAndParents', label: 'התנהגות בזמן הטיפול ושיתוף פעולה של ההורים' },
      { key: 'treatmentGoals', label: 'מטרות הטיפול שנקבעו' },
      { key: 'progressDescription', label: 'תיאור ההתקדמות במטרות הטיפול' },
      { key: 'remainingGapsAndJustification', label: 'פערים שנותרו ונימוק קליני להמשך טיפול' },
      { key: 'recommendationsAndScope', label: 'המלצות והיקף הטיפול המבוקש' },
    ],
  },
}

const MISSING_FALLBACK = 'לא צוין בתיאור'

function buildSystemPrompt(template) {
  const keysSpec = template.sections.map((s) => `- "${s.key}": ${s.label}`).join('\n')
  return `אתה עוזר תיעוד קליני לקלינאיות תקשורת בישראל.
${template.role}

כללי ברזל:
1. כתוב אך ורק על בסיס המידע שסופק. אל תמציא אבחנות, בדיקות, ציונים, גילאים, תאריכים או עובדות שלא נכתבו במפורש.
2. אם חסר מידע לסעיף מסוים — כתוב בדיוק: "${MISSING_FALLBACK}".
3. שפה קלינית עברית מקצועית, עשירה, ברורה ותקנית (בסגנון דוחות התפתחות הילד בישראל). בלי אימוג'ים, בלי כוכביות, בלי חזרה על כותרת הסעיף בתוך התוכן.
4. שמור על פרטיות: אל תוסיף שמות אמיתיים או מזהים; התייחס כ"המטופל/ת" או לפי הקוד אם הוזכר.

החזר JSON תקין בלבד עם המפתח "sections" הכולל בדיוק את המפתחות הבאים (מחרוזת לכל מפתח):
${keysSpec}`
}

// POST /api/generate-document
router.post('/', async (req, res) => {
  const { documentType, sourceText, patientContext } = req.body ?? {}

  const template = DOC_TEMPLATES[documentType]
  if (!template) {
    return res.status(400).json({ error: 'סוג מסמך לא נתמך' })
  }
  if (!sourceText || typeof sourceText !== 'string' || !sourceText.trim()) {
    return res.status(400).json({ error: 'נא להזין תיאור או לבחור מסמכי מקור' })
  }

  const openai = getOpenAIClient()
  if (!openai) {
    return res.status(503).json({ error: 'OPENAI_API_KEY is not configured' })
  }

  const trimmed = sourceText.trim()
  const validation = validateTranscript(trimmed)

  const contextLines = []
  if (patientContext?.ageRange) contextLines.push(`קבוצת גיל: ${patientContext.ageRange}`)
  if (patientContext?.treatmentArea) contextLines.push(`תחום טיפול: ${patientContext.treatmentArea}`)
  const userMessage =
    (contextLines.length > 0 ? `פרטי רקע כלליים (לא מזהים):\n${contextLines.join(' | ')}\n\n` : '') +
    `חומר המקור מהקלינאית:\n${trimmed}`

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(template) },
        { role: 'user', content: userMessage },
      ],
    })

    const raw = completion.choices[0]?.message?.content ?? '{}'
    let parsed = {}
    try { parsed = JSON.parse(raw) } catch { parsed = {} }

    const secObj = parsed?.sections && typeof parsed.sections === 'object' ? parsed.sections : parsed
    const sections = template.sections.map((s) => {
      const val =
        typeof secObj?.[s.key] === 'string' && secObj[s.key].trim()
          ? secObj[s.key].trim()
          : MISSING_FALLBACK
      return { key: s.key, label: s.label, aiText: val, text: val }
    })

    const generatedText = sections
      .map((s) => `${s.label}\n${'-'.repeat(Math.max(s.label.length, 3))}\n${s.text}`)
      .join('\n\n')

    return res.status(200).json({ sections, generatedText, validation })
  } catch (err) {
    console.error('kai-server: generate-document failed', err)
    return res.status(502).json({ error: 'שגיאה ביצירת המסמך', detail: err.message })
  }
})

export default router
