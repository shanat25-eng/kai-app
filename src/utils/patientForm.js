// Shared helpers + defaults for the new-patient form (used by the report wizard).
import { TREATMENT_AREA_OPTIONS } from '../constants/patientOptions'

export function calcAge(birthDateDDMMYYYY) {
  if (!birthDateDDMMYYYY || !/^\d{2}\/\d{2}\/\d{4}$/.test(birthDateDDMMYYYY)) return null
  const [d, m, y] = birthDateDDMMYYYY.split('/').map(Number)
  const birth = new Date(y, m - 1, d)
  const now = new Date()
  if (isNaN(birth.getTime()) || birth > now) return null
  let years = now.getFullYear() - birth.getFullYear()
  let months = now.getMonth() - birth.getMonth()
  if (now.getDate() < birth.getDate()) months--
  if (months < 0) { years--; months += 12 }
  if (years < 0) return null
  if (years === 0) return `${months} חודשים`
  if (months === 0) return `${years} שנים`
  return `${years} שנים ו-${months} חודשים`
}

export function toInputDate(ddmmyyyy) {
  if (!ddmmyyyy || !/^\d{2}\/\d{2}\/\d{4}$/.test(ddmmyyyy)) return ''
  const [d, m, y] = ddmmyyyy.split('/')
  return `${y}-${m}-${d}`
}

export function fromInputDate(yyyymmdd) {
  if (!yyyymmdd) return ''
  const [y, m, d] = yyyymmdd.split('-')
  return `${d}/${m}/${y}`
}

export const MINOR_AGE_RANGES = new Set([
  'גיל הרך (0-3)',
  'גיל הגן (3-6)',
  'גיל בית ספר (6-12)',
  'התבגרות (12-18)',
])

export const INITIAL_FORM = {
  displayCode: '',
  ageRange: '', // no default: the clinician must choose (decides the minor/consent flag)
  treatmentAreas: [TREATMENT_AREA_OPTIONS[0]],
  treatmentAreaOther: '',
  notes: '',
  isMinor: false,
}

export const EMPTY_LOCAL = {
  name: '', idNumber: '', birthDate: '',
  city: '', street: '', houseNumber: '', address: '',
  healthFund: '', motherName: '', fatherName: '', parentNames: '',
  referralSource: '',
}
