import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeSafePassword, encodeSafePassword, isProtectedRdm } from './codec'
import { parseRdm } from '@shared/rdm/parse'
import { buildNodes } from '@shared/rdm/build'
import { exportRdm } from '@shared/rdm/export'
import type { Secret } from '@shared/model'

// Exports made by the owner in RDM 2026.3 with made-up data:
//   RDP 10.0.0.1, TEST\testuser, password Test-RDP-123
//   SSH 10.0.0.2, root, password Test-SSH-456
// sample-protected.rdm is the same folder exported with a file password.
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')

const asSecret = (p: string): Secret => ({ v: 1, iv: '', ct: p, tag: '' }) as unknown as Secret
const fromSecret = (s: Secret) => (s as unknown as { ct: string }).ct

describe('RDM built-in key codec', () => {
  it('decodes the passwords of a real export', () => {
    expect(decodeSafePassword('v7WH/SIX/6S8qiqbulx/JQ==', 'rdp')).toBe('Test-RDP-123')
    expect(decodeSafePassword('HoX6S6i1SgRpriAjgjr7bQ==', 'ssh')).toBe('Test-SSH-456')
  })

  it('round-trips, including non-ASCII and empty passwords', () => {
    for (const p of ['', 'a', '12345678', 'Пароль №1 🔑', 'x'.repeat(100)]) {
      expect(decodeSafePassword(encodeSafePassword(p, 'rdp'), 'rdp')).toBe(p)
      expect(decodeSafePassword(encodeSafePassword(p, 'ssh'), 'ssh')).toBe(p)
    }
    // Same output as RDM for the same input (deterministic, like the file).
    expect(encodeSafePassword('Test-RDP-123', 'rdp')).toBe('v7WH/SIX/6S8qiqbulx/JQ==')
  })

  it('returns null for data it cannot decode', () => {
    expect(decodeSafePassword('not base64 at all!!', 'rdp')).toBeNull()
    expect(decodeSafePassword('AAAA', 'rdp')).toBeNull()
    // The wrong entry type gives broken padding.
    expect(decodeSafePassword('v7WH/SIX/6S8qiqbulx/JQ==', 'ssh')).toBeNull()
  })

  it('detects an export protected with a file password', () => {
    expect(isProtectedRdm(fixture('sample-protected.rdm'))).toBe(true)
    expect(isProtectedRdm(fixture('sample-plain.rdm'))).toBe(false)
  })

  it('imports the sample with passwords and exports it back for RDM', () => {
    const parsed = parseRdm(fixture('sample-plain.rdm'))
    const built = buildNodes(parsed, { decodeRdm: decodeSafePassword, encryptPlain: asSecret })
    // Folders: Other › Test_orkestro.
    expect(built).toMatchObject({ folders: 2, rdp: 1, ssh: 1, passwordsImported: 2, passwordsFailed: 0 })
    const rdp = built.nodes.find((n) => n.kind === 'rdp')!
    const ssh = built.nodes.find((n) => n.kind === 'ssh')!
    expect(rdp).toMatchObject({ host: '10.0.0.1', username: 'testuser', domain: 'TEST' })
    expect(ssh).toMatchObject({ host: '10.0.0.2', username: 'root' })
    expect(fromSecret(rdp.password!)).toBe('Test-RDP-123')
    expect(fromSecret(ssh.password!)).toBe('Test-SSH-456')

    const xml = exportRdm(built.nodes, { decryptVault: fromSecret, encodeRdm: encodeSafePassword })
    expect(xml).toContain('<SafePassword>v7WH/SIX/6S8qiqbulx/JQ==</SafePassword>')
    expect(xml).toContain('<SafePassword>HoX6S6i1SgRpriAjgjr7bQ==</SafePassword>')
    expect(xml).toContain('<Domain>TEST</Domain>')
    expect(xml).toContain('<UserName>testuser</UserName>')
    const again = buildNodes(parseRdm(xml), { decodeRdm: decodeSafePassword, encryptPlain: asSecret })
    expect(again.passwordsImported).toBe(2)
  })
})
