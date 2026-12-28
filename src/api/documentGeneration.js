// ⚠️ שלב 5: הסטאב הוחלף בקריאה אמיתית ל-Backend (שלב 7 — server/routes/generateClinicalNote.js).
//
// חוזה ההחזרה (TreatmentSummary עם 6 השדות) נשמר במכוון — אף רכיב React
// לא השתנה בגלל זה (כלל ברזל #3, Architecture Ready). תוספת יחידה:
// שדה validation (שלב 4), שלא היה קיים בסטאב.
//
// למה עדיין 6 שדות, כשה-Backend מחזיר clinicalNote אחד בלבד?
// ה-AI האמיתי (שלב 7) עדיין לא מפריד את הפלט ל-6 סעיפים נפרדים —
// הוא מייצר ניסוח קליני מאוחד אחד. כדי לא לשנות את עיצוב/מבנה המסך
// (לא התבקש בשלב 5), clinicalNote ממופה ל-whatHappened (השדה הטבעי
// לתוכן חופשי, כמו שהיה גם בסטאב), וארבעת השדות שה-AI עוד לא מפריד
// נשארים עם תווית ברורה — לא בגלל "AI חלש", אלא כי זו עדיין לא יכולת
// שקיימת היום. פיצול אמיתי ל-6 סעיפים הוא שינוי לצד ה-AI/prompt,
// לא לצד הקובץ הזה — לא בוצע כאן כי לא התבקש.
//
// למה קריאת רשת דרך api/client.js ולא fetch ישיר?
//   • כלל ברזל #4 (NetFree) — כל תקשורת עם ה-AI עוברת רק דרך דומיין
//     ה-Backend של k.ai עצמו (proxy של Vite בפיתוח מקומי).

import { apiRequest } from './client.js'
import { redactDeep } from '../utils/redact'
import { reviewOutgoingText } from './aiReview'

// EVERY call that sends text to the AI service goes through here: identifiers (ID numbers, phones, emails,
// labelled birth dates/addresses/names, names from the local patient card) are replaced in the browser first.
function aiPost(path, payload) {
  return apiRequest(path, { method: 'POST', body: JSON.stringify(redactDeep(payload)) })
}

/**
 * @typedef {Object} ValidationResult
 * @property {boolean} passed
 * @property {string[]} warnings   // מ-server/validation.js (שלב 4)
 */

/**
 * @typedef {Object} TreatmentSummary
 * @property {string} shortSummary      // סיכום קצר של המפגש
 * @property {string} whatHappened      // מה עלה במפגש — כאן יושב clinicalNote המלא מה-AI
 * @property {string} actions           // פעולות/התערבויות שבוצעו
 * @property {string} patientResponse   // תגובת המטופל
 * @property {string} futureGoals       // מטרות להמשך
 * @property {string} shortForCopy      // נוסח קצר להעתקה (למשל להדבקה לתיק המטופל בכרטיס)
 * @property {ValidationResult|null} validation   // שלב 4 — מה-Backend, לא היה קיים בסטאב
 */

// תווית לשדות שה-AI היום עוד לא מייצר בנפרד (ראי הסבר למעלה) — לא
// "AI חלש", פשוט עדיין לא קיימת הפרדה כזו ב-endpoint הנוכחי.
const NOT_SEPARATED_YET = '[עדיין לא מופרד בנפרד — התוכן המלא נמצא תחת "מה עלה במפגש"]'

/**
 * מקבלת את הטקסט החופשי שהקלינאית כתבה על המפגש, שולחת אותו ל-AI
 * האמיתי (POST /api/generate-clinical-note), ומחזירה אותו מסודר לתוך
 * 6 סעיפי הסיכום הסטנדרטיים + תוצאת Validation.
 *
 * הפונקציה עדיין async ועדיין מחזירה את אותו חוזה בדיוק כמו הסטאב —
 * שום מסך שכבר עושה `await generateTreatmentSummary(...)` לא השתנה.
 *
 * @param {string} sourceText
 * @returns {Promise<TreatmentSummary>}
 */
export async function generateTreatmentSummary(sourceText, clarifications = null) {
  const trimmed = (sourceText ?? '').trim()

  if (!trimmed) {
    return {
      shortSummary: NOT_SEPARATED_YET,
      whatHappened: NOT_SEPARATED_YET,
      actions: NOT_SEPARATED_YET,
      patientResponse: NOT_SEPARATED_YET,
      futureGoals: NOT_SEPARATED_YET,
      shortForCopy: NOT_SEPARATED_YET,
      validation: null,
    }
  }

  const body = { transcript: await reviewOutgoingText(trimmed, 'יצירת סיכום מפגש') }
  if (clarifications) body.clarifications = clarifications

  const { clinicalNote, validation, sections, needsClarification, questions } = await aiPost('/generate-clinical-note', body)

  // המלאכית ביקשה הבהרות — מחזירים למסך לטפל בזה
  if (needsClarification) {
    return { needsClarification: true, questions: questions ?? [] }
  }

  // שלב 6: אם השרת כבר מחזיר 6 סעיפים נפרדים (sections) — משתמשים בהם.
  // אחרת (שרת ישן) — נופלים להתנהגות הקודמת: הכל תחת "מה עלה במפגש".
  if (sections && typeof sections.whatHappened === 'string') {
    return {
      shortSummary: sections.shortSummary || NOT_SEPARATED_YET,
      whatHappened: sections.whatHappened || clinicalNote,
      actions: sections.actions || NOT_SEPARATED_YET,
      patientResponse: sections.patientResponse || NOT_SEPARATED_YET,
      futureGoals: sections.futureGoals || NOT_SEPARATED_YET,
      shortForCopy: sections.shortForCopy || sections.shortSummary || clinicalNote,
      validation: validation ?? null,
      sectionsSeparated: true,
    }
  }

  return {
    shortSummary: NOT_SEPARATED_YET,
    whatHappened: clinicalNote,
    actions: NOT_SEPARATED_YET,
    patientResponse: NOT_SEPARATED_YET,
    futureGoals: NOT_SEPARATED_YET,
    shortForCopy:
      clinicalNote.length > 200 ? `${clinicalNote.slice(0, 200)}…` : clinicalNote,
    validation: validation ?? null,
    sectionsSeparated: false,
  }
}

