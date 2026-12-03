const encoder = new TextEncoder()
export const decode = (value) => Uint8Array.from(atob(value), c => c.charCodeAt(0))
export const encode = (bytes) => btoa(Array.from(new Uint8Array(bytes), c => String.fromCharCode(c)).join(''))
export const importPassphrase = (value) => crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, ['deriveKey'])

export function deriveKey(secret, salt) {
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function unlockAgenda(payload, secret) {
  const key = await deriveKey(secret, decode(payload.salt))
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(payload.iv) }, key, decode(payload.data))
  return JSON.parse(new TextDecoder().decode(clear))
}
