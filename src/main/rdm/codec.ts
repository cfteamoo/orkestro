// RDM password codec: SafePassword ⇄ plain text.
//
// An .rdm export made without a password keeps the structure as plain XML and protects each
// password (SafePassword, base64) with Triple DES (ECB, PKCS#7 padding). The key is the MD5
// of a GUID that is built into Remote Desktop Manager — the same in every copy, one per entry
// type — extended from 16 to 24 bytes with its first 8 bytes. That is why any RDM opens such a
// file without asking for anything, and why Orkestro can import and export it too.
//
// An export made WITH a password is encrypted as a whole (Devolutions Crypto); it is detected
// by isProtectedRdm() and reported instead of being imported without passwords.

import { createCipheriv, createDecipheriv, createHash } from 'node:crypto'

export type RdmPasswordKind = 'rdp' | 'ssh'

/** RDM's built-in key material per entry type (RDP block, Terminal block for SSH). */
const KEY_GUID: Record<RdmPasswordKind, string> = {
  rdp: '{9E6D0FD3-AD2B-4fe1-BBAC-F520BF2F1AE1}',
  ssh: '{D6037472-976A-4EAB-8135-DE779F4EDF29}'
}

const BLOCK = 8
const ZERO_IV = Buffer.alloc(BLOCK)

function keyFor(kind: RdmPasswordKind): Buffer {
  const h = createHash('md5').update(KEY_GUID[kind], 'ascii').digest()
  return Buffer.concat([h, h.subarray(0, 8)])
}

/**
 * Triple DES in ECB mode, one block at a time. Each block is a one-block CBC operation with a
 * zero IV, which equals ECB — Electron's BoringSSL has CBC but not ECB for Triple DES.
 */
function ecb(key: Buffer, data: Buffer, encrypt: boolean): Buffer {
  const out: Buffer[] = []
  for (let i = 0; i < data.length; i += BLOCK) {
    const c = encrypt ? createCipheriv('des-ede3-cbc', key, ZERO_IV) : createDecipheriv('des-ede3-cbc', key, ZERO_IV)
    c.setAutoPadding(false)
    out.push(c.update(data.subarray(i, i + BLOCK)), c.final())
  }
  return Buffer.concat(out)
}

/** SafePassword (base64) → plain text, or null if it isn't a valid built-in-key password. */
export function decodeSafePassword(safePassword: string, kind: RdmPasswordKind): string | null {
  try {
    const data = Buffer.from(safePassword.trim(), 'base64')
    if (data.length === 0 || data.length % BLOCK !== 0) return null
    const plain = ecb(keyFor(kind), data, false)
    const pad = plain[plain.length - 1]!
    if (pad < 1 || pad > BLOCK || pad > plain.length) return null
    for (let i = plain.length - pad; i < plain.length; i++) if (plain[i] !== pad) return null
    return plain.subarray(0, plain.length - pad).toString('utf8')
  } catch {
    return null
  }
}

/** Plain text → SafePassword (base64) that RDM reads without a password. */
export function encodeSafePassword(plaintext: string, kind: RdmPasswordKind): string {
  const data = Buffer.from(plaintext, 'utf8')
  const pad = BLOCK - (data.length % BLOCK)
  return ecb(keyFor(kind), Buffer.concat([data, Buffer.alloc(pad, pad)]), true).toString('base64')
}

/** An .rdm exported with a password: base64 of a Devolutions Crypto container (0x0D 0x0C …). */
export function isProtectedRdm(text: string): boolean {
  const t = text.trimStart()
  if (t.startsWith('<')) return false
  try {
    const head = Buffer.from(t.slice(0, 16), 'base64')
    return head[0] === 0x0d && head[1] === 0x0c
  } catch {
    return false
  }
}
