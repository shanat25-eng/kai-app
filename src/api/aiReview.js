// Every text that leaves for the AI service is (1) stripped of identifiers in the browser and
// (2) shown to the clinician, who can edit it, approve it or cancel. Nothing is sent before she approves.
import { redactForAi } from '../utils/redact'

let handler = null // set by <AiReviewHost/>; resolves with the approved text, or null when cancelled
export function setAiReviewHandler(fn) { handler = fn }

export class AiSendCancelled extends Error {
  constructor() { super('השליחה בוטלה. לא נשלח כלום.'); this.name = 'AiSendCancelled'; this.cancelled = true }
}

/**
 * @param {string} text   what is about to be sent
 * @param {string} title  what the clinician is about to do (shown on the review screen)
 * @returns {Promise<string>} the approved (redacted, possibly edited) text
 */
export async function reviewOutgoingText(text, title) {
  const red = redactForAi(text)
  if (!handler) return red.text // no review UI mounted (e.g. tests): still redacted
  const approved = await handler({ title, text: red.text, counts: red.counts, total: red.total })
  if (approved == null) throw new AiSendCancelled()
  return approved
}
