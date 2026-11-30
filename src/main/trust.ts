// Server identity checks: TLS certificates (RDP, FTPS) and SSH host keys (SSH, SFTP).
//
// Off by default (Settings, with an override per connection). When on:
// - a TLS certificate from a trusted authority whose name matches the address passes silently;
// - otherwise the fingerprint is compared with the remembered one (in the vault): the same one
//   passes, a new or changed one is shown in the session's tab and the user decides;
// - "remember" stores it in the vault; without it the answer holds until Orkestro quits.

import { X509Certificate, createHash } from 'node:crypto'
import * as tls from 'node:tls'
import { isIP } from 'node:net'
import type { TrustEntry } from '@shared/model'
import type { TrustRequest, TrustService } from '@shared/ipc'

export interface TrustStore {
  getTrust(): TrustEntry[]
  saveTrust(entries: TrustEntry[]): Promise<void>
}

/** What was presented, as the user sees it. */
export interface Presented {
  fingerprint: string
  keyType?: string
  subject?: string
  issuer?: string
  validTo?: string
  mismatch?: boolean
}

const key = (kind: string, host: string, port: number) => `${kind}|${host.toLowerCase()}|${port}`

export class Trust {
  private waiting = new Map<string, (a: { accept: boolean; remember: boolean }) => void>()
  /** Accepted without "remember": until Orkestro quits. */
  private once = new Map<string, string>()

  constructor(
    private store: TrustStore,
    private ask: (sessionId: string, request: TrustRequest | null) => void
  ) {}

  private find(kind: TrustEntry['kind'], host: string, port: number): TrustEntry | undefined {
    const k = key(kind, host, port)
    return this.store.getTrust().find((e) => key(e.kind, e.host, e.port) === k)
  }

  get(kind: TrustEntry['kind'], host: string, port: number): TrustEntry | null {
    return this.find(kind, host, port) ?? null
  }

  async forget(kind: TrustEntry['kind'], host: string, port: number): Promise<void> {
    const k = key(kind, host, port)
    this.once.delete(k)
    const all = this.store.getTrust()
    const rest = all.filter((e) => key(e.kind, e.host, e.port) !== k)
    if (rest.length !== all.length) await this.store.saveTrust(rest)
  }

  /** Is this certificate or key accepted? Asks in the session's tab when it's new or changed. */
  async check(sessionId: string, service: TrustService, host: string, port: number, p: Presented): Promise<boolean> {
    const kind = service === 'ssh' ? 'ssh' : 'tls'
    const k = key(kind, host, port)
    const saved = this.find(kind, host, port)
    if (saved?.fingerprint === p.fingerprint || this.once.get(k) === p.fingerprint) return true
    const request: TrustRequest = {
      sessionId,
      service,
      state: saved ? 'changed' : 'new',
      host,
      port,
      ...p,
      oldFingerprint: saved?.fingerprint
    }
    this.cancel(sessionId) // an earlier question for this tab is void
    const answer = await new Promise<{ accept: boolean; remember: boolean }>((resolve) => {
      this.waiting.set(sessionId, resolve)
      this.ask(sessionId, request)
    })
    if (!answer.accept) return false
    // A changed one is replaced (the card has no "only this time" for it).
    if (answer.remember || saved) {
      const entry: TrustEntry = { kind, host, port, ...p, savedAt: new Date().toISOString() }
      delete (entry as { mismatch?: boolean }).mismatch
      const rest = this.store.getTrust().filter((e) => key(e.kind, e.host, e.port) !== k)
      await this.store.saveTrust([...rest, entry])
    } else {
      this.once.set(k, p.fingerprint)
    }
    return true
  }

  /** The user's answer from the tab. */
  answer(sessionId: string, accept: boolean, remember: boolean): void {
    const resolve = this.waiting.get(sessionId)
    if (!resolve) return
    this.waiting.delete(sessionId)
    this.ask(sessionId, null)
    resolve({ accept, remember })
  }

  /** The tab closed or the connection ended while asking: treat as declined. */
  cancel(sessionId: string): void {
    this.answer(sessionId, false, false)
  }

  isAsking(sessionId: string): boolean {
    return this.waiting.has(sessionId)
  }
}

// ---- TLS ----

/** Certificates of a PEM chain, leaf first. */
export function parseChain(pem: string): X509Certificate[] {
  const out: X509Certificate[] = []
  for (const m of pem.matchAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)) {
    try {
      out.push(new X509Certificate(m[0]))
    } catch {
      /* skip a broken one */
    }
  }
  return out
}

let roots: X509Certificate[] | null = null

/** Trusted authorities: the system's (macOS keychain) and Node's bundled list. */
function trustedRoots(): X509Certificate[] {
  if (roots) return roots
  const pems = new Set<string>(tls.rootCertificates)
  try {
    const sys = (tls as unknown as { getCACertificates?: (t: string) => string[] }).getCACertificates?.('system')
    for (const p of sys ?? []) pems.add(p)
  } catch {
    /* older runtime: bundled roots only */
  }
  roots = parseChain([...pems].join('\n'))
  return roots
}

const nameOf = (dn: string) =>
  dn
    .split('\n')
    .find((l) => l.startsWith('CN='))
    ?.slice(3) ??
  dn.split('\n')[0] ??
  ''

function matchesHost(c: X509Certificate, host: string): boolean {
  return !!(isIP(host) ? c.checkIP(host) : c.checkHost(host))
}

/**
 * Does the chain lead to a trusted authority, with every certificate in date and the leaf
 * matching the address? (`authorities` is for tests.)
 */
export function chainTrusted(chain: X509Certificate[], host: string, authorities = trustedRoots(), now = Date.now()): boolean {
  if (!chain.length || !matchesHost(chain[0]!, host)) return false
  const inDate = (c: X509Certificate) => Date.parse(c.validFrom) <= now && now <= Date.parse(c.validTo)
  let cur = chain[0]!
  for (let depth = 0; depth < 10; depth++) {
    if (!inDate(cur)) return false
    if (authorities.some((r) => cur.checkIssued(r) && cur.verify(r.publicKey) && inDate(r))) return true
    const next = chain.find((c) => c !== cur && cur.checkIssued(c) && cur.verify(c.publicKey))
    if (!next) return false
    cur = next
  }
  return false
}

/** What the user sees about a certificate. */
export function describeCert(c: X509Certificate, host: string): Presented {
  return {
    fingerprint: c.fingerprint256,
    subject: nameOf(c.subject),
    issuer: nameOf(c.issuer),
    validTo: new Date(c.validTo).toISOString(),
    mismatch: !matchesHost(c, host)
  }
}

// ---- SSH ----

/** OpenSSH-style fingerprint (SHA256:base64 without padding) and the key type. */
export function describeSshKey(key: Buffer): Presented {
  let keyType: string | undefined
  if (key.length >= 4) {
    const n = key.readUInt32BE(0)
    if (n > 0 && n < 64 && key.length >= 4 + n) keyType = key.toString('ascii', 4, 4 + n)
  }
  return { fingerprint: 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, ''), keyType }
}
