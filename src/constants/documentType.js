export const DOCUMENT_TYPE = {
  INITIAL_ASSESSMENT: 'initial_assessment',
  SESSION_SUMMARY: 'session_summary',
  SERIES_SUMMARY: 'series_summary',
  CONTINUATION_REQUEST: 'continuation_request',
  PLACEMENT_COMMITTEE: 'placement_committee',
}

export const DOCUMENT_TYPE_CONFIG = {
  [DOCUMENT_TYPE.INITIAL_ASSESSMENT]: { label: 'אבחון ראשוני' },
  [DOCUMENT_TYPE.SESSION_SUMMARY]: { label: 'סיכום מפגש' },
  [DOCUMENT_TYPE.SERIES_SUMMARY]: { label: 'סיכום סדרת טיפולים' },
  [DOCUMENT_TYPE.CONTINUATION_REQUEST]: { label: 'בקשה להמשך טיפול' },
  [DOCUMENT_TYPE.PLACEMENT_COMMITTEE]: { label: 'ועדת פילוח / זכאות ואפיון' },
}
