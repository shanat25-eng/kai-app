import { requireAuthenticatedUser } from './_auth.js'

const SYSTEM = `את מלאכית, עוזרת ה-AI של k.ai לקלינאיות תקשורת. הכתיבה שלך: עברית, לשון נקבה, מקצועית-חמה, ענייניות. לעולם אל תמציאי מידע. לעולם אל תשלחי כלום בעצמך — הקלינאית בלבד מאשרת ומחליטה. אל תציעי אבחנה מוגמרת — רק כיוונים.`

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const authError = await requireAuthenticatedUser(req, res)
  if (authError) return

  const { helpType, sectionText, sectionLabel, allSectionsText } = req.body ?? {}
  if (!helpType || !sectionText?.trim()) {
    return res.status(400).json({ error: 'helpType and sectionText are required' })
  }

  let userPrompt, responseKey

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

  try {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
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
    return res.status(500).json({ error: 'שגיאה פנימית' })
  }
}
