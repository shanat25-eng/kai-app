// AES-GCM encryption for localStorage patient data.
// A random 256-bit key is generated once per browser session and cached in
// sessionStorage. sessionStorage is NOT persisted to disk between browser
// sessions, so the key is gone when the tab/browser closes.
// Combined with explicit wipe on logout, this means:
//   • localStorage file stolen from disk → unreadable (key not there)
//   • Browser closed without logout → key gone, data unreadable on next open
//   • Logged out explicitly → data wiped AND key wiped

const SESSION_KEY_ITEM = 'kai:enc'

let _keyPromise = null

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function getOrCreateKey() {
  if (_keyPromise) return _keyPromise

  const stored = sessionStorage.getItem(SESSION_KEY_ITEM)
  if (stored) {
    _keyPromise = crypto.subtle.importKey('raw', hexToBytes(stored), { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ])
  } else {
    _keyPromise = crypto.subtle
      .generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
      .then(async (key) => {
        const raw = await crypto.subtle.exportKey('raw', key)
        sessionStorage.setItem(SESSION_KEY_ITEM, bytesToHex(new Uint8Array(raw)))
        return key
      })
  }

  return _keyPromise
}

export async function encryptForStorage(plaintext) {
  const key = await getOrCreateKey()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encoded = new TextEncoder().encode(plaintext)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded)
  const result = new Uint8Array(12 + ciphertext.byteLength)
  result.set(iv)
  result.set(new Uint8Array(ciphertext), 12)
  return bytesToHex(result)
}

export async function decryptFromStorage(hex) {
  const key = await getOrCreateKey()
  const bytes = hexToBytes(hex)
  const iv = bytes.slice(0, 12)
  const ciphertext = bytes.slice(12)
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  return new TextDecoder().decode(decrypted)
}

// Called on logout — wipes key from memory and sessionStorage
export function clearEncryptionKey() {
  _keyPromise = null
  try {
    sessionStorage.removeItem(SESSION_KEY_ITEM)
  } catch {}
}
