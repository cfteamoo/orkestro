import { describe, expect, it } from 'vitest'
import { X509Certificate } from 'node:crypto'
import type { TrustEntry } from '@shared/model'
import type { TrustRequest } from '@shared/ipc'
import { Trust, chainTrusted, describeCert, describeSshKey, parseChain } from './trust'

// Test certificates (openssl, valid 2026–2126): a root, a leaf it signed for srv.example.test,
// and a self-signed one like the certificate Windows makes for RDP.
const ROOT = `-----BEGIN CERTIFICATE-----
MIIBlDCCATugAwIBAgIUdWVrh5wnyYi/FznBCKrsyl3Zh3kwCgYIKoZIzj0EAwIw
FzEVMBMGA1UEAwwMVGVzdCBSb290IENBMCAXDTI2MTEzMDA5Mzk1OFoYDzIxMjYx
MTA2MDkzOTU4WjAXMRUwEwYDVQQDDAxUZXN0IFJvb3QgQ0EwWTATBgcqhkjOPQIB
BggqhkjOPQMBBwNCAASUXlnvLiYJi4VIqhI6isnx3bUeak034oBXjQbxgLpsoFYa
Ptu0VS3PkOTqORnws570vE5kDQdZG/6aqScSxzHVo2MwYTAdBgNVHQ4EFgQUMjMO
s/X0+6BlsYJAJG+ZGCg0MQQwHwYDVR0jBBgwFoAUMjMOs/X0+6BlsYJAJG+ZGCg0
MQQwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAQYwCgYIKoZIzj0EAwID
RwAwRAIgAhC10bIKLNdmUagteNIq+iQy2IUvuLaCTxaUxFKJlt0CIH1nI+a9/HPs
CxIIQ9xi5kJK+uktYyzpFFq8ZYzGidLH
-----END CERTIFICATE-----`
const LEAF = `-----BEGIN CERTIFICATE-----
MIIBoDCCAUagAwIBAgIUJt9rmRj2A/MrmLmQIBNehrLMCrowCgYIKoZIzj0EAwIw
FzEVMBMGA1UEAwwMVGVzdCBSb290IENBMCAXDTI2MTEzMDA5Mzk1OFoYDzIxMjYx
MTA2MDkzOTU4WjAbMRkwFwYDVQQDDBBzcnYuZXhhbXBsZS50ZXN0MFkwEwYHKoZI
zj0CAQYIKoZIzj0DAQcDQgAEcSqrO9NB/GzCcXVc1S3O7mxFNIeEcpRzV+/ruTjD
yb8I+jabP8Hv24QIJ8lsEb4pze9loB9p+9Gy26ybETbTzqNqMGgwGwYDVR0RBBQw
EoIQc3J2LmV4YW1wbGUudGVzdDAJBgNVHRMEAjAAMB0GA1UdDgQWBBQX38OGRyMH
cXO+ln8xlBx7cQwEBDAfBgNVHSMEGDAWgBQyMw6z9fT7oGWxgkAkb5kYKDQxBDAK
BggqhkjOPQQDAgNIADBFAiAj9Xf5PQ85lZQPbZwZqicykHUCAayzCs6ielSlNKEr
HwIhAL16S6pjpN1jHK0As5j2yWilu3HfN1A6cbuOqQ+pf7KF
-----END CERTIFICATE-----`
const SELF = `-----BEGIN CERTIFICATE-----
MIIBkjCCATmgAwIBAgIUCPhgqmt6NeoApCOWC2Rk4mw9riwwCgYIKoZIzj0EAwIw
HjEcMBoGA1UEAwwTZGMwMS5yb21hc2hrYS5sb2NhbDAgFw0yNjExMzAwOTM5NTha
GA8yMTI2MTEwNjA5Mzk1OFowHjEcMBoGA1UEAwwTZGMwMS5yb21hc2hrYS5sb2Nh
bDBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABGh56gthOF/rxdUTgb1li+1lv4Wi
A1c/2Qs0I5nEsrOFOwFHIOJONYu2pVGEkVAYBfDn2XbTrNlnR72ES491bZKjUzBR
MB0GA1UdDgQWBBQDTnoMC0JMbcvZ2uZmfFLqmp5ErDAfBgNVHSMEGDAWgBQDTnoM
C0JMbcvZ2uZmfFLqmp5ErDAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0cA
MEQCIGdNRSUVpfgskZUcwBQUUbTyAzPFei3yKK8R4hs3EoNPAiApxF721+frkNLu
eB0f68nitLaEm1gCPS4aEG0KB/FBCA==
-----END CERTIFICATE-----`

const NOW = Date.parse('2030-01-01')

class MemStore {
  entries: TrustEntry[] = []
  saves = 0
  getTrust() {
    return this.entries
  }
  async saveTrust(e: TrustEntry[]) {
    this.entries = e
    this.saves++
  }
}

function setup() {
  const store = new MemStore()
  const asked: Array<TrustRequest | null> = []
  const trust = new Trust(store, (_id, r) => asked.push(r))
  return { store, asked, trust }
}