/**
 * "הצע ניסוח" — שולח טקסט של סעיף אחד ל-/api/rephrase-section ומחזיר
 * עד 3 ניסוחים חלופיים. בדיקת המזהים (privacyGuard) היא באחריות המסך
 * הקורא, ורצה *לפני* הקריאה לכאן.
 *
 * @param {string} text
 * @param {string} [label]  שם הסעיף — הקשר בלבד למודל
 * @returns {Promise<string[]>}
 */
export async function rephraseSection(text, label) {
  const { suggestions } = await aiPost('/rephrase-section', { text, label })
  return Array.isArray(suggestions) ? suggestions : []
}

/**
 * ממירה TreatmentSummary לטקסט מעוצב עם כותרות סעיפים.
 * זה מה שנשמר ב-Document.generatedText (שהוא שדה string ב-entities.js) —
 * כדי שכשמישהו יפתח את המסמך מההיסטוריה בשלבים הבאים, יראה אותו מסודר
 * גם בלי להעביר עוד אובייקט מובנה בין שכבות.
 *
 * @param {TreatmentSummary} summary
 * @returns {string}
 */
export function formatSummaryAsText(summary) {
  return [
    'סיכום קצר',
    '---------',
    summary.shortSummary,
    '',
    'מה עלה במפגש',
    '-------------',
    summary.whatHappened,
    '',
    'פעולות והתערבויות שבוצעו',
    '------------------------',
    summary.actions,
    '',
    'תגובת המטופל',
    '-------------',
    summary.patientResponse,
    '',
    'מטרות להמשך',
    '-------------',
    summary.futureGoals,
    '',
    'נוסח קצר להעתקה',
    '-----------------',
    summary.shortForCopy,
  ].join('\n')
}

// שלב 6: כותרות הסעיפים — מקור אחד לתצוגה, לשמירה ול-formatSummaryAsText.
export const SUMMARY_SECTIONS = [
  { key: 'shortSummary', label: 'סיכום קצר' },
  { key: 'whatHappened', label: 'מה עלה במפגש' },
  { key: 'actions', label: 'פעולות והתערבויות שבוצעו' },
  { key: 'patientResponse', label: 'תגובת המטופל' },
  { key: 'futureGoals', label: 'מטרות להמשך' },
  { key: 'shortForCopy', label: 'נוסח קצר להעתקה' },
]

/**
 * TreatmentSummary → מערך סעיפים לשמירה ב-Document.sections.
 * aiText = הנוסח של ה-AI (לא משתנה), text = הנוסח הנוכחי (ניתן לעריכה).
 */
export function summaryToSections(summary) {
  return SUMMARY_SECTIONS.map(({ key, label }) => ({
    key,
    label,
    aiText: summary[key] ?? '',
    text: summary[key] ?? '',
  }))
}

/**
 * יצירת טיוטה מובנית לסוגי המסמכים הקליניים הנוספים:
 * initial_assessment (אבחון ראשוני), series_summary (סיכום סדרה), continuation_request (בקשה להמשך).
 */
export async function generateClinicalDocument({ documentType, sourceText: rawSourceText, patientContext }) {
  const sourceText = await reviewOutgoingText(rawSourceText, 'יצירת דוח מהמסמכים והתיאור שבחרת')
  const { sections, generatedText, validation } = await aiPost('/generate-document', { documentType, sourceText, patientContext })
  return {
    sections: Array.isArray(sections) ? sections : [],
    generatedText: generatedText ?? '',
    validation: validation ?? null,
  }
}

/**
 * "תקועה? שאלי את מלאכית" — עזרה לקלינאית עם סעיף מסמך.
 * helpType: 'rephrase' | 'missing' | 'diagnosis'
 * מחזיר: { suggestions } | { missing } | { directions }
 */
export async function angelHelp({ helpType, sectionText, sectionLabel, allSectionsText, documentType, seriesAudience, audienceOtherText, sourceMaterial: rawSourceMaterial }) {
  const sourceMaterial = rawSourceMaterial ? await reviewOutgoingText(rawSourceMaterial, 'בקשת עזרה ממלאכית (כולל חומר המקור)') : rawSourceMaterial
  return aiPost('/angel-help', { helpType, sectionText, sectionLabel, allSectionsText, documentType, seriesAudience, audienceOtherText, sourceMaterial })
}
