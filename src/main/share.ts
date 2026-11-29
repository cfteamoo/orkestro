// .orkestro-share files: connections for another Orkestro, encrypted with a password.
//
//   { app: 'orkestro-share', version: 1, kdf: { Argon2id params + salt }, data: { iv, ct, tag } }
//
// data is AES-256-GCM over JSON { entries: ShareEntry[] }, with the key derived from the password
// by Argon2id — the same primitives as the vault's master password. A wrong password fails the
// GCM check, so it is reported instead of producing garbage.

import { deriveKey, newKdfParams, encryptSecret, decryptSecret, type KdfParams } from './vault/crypto'
import type { Secret } from '@shared/model'
import type { ShareEntry } from '@shared/share'

export const SHARE_EXT = 'orkestro-share'

interface ShareFile {
  app: 'orkestro-share'
  version: 1
  kdf: KdfParams
  data: Secret
}

export class WrongSharePassword extends Error {}

export async function encodeShare(entries: ShareEntry[], password: string): Promise<string> {
  const kdf = newKdfParams()
  const key = await deriveKey(password, kdf)
  const file: ShareFile = { app: 'orkestro-share', version: 1, kdf, data: encryptSecret(JSON.stringify({ entries }), key) }
  return JSON.stringify(file, null, 2)
}

/** Whether the text is an .orkestro-share file (checked before asking for its password). */
export function isShareFile(text: string): boolean {
  try {
    const o = JSON.parse(text) as Partial<ShareFile>
    return o.app === 'orkestro-share' && !!o.kdf && !!o.data
  } catch {
    return false
  }
}

export async function decodeShare(text: string, password: string): Promise<ShareEntry[]> {
  const file = JSON.parse(text) as ShareFile
  if (file.app !== 'orkestro-share' || file.version !== 1) throw new Error('not an Orkestro share file')
  const key = await deriveKey(password, file.kdf)
  let json: string
  try {
    json = decryptSecret(file.data, key)
  } catch {
    throw new WrongSharePassword()
  }
  const parsed = JSON.parse(json) as { entries?: ShareEntry[] }
  return Array.isArray(parsed.entries) ? parsed.entries : []
}
