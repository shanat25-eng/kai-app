// All fields stored locally only — never sent to Supabase.
// Keyed by patient displayCode: kai:localdetails:<displayCode>
// Data is encrypted with AES-GCM using a session key (see localEncryption.js).
// Legacy plaintext entries from before encryption are read transparently and
// re-encrypted on the next write.

import { encryptForStorage, decryptFromStorage } from './localEncryption'
import { registerKnownIdentifiers, clearKnownIdentifiers } from './redact'
import { clearLocalDocuments } from '../api/localDocuments'

const PREFIX = 'kai:localdetails:'
const LEGACY_PREFIX = 'kai:localname:'

export const FRAMEWORK_OPTIONS = ['', 'רגיל', 'שילוב', 'חינוך מיוחד']

export async function getLocalPatientDetails(displayCode) {
  if (!displayCode) return _empty()
  try {
    const raw = localStorage.getItem(PREFIX + displayCode)
    if (raw) {
      let parsed
      try {
        // Try AES-GCM decrypt first (new format)
        const decrypted = await decryptFromStorage(raw)
        parsed = JSON.parse(decrypted)
      } catch {
        // Fall back to legacy plaintext JSON
        parsed = JSON.parse(raw)
      }
      registerKnownIdentifiers(parsed) // so the AI-bound redaction knows this patient's names
      return { ..._empty(), ...parsed }
    }
    // Migrate legacy name-only entry
    const legacy = localStorage.getItem(LEGACY_PREFIX + displayCode)
    return { ..._empty(), name: legacy ?? '' }
  } catch {
    return _empty()
  }
}

export async function setLocalPatientDetails(displayCode, details) {
  if (!displayCode) return
  registerKnownIdentifiers(details)
  try {
    const encrypted = await encryptForStorage(JSON.stringify(details))
    localStorage.setItem(PREFIX + displayCode, encrypted)
  } catch (err) {
    console.error('kai: failed to encrypt patient details', err)
  }
}

// Kept for callers that need a sync read of just the name.
// Returns '' — callers that need the real value must use getLocalPatientDetails.
export function getLocalPatientName(displayCode) {
  if (!displayCode) return ''
  try {
    const raw = localStorage.getItem(PREFIX + displayCode)
    if (!raw) {
      return localStorage.getItem(LEGACY_PREFIX + displayCode) ?? ''
    }
    // Can't decrypt synchronously — return empty; async callers should use getLocalPatientDetails
    return ''
  } catch {
    return ''
  }
}

// True when details WERE saved in an earlier browser session but can't be read now
// (the encryption key lives only for one browser session) — they would be overwritten by the next save.
export async function hasUnreadableLocalDetails(displayCode) {
  if (!displayCode) return false
  try {
    const raw = localStorage.getItem(PREFIX + displayCode)
    if (!raw) return false
    try {
      JSON.parse(await decryptFromStorage(raw))
      return false
    } catch {
      try { JSON.parse(raw); return false } catch { return true }
    }
  } catch {
    return false
  }
}

// Removes all kai:localdetails:* and kai:localname:* entries — called on logout
export function clearAllLocalPatientData() {
  clearKnownIdentifiers()
  clearLocalDocuments()
  try {
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && (key.startsWith(PREFIX) || key.startsWith(LEGACY_PREFIX) || key.startsWith('kai:wizard:'))) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k))
  } catch (err) {
    console.error('kai: failed to clear local patient data', err)
  }
}

function _empty() {
  return {
    name: '',
    idNumber: '',
    birthDate: '',
    city: '',
    street: '',
    houseNumber: '',
    address: '',
    healthFund: '',
    motherName: '',
    fatherName: '',
    parentNames: '',
    phone: '',
    referralSource: '',
    hearingTestDate: '',
    hearingTestResult: '',
    additionalDiagnoses: '',
    frameworkType: '',
    frameworkRecommendations: '',
  }
}
