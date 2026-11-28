// Шифрование полей хранилища. Чистый модуль без Electron — удобно тестировать.
//
// Пароли в файле всегда зашифрованы AES-256-GCM.
// Ключ (32 байта) получается двумя способами:
//   - без мастер-пароля: случайный ключ лежит отдельным файлом в App Support;
//   - с мастер-паролем: ключ выводится из пароля через Argon2id, нигде не хранится.

import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { hashRaw, Algorithm } from '@node-rs/argon2'
import type { Secret } from '@shared/model'

export const KEY_LEN = 32
const IV_LEN = 12

/** Параметры Argon2id. Хранятся вместе с солью, чтобы файл открылся и после смены параметров. */
export interface KdfParams {
  memoryCost: number
  timeCost: number
  parallelism: number
  /** base64 соли. */
  salt: string
}

export const DEFAULT_KDF: Omit<KdfParams, 'salt'> = {
  memoryCost: 19456, // 19 MiB (OWASP-рекомендация для Argon2id)
  timeCost: 2,
  parallelism: 1
}

export function newKdfParams(): KdfParams {
  return { ...DEFAULT_KDF, salt: randomBytes(16).toString('base64') }
}

export function newKey(): Buffer {
  return randomBytes(KEY_LEN)
}

/** Вывести ключ из мастер-пароля. */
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
 * Проверка ключа при открытии файла: расшифровка «пробы».
 * В файл кладётся sentinel = encryptSecret(SENTINEL_TEXT, key); если он
 * расшифровывается в SENTINEL_TEXT, ключ (или мастер-пароль) верный.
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