const cert = { fingerprint: 'AA:BB', subject: 'dc01', issuer: 'dc01', validTo: '2027-05-14T00:00:00.000Z' }

describe('Trust', () => {
  it('asks about a new certificate, remembers it, then passes silently', async () => {
    const { store, asked, trust } = setup()
    const first = trust.check('s1', 'rdp', 'dc01', 3389, cert)
    await Promise.resolve()
    expect(asked[0]).toMatchObject({
      sessionId: 's1',
      service: 'rdp',
      state: 'new',
      host: 'dc01',
      port: 3389,
      fingerprint: 'AA:BB'
    })
    trust.answer('s1', true, true)
    expect(await first).toBe(true)
    expect(asked.at(-1)).toBeNull() // the card goes away
    expect(store.entries).toMatchObject([{ kind: 'tls', host: 'dc01', port: 3389, fingerprint: 'AA:BB', subject: 'dc01' }])
    expect(await trust.check('s2', 'rdp', 'DC01', 3389, cert)).toBe(true)
    expect(asked).toHaveLength(2)
    expect(trust.get('tls', 'dc01', 3389)?.fingerprint).toBe('AA:BB')
  })

  it('a changed certificate is asked about and replaces the old one', async () => {
    const { store, asked, trust } = setup()
    store.entries = [{ kind: 'tls', host: 'dc01', port: 3389, fingerprint: 'OLD', savedAt: '2026-01-01' }]
    const r = trust.check('s1', 'rdp', 'dc01', 3389, cert)
    await Promise.resolve()
    expect(asked[0]).toMatchObject({ state: 'changed', oldFingerprint: 'OLD', fingerprint: 'AA:BB' })
    trust.answer('s1', true, false) // the card has no "only this time" for a changed one
    expect(await r).toBe(true)
    expect(store.entries.map((e) => e.fingerprint)).toEqual(['AA:BB'])
  })

  it('accepted only this time: not saved, not asked again until restart', async () => {
    const { store, asked, trust } = setup()
    const r = trust.check('s1', 'ftps', 'ftp.x', 21, cert)
    await Promise.resolve()
    trust.answer('s1', true, false)
    expect(await r).toBe(true)
    expect(store.saves).toBe(0)
    expect(await trust.check('s2', 'ftps', 'ftp.x', 21, cert)).toBe(true)
    expect(asked.filter(Boolean)).toHaveLength(1)
  })

  it('declined, cancelled when the tab closes, and kept apart by kind and port', async () => {
    const { store, trust } = setup()
    const r = trust.check('s1', 'ssh', 'h', 22, { fingerprint: 'SHA256:x' })
    await Promise.resolve()
    trust.answer('s1', false, true)
    expect(await r).toBe(false)
    const c = trust.check('s2', 'ssh', 'h', 22, { fingerprint: 'SHA256:x' })
    await Promise.resolve()
    expect(trust.isAsking('s2')).toBe(true)
    trust.cancel('s2')
    expect(await c).toBe(false)
    store.entries = [{ kind: 'ssh', host: 'h', port: 22, fingerprint: 'SHA256:x', savedAt: '' }]
    expect(trust.get('tls', 'h', 22)).toBeNull()
    expect(trust.get('ssh', 'h', 2222)).toBeNull()
    await trust.forget('ssh', 'h', 22)
    expect(store.entries).toEqual([])
  })
})

describe('certificates', () => {
  const root = new X509Certificate(ROOT)

  it('a chain to a trusted root, in date and for the address, passes', () => {
    const chain = parseChain(LEAF + '\n' + ROOT)
    expect(chain).toHaveLength(2)
    expect(chainTrusted(chain, 'srv.example.test', [root], NOW)).toBe(true)
    expect(chainTrusted(chain, 'other.example.test', [root], NOW)).toBe(false) // wrong name
    expect(chainTrusted(chain, 'srv.example.test', [], NOW)).toBe(false) // unknown root
    expect(chainTrusted(chain, 'srv.example.test', [root], Date.parse('2200-01-01'))).toBe(false) // expired
  })

  it('a self-signed certificate is not trusted and is described for the card', () => {
    const [self] = parseChain(SELF)
    expect(chainTrusted([self!], 'dc01.romashka.local', [root], NOW)).toBe(false)
    const d = describeCert(self!, '10.0.0.5')
    expect(d).toMatchObject({ subject: 'dc01.romashka.local', issuer: 'dc01.romashka.local', mismatch: true })
    expect(d.fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
    expect(describeCert(self!, 'dc01.romashka.local').mismatch).toBe(false)
  })
})

describe('SSH keys', () => {
  it('fingerprint as OpenSSH shows it, and the key type', () => {
    const key = Buffer.from('AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f', 'base64')
    expect(describeSshKey(key)).toEqual({
      fingerprint: 'SHA256:ZkAslGjFiUHdGf/WUL8rQvkib4PTvQatUV0OUQSncCA',
      keyType: 'ssh-ed25519'
    })
  })
})
