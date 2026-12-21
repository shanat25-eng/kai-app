import { requireAuthenticatedUser } from './_auth.js'
import { validateTranscript } from '../server/validation.js'

const DOC_TEMPLATES = {
  initial_assessment: {
    title: 'אבחון ראשוני — שפה ודיבור',
    role: `הכן דוח אבחון ראשוני מקצועי בקלינאות תקשורת בישראל (סגנון מכון להתפתחות הילד / קופת חולים) על בסיס תיאור הקלינאית בלבד.

כלל מיוחד לסעיף "המלצות לוועדה / מסגרת חינוכית": כתבי רק אם מופיע מידע מפורש בתיאור על הפניה לוועדה, תפקוד במסגרת חינוכית או בקשה ממסגרת. אם אין מידע — כתבי בדיוק: "לא נמצא מידע במסמכים — נא להשלים ידנית". אל תמציאי קשיים חברתיים, הימנעות מדיבור או בעיות למידה שלא נכתבו.`,
    sections: [
      { key: 'backgroundAndReferral', label: 'רקע כללי וסיבת ההפניה' },
      { key: 'generalImpression', label: 'התרשמות כללית ושיתוף פעולה במפגש' },
      { key: 'languageFindings', label: 'ממצאי אבחון — הבנה והבעת שפה' },
      { key: 'speechAndOralFindings', label: 'ממצאי אבחון — מובנות דיבור, היגוי ותפקודי פה' },
      { key: 'clinicalSummary', label: 'סיכום קליני' },
      { key: 'recommendationsAndGoals', label: 'המלצות ומטרות ראשוניות לטיפול' },
      { key: 'committeeRecommendations', label: 'המלצות לוועדה / מסגרת חינוכית' },
    ],
  },
  series_summary: {
    title: 'דוח סיכום סדרת טיפולים',
    // role is set dynamically by buildSeriesSummaryRole() based on audience
    role: `הכן דוח סיכום סדרת טיפולים מקצועי בקלינאות תקשורת בישראל, על בסיס סיכומי המפגשים, האבחון והערות הקלינאית שצורפו בלבד.
כתבי בשפה פשוטה וברורה המובנת גם לאנשי חינוך, הורים וחברי ועדה — לא רק לקלינאים.

כלל מיוחד לסעיפי "מה השתפר" ו"מה עדיין לא הושג": כתבי דוגמאות אמיתיות ומפורשות מהתיעוד (מה הילד/ה עשה/תה, אמר/ה, הצליח/ה). אל תכתבי "התקדמות ניכרת" ללא דוגמה קונקרטית מהמסמכים. אם אין דוגמאות בתיעוד — כתבי: "לא נמצא מידע במסמכים — נא להשלים ידנית".

כלל מיוחד לסעיף "פיענוח המלצות": תרגמי את ההמלצות הקליניות לשפה יומיומית — מה זה אומר לגן/כיתה, מה זה אומר לבית, מה זה אומר לוועדה. לא "מומלץ המשך טיפול" בלבד — כתבי למה, כמה, ומה המטרה. אין להמציא מספר מפגשים שלא ציינה הקלינאית.

כלל מיוחד לסעיף "המלצת הקלינאית": כתבי בדיוק: "המלצת הקלינאית: ____" — הקלינאית תמלא זאת בעצמה. אל תמלאי את ההמלצה מדעתך.`,
    sections: [
      { key: 'treatmentGoalsAtStart', label: 'מטרות הטיפול בתחילת הסדרה' },
      { key: 'progressWithExamples', label: 'מה השתפר — עם דוגמאות מהתיעוד' },
      { key: 'remainingGapsWithExamples', label: 'מה עדיין לא הושג — עם דוגמאות מהתיעוד' },
      { key: 'recommendationsDecoded', label: 'פיענוח המלצות — בשפה פשוטה לגן / לבית / לוועדה' },
      { key: 'clinicianRecommendation', label: 'המלצת הקלינאית' },
    ],
  },
  continuation_request: {
    title: 'בקשה להמשך סדרת טיפולים',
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
}

const MISSING_FALLBACK = 'לא נמצא מידע במסמכים — נא להשלים ידנית'

const SERIES_SUMMARY_BASE_RULES = `
כלל מיוחד לסעיפי "מה השתפר" ו"מה עדיין לא הושג": כתבי דוגמאות אמיתיות ומפורשות מהתיעוד. אם אין דוגמאות — כתבי: "${MISSING_FALLBACK}".
כלל מיוחד לסעיף "פיענוח המלצות": תרגמי את ההמלצות לשפה יומיומית המתאימה לקהל היעד. אין להמציא מספר מפגשים.
כלל מיוחד לסעיף "המלצת הקלינאית": כתבי בדיוק: "המלצת הקלינאית: ____" — הקלינאית תמלא זאת בעצמה.

כלל איכות שפה — חובה:
- השתמשי במונחים קליניים מדויקים: היגוי, שפה, תחביר, אוצר מילים, מובנות דיבור, תפקוד פדגוגי, הבנת שפה, הבעת שפה. אין להמציא מינוח.
- אם המונח לא ברור — העדיפי את המילים של הקלינאית עצמה מהתיעוד.
- אין ביטויי AI גנריים: "הפגין שיפור ניכר", "התקדמות מרשימה", "חרג מהנורמה" — אלא אם כתוב כך בתיעוד.
- טון רשמי-ביורוקרטי עבור משרד החינוך וביטוח לאומי; טון מקצועי-ברור עבור קופת חולים.
- עדיפה פשטות נכונה על פני מורכבות מומצאת. אם ספק — כתבי "${MISSING_FALLBACK}".`

function buildSeriesSummaryRole(patientContext) {
  const audience = patientContext?.seriesAudience ?? 'continuation'
  const otherPurpose = patientContext?.audienceOtherText ?? ''

  const audiencePreamble = {
    continuation: `הכן דוח סיכום סדרת טיפולים המיועד לצורך **המשך טיפול** (קופת חולים / ועדה / מכון להתפתחות הילד).
דגש עיקרי — **קליני**: מה השתפר מבחינה קלינית, מה עדיין לא הושג ומדוע, ולמה נדרש המשך טיפול. הסברי את הפגיעה הקלינית המתמשכת שמצדיקה טיפול נוסף.
שפה: מקצועית-רפואית, מתאימה לקופת חולים ולוועדה.`,

    vaadat: `הכן דוח סיכום סדרת טיפולים המיועד לוועדת זכאות / שילוב במשרד החינוך (ועדת זכ"א / שילוב).
דגש עיקרי — **חינוכי-פדגוגי**: כיצד הקשיים משפיעים על תפקוד הילד/ה בכיתה, השתתפות בלמידה, הקשבה, הבנת הוראות, תקשורת עם המורה והחברים. מה הילד/ה צריכ/ה כדי ללמוד טוב יותר.
חשוב: אל תתמקדי בהיגוי בלבד — תארי את ההשפעה הרחבה על הלמידה. הוועדה מחפשת: מה מגביל את הילד/ה בכיתה, ומה יעזור לה/ו ללמוד.
שפה: רשמית-ביורוקרטית המתאימה למשרד החינוך.`,

    bituach_leumi: `הכן דוח סיכום סדרת טיפולים המיועד לביטוח לאומי (תביעת נכות / קצבה / שיקום).
דגש עיקרי — **תפקודי-יומיומי**: מה הילד/ה אינ/ה מסוגל/ת לעשות בכוחות עצמ/ה, מגבלות בתפקוד היומיומי (שיחה, הבנה, בקשת עזרה, קשרים חברתיים). תארי מה קורה בפועל.
חשוב: השתמשי בשפה פונקציונלית מדויקת המדברת על מגבלות בחיי היומיום. ביטוח לאומי מחפש: מה הילד/ה לא יכול/ה לעשות ביחס לבני/בנות גילה.
שפה: פורמלית, ענייניות, ללא ז'רגון קליני צפוף.`,

    other: `הכן דוח סיכום סדרת טיפולים המיועד לצורך: ${otherPurpose || 'לא פורש'}.
הוסיפי דגש על הנקודות שהכי רלוונטיות למטרה זו, ובחרי שפה המתאימה לנמען.`,
  }

  const preamble = audiencePreamble[audience] ?? audiencePreamble.continuation
  return `${preamble}

על בסיס סיכומי המפגשים, האבחון והערות הקלינאית שצורפו בלבד. עובדות מהתיעוד בלבד — לא להמציא.
${SERIES_SUMMARY_BASE_RULES}`
}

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
  let template = DOC_TEMPLATES[documentType]
  if (!template) {
    return res.status(400).json({ error: 'סוג מסמך לא נתמך' })
  }
  if (documentType === 'series_summary') {
    template = { ...template, role: buildSeriesSummaryRole(patientContext) }
  }

  if (!sourceText || typeof sourceText !== 'string' || !sourceText.trim()) {
    return res.status(400).json({ error: 'נא להזין תיאור או לבחור מסמכי מקור' })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return res.status(503).json({ error: 'המערכת אינה מוגדרת עדיין (חסר OPENAI_API_KEY)' })
  }

  const trimmed = sourceText.trim()


  const sourceCount = Number(patientContext?.sourceCount) || 0
  const sourceLabels = Array.isArray(patientContext?.sourceLabels) ? patientContext.sourceLabels.slice(0, 60) : []
  const multiSourceRule = sourceCount > 1
    ? `\n\nחומר המקור מורכב מ-${sourceCount} מקורות נפרדים, מסודרים לפי תאריך (מסומנים "מקור i/${sourceCount}"):\n${sourceLabels.map((l, i) => `${i + 1}. ${l}`).join('\n')}\nחובה: בנו את הדוח מכל המקורות יחד. בסעיפי "מה השתפר" ו"מה עדיין לא הושג" הביאי עובדות ודוגמאות ממספר מקורות שונים (לא רק מהראשון או מהאחרון), ושימי לב להתפתחות לאורך הזמן. אם מקורות סותרים — ציינו זאת. אל תתעלמי מאף מקור שיש בו מידע רלוונטי.`
    : ''
  const sessionCount = Number(patientContext?.sessionCount) || 0
  const sessionRule = sessionCount > 0
    ? `\n\nחשוב מאוד: בחומר המקור מצורפים ${sessionCount} מפגשי טיפול עם הערות הקלינאית (מסומנים "פרטי מפגש, שלב 1"). אסור לכתוב "${MISSING_FALLBACK}" בסעיפים המבוססים על המפגשים (מטרות, מה השתפר, מה עדיין לא הושג, פיענוח המלצות, התקדמות, פערים, רקע). חובה לחלץ מההערות דוגמאות קונקרטיות — מה הילד/ה עשה/אמר/הצליח/התקשה, ובאילו מפגשים. אם ההערות דלות — סכמי במילים שלהן את מה שכן כתוב, ואל תכתבי שאין מידע. רק סעיפים שדורשים מידע שאינו מופיע כלל (למשל המלצת הקלינאית, המלצות לוועדה) רשאים להיות ריקים.`
    : ''
  const validation = validateTranscript(trimmed)

  const contextLines = []
  if (patientContext?.ageRange) contextLines.push(`קבוצת גיל: ${patientContext.ageRange}`)
  if (patientContext?.treatmentArea) contextLines.push(`תחום טיפול: ${patientContext.treatmentArea}`)
  const userMessage =
    (contextLines.length > 0 ? `פרטי רקע כלליים (לא מזהים):\n${contextLines.join(' | ')}\n\n` : '') +
    `חומר המקור מהקלינאית:\n${trimmed}`

  console.log(`kai: generate-document type=${documentType} sessionCount=${sessionCount} sourceCount=${sourceCount} sourceChars=${trimmed.length} sessionMarkerPresent=${trimmed.includes('פרטי מפגש, שלב 1')}`)
  console.log(`kai: prompt user-message length=${userMessage.length} first500=${JSON.stringify(userMessage.slice(0, 500))}`)

  try {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(50000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.25,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt(template) + sessionRule + multiSourceRule },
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

    console.log(`kai: generate-document result fallbackSections=${sections.filter((x) => x.text === MISSING_FALLBACK).map((x) => x.key).join(',') || 'none'}`)

    const generatedText = sections
      .map((s) => `${s.label}\n${'-'.repeat(Math.max(s.label.length, 3))}\n${s.text}`)
      .join('\n\n')

    return res.status(200).json({ sections, generatedText, validation })
  } catch (err) {
    console.error('generate-document failed:', err)
    return res.status(500).json({ error: 'שגיאה פנימית ביצירת המסמך' })
  }
}
