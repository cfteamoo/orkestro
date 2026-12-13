// TCP connections for SSH, SFTP and FTP: a time limit, and — right after a VPN came up — one
// more try when the server never answered. Nothing reached the server in that case, so a
// password is never tried twice.

import { Socket } from 'node:net'
import { T } from './i18n'

/** A server that doesn't answer gives up after this long (instead of the system's minute or more). */
export const CONNECT_TIMEOUT_MS = 15_000
/**
 * The first try when a second one may follow: a TCP handshake takes well under a second even
 * over a VPN, so a server silent this long is not coming — the second try starts sooner.
 */
export const FIRST_TRY_MS = 8_000

/** Errors where nothing reached the server, or its name did not resolve (yet). */
const NO_ANSWER = new Set([
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ENETDOWN',
  'EHOSTDOWN',
  'EADDRNOTAVAIL',
  'ENOTFOUND',
  'EAI_AGAIN'
])

export function noAnswer(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException | null)?.code
  return typeof code === 'string' && NO_ANSWER.has(code)
}

/** "No response in 15 s" (code ETIMEDOUT, so noAnswer() knows it). */
export function noResponseError(ms = CONNECT_TIMEOUT_MS): Error {
  const e: NodeJS.ErrnoException = new Error(T().main.noResponse(ms / 1000))
  e.code = 'ETIMEDOUT'
  return e
}

export interface DialOptions {
  /** Try once more if the first attempt got no answer. */
  retry?: boolean
  /** Called before the second attempt. */
  onRetry?: () => void
  /** The tab was closed: stop connecting. */
  signal?: AbortSignal
  timeoutMs?: number
}

/** Run a connection step; once more if it got no answer and a retry is allowed. */
export async function withRetry<T>(
  step: () => Promise<T>,
  o: Pick<DialOptions, 'retry' | 'onRetry' | 'signal'>,
  failedQuietly: (e: unknown) => boolean = noAnswer
): Promise<T> {
  try {
    return await step()
  } catch (e) {
    if (!o.retry || o.signal?.aborted || !failedQuietly(e)) throw e
    o.onRetry?.()
    return step()
  }
}

/** A connected TCP socket (TCP_NODELAY: every keystroke goes out at once). */
export function dial(host: string, port: number, o: DialOptions = {}): Promise<Socket> {
  const limit = o.timeoutMs ?? CONNECT_TIMEOUT_MS
  let tries = 0
  return withRetry(() => dialOnce(host, port, o, tries++ === 0 && o.retry ? Math.min(FIRST_TRY_MS, limit) : limit), o)
}

function dialOnce(host: string, port: number, o: DialOptions, ms: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new Error('canceled'))
    const sock = new Socket()
    sock.setNoDelay(true)
    sock.setTimeout(ms)
    const finish = (err?: Error) => {
      sock.setTimeout(0)
      sock.off('timeout', onTimeout)
      sock.off('error', onError)
      o.signal?.removeEventListener('abort', onAbort)
      if (!err) return resolve(sock)
      sock.on('error', () => undefined) // anything after this is of no interest
      sock.destroy()
      reject(err)
    }
    const onTimeout = () => finish(noResponseError(ms))
    const onError = (e: Error) => finish(e)
    const onAbort = () => finish(new Error('canceled'))
    sock.once('timeout', onTimeout)
    sock.once('error', onError)
    o.signal?.addEventListener('abort', onAbort, { once: true })
    sock.connect(port, host, () => finish())
  })
}

/** The port a connection reaches: its own, or the protocol's usual one. */
export function serverPort(node: { kind: string; port?: number; encryption?: string }): number {
  if (node.port) return node.port
  if (node.kind === 'rdp') return 3389
  if (node.kind === 'ftp' && node.encryption !== 'sftp') return 21
  return 22
}

/**
 * Does the server's port answer? Only a TCP handshake, closed at once: nothing is sent, so no
 * login is tried. null = it answers; otherwise the error text (with its code, for explainError).
 */
export async function probeServer(host: string, port: number, o: DialOptions = {}): Promise<string | null> {
  try {
    const sock = await dial(host, port, o)
    sock.destroy()
    return null
  } catch (e) {
    const err = e as NodeJS.ErrnoException
    const msg = err.message || String(e)
    return err.code && !msg.includes(err.code) ? `${msg} (${err.code})` : msg
  }
}
