// SSH session manager. Each session is an ssh2 client plus an interactive shell stream.
// Output goes to the renderer as events; input and resize come back by session id.

import { Socket } from 'node:net'
import { Client, type ClientChannel } from 'ssh2'
import type { WebContents } from 'electron'
import { T } from '../i18n'

/** A server that doesn't answer gives up after this long (instead of the system's minute or more). */
export const CONNECT_TIMEOUT_MS = 15_000

export interface SshConnectInfo {
  sessionId: string
  host: string
  port: number
  username: string
  /** Plain password (used once, never stored). */
  password?: string
  cols: number
  rows: number
  cwd?: string
  /** Key check on: is the server's host key accepted? (may ask the user) */
  verifyHost?: (key: Buffer) => Promise<boolean>
}

/** ssh2 options for the host key check: the user may take a while to answer. */
export function hostKeyOptions(verify?: (key: Buffer) => Promise<boolean>) {
  if (!verify) return {}
  return {
    hostVerifier: (key: Buffer, done: (ok: boolean) => void) => {
      verify(key).then(done, () => done(false))
    },
    // OpenSSH gives a client 2 minutes to log in (LoginGraceTime).
    readyTimeout: 120_000
  }
}

/** Single-quote for POSIX shells. */
function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`
}

export type SshStatus = 'connecting' | 'ready' | 'closed' | 'error'

interface Session {
  client: Client
  stream?: ClientChannel
}

export class SshManager {
  private sessions = new Map<string, Session>()

  constructor(
    private send: (channel: string, payload: unknown) => void,
    private readonly channels: { data: string; status: string }
  ) {}

  get count(): number {
    return this.sessions.size
  }

  private emitStatus(sessionId: string, status: SshStatus, message?: string): void {
    this.send(this.channels.status, { sessionId, status, message })
  }

  open(info: SshConnectInfo): void {
    if (this.sessions.has(info.sessionId)) this.close(info.sessionId)

    const client = new Client()
    this.sessions.set(info.sessionId, { client })
    this.emitStatus(info.sessionId, 'connecting')

    client.on('ready', () => {
      client.shell({ term: 'xterm-256color', cols: info.cols, rows: info.rows }, (err, stream) => {
        if (err) {
          this.emitStatus(info.sessionId, 'error', err.message)
          this.close(info.sessionId)
          return
        }
        const s = this.sessions.get(info.sessionId)
        if (!s) {
          stream.close()
          return
        }
        s.stream = stream
        this.emitStatus(info.sessionId, 'ready')
        if (info.cwd) stream.write(`cd ${shellQuote(info.cwd)}\n`)
        stream.on('data', (d: Buffer) => this.send(this.channels.data, { sessionId: info.sessionId, data: d.toString('base64') }))
        stream.stderr.on('data', (d: Buffer) =>
          this.send(this.channels.data, { sessionId: info.sessionId, data: d.toString('base64') })
        )
        stream.on('close', () => this.close(info.sessionId))
      })
    })

    client.on('error', (err) => this.emitStatus(info.sessionId, 'error', err.message))
    client.on('close', () => {
      this.sessions.delete(info.sessionId)
      this.emitStatus(info.sessionId, 'closed')
    })

    // Own socket with TCP_NODELAY: every keystroke goes out at once, no Nagle delay.
    const sock = new Socket()
    sock.setNoDelay(true)
    sock.setTimeout(CONNECT_TIMEOUT_MS)
    sock.once('timeout', () => sock.destroy(new Error(T().main.noResponse(CONNECT_TIMEOUT_MS / 1000))))
    sock.on('error', (err) => this.emitStatus(info.sessionId, 'error', err.message))
    sock.connect(info.port, info.host, () => {
      sock.setTimeout(0)
      client.connect({
        sock,
        username: info.username,
        password: info.password,
        tryKeyboard: true,
        keepaliveInterval: 20000,
        ...hostKeyOptions(info.verifyHost)
      })
    })

    // keyboard-interactive with the same password (many servers ask this way).
    client.on('keyboard-interactive', (_n, _i, _l, _p, finish) => finish([info.password ?? '']))
  }

  write(sessionId: string, data: string): void {
    this.sessions.get(sessionId)?.stream?.write(data)
  }

  resize(sessionId: string, cols: number, rows: number): void {
    this.sessions.get(sessionId)?.stream?.setWindow(rows, cols, 0, 0)
  }

  close(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    try {
      s.stream?.close()
      s.client.end()
    } catch {
      /* already closed */
    }
    this.sessions.delete(sessionId)
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }
}

/** Bind a manager to a window. */
export function makeSshManager(wc: WebContents, channels: { data: string; status: string }): SshManager {
  return new SshManager((channel, payload) => {
    if (!wc.isDestroyed()) wc.send(channel, payload)
  }, channels)
}
