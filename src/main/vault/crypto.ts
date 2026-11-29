// Vault field encryption. Pure module without Electron — easy to test.
//
// Passwords in the file are always encrypted with AES-256-GCM.
// The 32-byte key comes from one of two places:
//   - no master password: a random key stored in a separate file in Application Support;
//   - master password: derived from it with Argon2id and never stored.

import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { hashRaw, Algorithm } from '@node-rs/argon2'
import type { Secret } from '@shared/model'

export const KEY_LEN = 32
const IV_LEN = 12

/** Argon2id parameters, stored with the salt so the file still opens if defaults change. */
export interface KdfParams {
  memoryCost: number
  timeCost: number
  parallelism: number
  /** base64 salt. */
  salt: string
}

export const DEFAULT_KDF: Omit<KdfParams, 'salt'> = {
  memoryCost: 19456, // 19 MiB (OWASP recommendation for Argon2id)
  timeCost: 2,
  parallelism: 1
}

export function newKdfParams(): KdfParams {
  return { ...DEFAULT_KDF, salt: randomBytes(16).toString('base64') }
}

export function newKey(): Buffer {
  return randomBytes(KEY_LEN)
}

/** Derive the key from the master password. */
export async function deriveKey(password: string, params: KdfParams): Promise<Buffer> {
  const out = await hashRaw(Buffer.from(password, 'utf8'), {
    algorithm: Algorithm.Argon2id,
    memoryCost: params.memoryCost,
    timeCost: params.timeCost,
    parallelism: params.parallelism,
    salt: Buffer.from(params.salt, 'base64'),
    outputLen: KEY_LEN
  })
  return Buffer.from(out)
}

export function encryptSecret(plaintext: string, key: Buffer): Secret {
  if (key.length !== KEY_LEN) throw new Error('bad key length')
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return { ct: ct.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64') }
}

export function decryptSecret(secret: Secret, key: Buffer): string {
  if (key.length !== KEY_LEN) throw new Error('bad key length')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(secret.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(secret.tag, 'base64'))
  const pt = Buffer.concat([
    decipher.update(Buffer.from(secret.ct, 'base64')),
    decipher.final()
  ])
  return pt.toString('utf8')
}

/**
 * Key check when opening the file: decrypt a sentinel.
 * The file stores sentinel = encryptSecret(SENTINEL_TEXT, key); if it decrypts
 * to SENTINEL_TEXT, the key (or master password) is correct.
 */
export const SENTINEL_TEXT = 'orkestro-vault-ok'

export function makeSentinel(key: Buffer): Secret {
  return encryptSecret(SENTINEL_TEXT, key)
}

export function checkKey(sentinel: Secret, key: Buffer): boolean {
  try {
    return decryptSecret(sentinel, key) === SENTINEL_TEXT
  } catch {
    return false
  }
}
