import { requireAuthenticatedUser } from './_auth.js'

// מלאכית לא מנחשת. אין נתון - היא שואלת אותך

const AUDIENCE_LABELS = {
  continuation: 'המשך טיפול',
  vaadat: 'ועדת חינוך',
  bituach_leumi: 'ביטוח לאומי',
}
const AUDIENCE_DESC = {
  continuation: 'המשך טיפול — קהל: קלינאי/ת, מנהלת מרפאה, קופת חולים. שפה: קלינית-רפואית מדויקת.',
  vaadat: 'ועדת חינוך — קהל: רכז חינוך מיוחד, מחנכת, יועצת. שפה: פדגוגית-חינוכית, תפקוד לימודי.',
  bituach_leumi: 'ביטוח לאומי — קהל: פקיד ביטוח לאומי. שפה: תפקודית, מגבלות יומיומיות ברורות.',
}

const GENERAL_SYSTEM = `את מלאכית, עוזרת ה-AI של k.ai לקלינאיות תקשורת. הכתיבה שלך: עברית, לשון נקבה, מקצועית-חמה, ענייניות. לעולם אל תמציאי מידע. לעולם אל תשלחי כלום בעצמך — הקלינאית בלבד מאשרת ומחליטה. אל תציעי אבחנה מוגמרת — רק כיוונים.`

const SERIES_SYSTEM = `את מלאכית, עוזרת ה-AI של k.ai לקלינאיות תקשורת. את עוזרת בכתיבת סיכום סדרת טיפולים. הכתיבה שלך: עברית, לשון נקבה, מקצועית, מותאמת לקהל היעד שבחרה הקלינאית. לעולם אל תמציאי מידע. הקלינאית בלבד מאשרת ומחליטה.`

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // returns the user on success, or null after already sending 401/503 itself
  const authUser = await requireAuthenticatedUser(req, res)
  if (!authUser) return

  const { helpType, sectionText, sectionLabel, allSectionsText, documentType, seriesAudience, audienceOtherText, sourceMaterial } = req.body ?? {}
  if (!helpType || !sectionText?.trim()) {
    return res.status(400).json({ error: 'helpType and sectionText are required' })
  }

  const isSeriesSummary = documentType === 'series_summary'
  let userPrompt, responseKey, systemPrompt

  if (isSeriesSummary) {
    // ── SERIES SUMMARY HELP — context-aware, audience-classified ──
    systemPrompt = SERIES_SYSTEM
    const audienceLabel = AUDIENCE_LABELS[seriesAudience] ?? 'אחר'
    const audienceDesc = seriesAudience === 'other'
      ? (audienceOtherText?.trim() ? `לנידון: ${audienceOtherText.trim()}` : 'מטרה מיוחדת (לא פורטה)')
      : (AUDIENCE_DESC[seriesAudience] ?? '')

    if (helpType === 'audience_tone') {
      userPrompt = `הסעיף הבא מתוך סיכום סדרת טיפולים עבור: ${audienceDesc}

"${sectionText}"
${allSectionsText ? `\nהקשר המסמך:\n${allSectionsText}\n` : ''}
האם הסעיף מנוסח בשפה המתאימה לקהל "${audienceLabel}"?
הציעי 2 ניסוחים חלופיים שמותאמים טוב יותר לקהל הזה — אותן עובדות, שפה ודגש אחרים.
החזירי JSON: { "suggestions": ["...", "..."] }`
      responseKey = 'suggestions'
    } else if (helpType === 'audience_missing') {
      userPrompt = `הסעיף הבא מתוך סיכום סדרת טיפולים עבור: ${audienceDesc}

"${sectionText}"
${allSectionsText ? `\nהקשר המסמך:\n${allSectionsText}\n` : ''}
מה חסר בסעיף הזה מנקודת מבט של קהל "${audienceLabel}"?
ציינו 2-3 נקודות ספציפיות שהקהל הזה צריך לראות ולא מופיעות.
אל תמציאי עובדות — רק ציינו שדות חסרים.
החזירי JSON: { "missing": ["...", "..."] }`
      responseKey = 'missing'
    } else {
      return res.status(400).json({ error: `Unknown helpType for series_summary: ${helpType}` })
    }
  } else {
    // ── GENERAL HELP WHEN STUCK ──
    systemPrompt = GENERAL_SYSTEM
    if (helpType === 'rephrase') {
      userPrompt = `הסעיף הבא מתוך מסמך קליני (${sectionLabel ?? 'סעיף'}):

"${sectionText}"

הציעי 2 ניסוחים חלופיים לאותו תוכן — בשפה מקצועית, ברורה, מתאימה לדוח קליני.
החזירי JSON: { "suggestions": ["...", "..."] }`
      responseKey = 'suggestions'
    } else if (helpType === 'missing') {
      userPrompt = `הסעיף הבא מתוך מסמך קליני (${sectionLabel ?? 'סעיף'}):

"${sectionText}"
${allSectionsText ? `\nהקשר המסמך:\n${allSectionsText}\n` : ''}
מה חסר בסעיף הזה כדי שיהיה שלם ומקצועי? הציגי 2-3 נקודות קצרות.
החזירי JSON: { "missing": ["...", "..."] }`
      responseKey = 'missing'
    } else if (helpType === 'diagnosis') {
      userPrompt = `הסעיף הבא מתוך מסמך קליני (${sectionLabel ?? 'סעיף'}):

"${sectionText}"
${allSectionsText ? `\nהקשר המסמך:\n${allSectionsText}\n` : ''}
הציעי כיוונים לחשיבה בלבד — לא אבחנה מוגמרת. ציינו: תחומים לבדיקה נוספת, שאלות להעמקה, כלי הערכה רלוונטיים.
חשוב: לעולם אל תקבעי אבחנה. הקלינאית היא הסמכות הבלעדית.
החזירי JSON: { "directions": ["...", "..."] }`
      responseKey = 'directions'
    } else {
      return res.status(400).json({ error: `Unknown helpType: ${helpType}` })
    }
  }


  // Everything on file for this patient (sessions + previous reports + uploaded Patient Documents), by date
  if (typeof sourceMaterial === 'string' && sourceMaterial.trim()) {
    const material = sourceMaterial.slice(0, 130000)
    userPrompt += `\n\nחומר המקור המלא מתיק המטופל/ת (כל המסמכים שהועלו, הערות המפגשים ודוחות קודמים — לפי תאריך):\n${material}\n\nהנחיה: התבססי על חומר המקור הזה. בהצעות לניסוח — שלבי עובדות ודוגמאות קונקרטיות ממנו, ממספר מקורות שונים. בבדיקת "מה חסר" — ציינו רק מה שבאמת לא מופיע באף אחד מהמקורות, וציטטי מאיזה מקור אפשר להשלים את מה שכן קיים.`
  }

  try {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      console.error('angel-help OpenAI error:', resp.status, errText.slice(0, 300))
      return res.status(502).json({ error: 'שגיאה בקריאה ל-AI' })
    }

    const json = await resp.json()
    const raw = json.choices[0]?.message?.content ?? '{}'
    const parsed = JSON.parse(raw)
    return res.status(200).json({ [responseKey]: parsed[responseKey] ?? [] })
  } catch (err) {
    console.error('angel-help error:', err)
    if (err?.name === 'TimeoutError') return res.status(504).json({ error: 'ה-AI לא הגיב בזמן' })
    return res.status(500).json({ error: 'שגיאה פנימית' })
  }
}
