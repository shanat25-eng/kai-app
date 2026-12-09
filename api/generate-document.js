import { requireAuthenticatedUser } from './_auth.js'
import { validateTranscript } from '../server/validation.js'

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
    role: 'הכיני טיוטת בקשה מקצועית ומנומקת להמשך טיפול בקלינאות תקשורת בישראל (לקופת חולים / ועדה / מכון להתפתחות הילד) על בסיס התיעוד הקליני שצורף בלבד.',
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע וסיבת הפניה' },
      { key: 'cooperationAndParents', label: 'התנהגות בזמן הטיפול ושיתוף פעולה של ההורים' },
      { key: 'treatmentGoals', label: 'מטרות הטיפול שנקבעו' },
      { key: 'progressDescription', label: 'תיאור ההתקדמות במטרות הטיפול' },
      { key: 'remainingGapsAndJustification', label: 'פערים שנותרו ונימוק קליני להמשך טיפול' },
      { key: 'recommendationsAndScope', label: 'המלצות והיקף הטיפול המבוקש' },
    ],
  },
  placement_committee: {
    title: 'חוות דעת לוועדת פילוח / זכאות ואפיון',
    role: `הכיני חוות דעת מקצועית לוועדת פילוח / זכאות ואפיון בישראל, על בסיס תיעוד קליני של קלינאית תקשורת בלבד.
הטקסט מיועד לאנשי חינוך, הורים וחברי ועדה — לא רק לקלינאים. כתבי בעברית פשוטה, ברורה ורשמית.

כלל מיוחד לסעיף "תפקוד במסגרת חינוכית": כתבי רק מידע שמופיע במפורש במסמכים (מובנות בגן/כיתה, השתתפות, קשרים חברתיים, השפעה על קריאה/כתיבה). אם אין מידע — כתבי בדיוק: "לא נמצא מידע במסמכים על תפקוד במסגרת — נא להשלים ידנית". אל תמציאי קשיים חברתיים, הימנעות מדיבור או בעיות למידה שלא נכתבו.

כלל מיוחד לסעיף "המלצת הקלינאית": כתבי בדיוק: "המלצת הקלינאית: ____" — הקלינאית תמלא זאת בעצמה. אל תמלאי את ההמלצה מדעתך.`,
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע כללי וסיבת ההפניה לוועדה' },
      { key: 'clinicalFindings', label: 'ממצאים קליניים — שפה, דיבור ותקשורת' },
      { key: 'educationalFunctioning', label: 'תפקוד במסגרת חינוכית' },
      { key: 'impactOnLearning', label: 'השפעה על הלמידה וההתפתחות' },
      { key: 'clinicianRecommendation', label: 'המלצת הקלינאית' },
    ],
  },
}

const MISSING_FALLBACK = 'לא נמצא מידע במסמכים — נא להשלים ידנית'

function buildSystemPrompt(template) {
  const keysSpec = template.sections.map((s) => `- "${s.key}": ${s.label}`).join('\n')
  return `את עוזרת תיעוד קליני לקלינאיות תקשורת בישראל. כתבי תמיד בגוף נקבה.
${template.role}

כללי ברזל — חובה לקיים:
1. המצאה אסורה לחלוטין: השתמשי אך ורק במידע שמופיע במפורש בחומר המקור. אל תמציאי הפרעות, ליקויים, ממצאים פונטיים, מטרות, תאריכים, ציונים, גילאים או עובדות שלא נכתבו.
2. מידע חסר: אם אין מידע לסעיף — כתבי בדיוק: "${MISSING_FALLBACK}". אל תשלימי מדעתך.
3. פונטיקה פשוטה — ללא IPA: אל תשתמשי בסימולים /ʃ/ /tʃ/ /dʒ/ וכד׳. השתמשי בסימון עברי פשוט: ש, צ׳, ג׳, ז׳.
4. עברית פשוטה וברורה: הטקסט מיועד לרופאים ראשוניים, קופות חולים, מוסדות חינוך וביטוח לאומי — ללא ז׳רגון מקצועי צפוף.
5. פרטיות: אל תוסיפי שמות אמיתיים או מזהים; השתמשי ב"המטופל/ת" או בקוד אם הוזכר.
6. ללא עיצוב: בלי כוכביות, אימוג׳ים, או חזרה על כותרת הסעיף בתוך התוכן.

החזרי JSON תקין בלבד עם המפתח "sections" הכולל בדיוק את המפתחות הבאים (מחרוזת לכל מפתח):
${keysSpec}`
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const authUser = await requireAuthenticatedUser(req, res)
  if (!authUser) return

  const { documentType, sourceText, patientContext } = req.body ?? {}
  const template = DOC_TEMPLATES[documentType]
  if (!template) {
    return res.status(400).json({ error: 'סוג מסמך לא נתמך' })
  }
  if (!sourceText || typeof sourceText !== 'string' || !sourceText.trim()) {
    return res.status(400).json({ error: 'נא להזין תיאור או לבחור מסמכי מקור' })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return res.status(503).json({ error: 'המערכת אינה מוגדרת עדיין (חסר OPENAI_API_KEY)' })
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
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.25,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt(template) },
          { role: 'user', content: userMessage },
        ],
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      console.error('OpenAI generate-document error:', resp.status, errText.slice(0, 300))
      return res.status(502).json({ error: 'שגיאה בקבלת תשובה משירות ה-AI' })
    }

    const data = await resp.json()
    const raw = data?.choices?.[0]?.message?.content ?? '{}'
    let parsed = {}
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = {}
    }

    const secObj = parsed?.sections && typeof parsed.sections === 'object' ? parsed.sections : parsed
    const sections = template.sections.map((s) => {
      const val =
        typeof secObj?.[s.key] === 'string' && secObj[s.key].trim()
          ? secObj[s.key].trim()
          : MISSING_FALLBACK
      return {
        key: s.key,
        label: s.label,
        aiText: val,
        text: val,
      }
    })

    const generatedText = sections
      .map((s) => `${s.label}\n${'-'.repeat(Math.max(s.label.length, 3))}\n${s.text}`)
      .join('\n\n')

    return res.status(200).json({ sections, generatedText, validation })
  } catch (err) {
    console.error('generate-document failed:', err)
    return res.status(500).json({ error: 'שגיאה פנימית ביצירת המסמך' })
  }
}
