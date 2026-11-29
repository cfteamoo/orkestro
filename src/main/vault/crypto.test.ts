import { describe, it, expect } from 'vitest'
import {
  newKey,
  encryptSecret,
  decryptSecret,
  deriveKey,
  newKdfParams,
  makeSentinel,
  checkKey,
  KEY_LEN
} from './crypto'

describe('AES-256-GCM', () => {
  it('decrypts what it encrypted', () => {
    const key = newKey()
    const secret = encryptSecret('пароль123', key)
    expect(decryptSecret(secret, key)).toBe('пароль123')
  })

  it('gives a different ciphertext each time (random IV)', () => {
    const key = newKey()
    const a = encryptSecret('x', key)
    const b = encryptSecret('x', key)
    expect(a.ct !== b.ct || a.iv !== b.iv).toBe(true)
  })

  it('does not decrypt with another key', () => {
    const secret = encryptSecret('секрет', newKey())
    expect(() => decryptSecret(secret, newKey())).toThrow()
  })

  it('detects tampered ciphertext (auth tag)', () => {
    const key = newKey()
    const secret = encryptSecret('секрет', key)
    const broken = { ...secret, ct: Buffer.from('tampered').toString('base64') }
    expect(() => decryptSecret(broken, key)).toThrow()
  })
})

describe('Argon2id KDF', () => {
  it('same password and salt give the same key', async () => {
    const params = newKdfParams()
    const k1 = await deriveKey('мастер-пароль', params)
    const k2 = await deriveKey('мастер-пароль', params)
    expect(k1.length).toBe(KEY_LEN)
    expect(k1.equals(k2)).toBe(true)
  })

  it('different password — different key', async () => {
    const params = newKdfParams()
    const k1 = await deriveKey('пароль-а', params)
    const k2 = await deriveKey('пароль-б', params)
    expect(k1.equals(k2)).toBe(false)
  })
})

describe('sentinel (key check on open)', () => {
  it('the right key passes, a wrong one does not', () => {
    const key = newKey()
    const sentinel = makeSentinel(key)
    expect(checkKey(sentinel, key)).toBe(true)
    expect(checkKey(sentinel, newKey())).toBe(false)
  })
})
