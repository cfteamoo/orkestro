// SSH session manager. Each session is an ssh2 client plus an interactive shell stream.
// Output goes to the renderer as events; input and resize come back by session id.

import { Client, type ClientChannel } from 'ssh2'
import type { WebContents } from 'electron'
import { dial } from '../net'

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
  /** The VPN came up just now: connect once more if the server gives no answer. */
  retry?: boolean
  onRetry?: () => void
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
  /** Stops connecting when the tab is closed first. */
  abort: AbortController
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

    const id = info.sessionId
    const client = new Client()
    const session: Session = { client, abort: new AbortController() }
    this.sessions.set(id, session)
    // A reconnect reuses the id: events of an older client must not touch the new session.
    const current = () => this.sessions.get(id) === session
    this.emitStatus(id, 'connecting')

    // The socket and the client both report a broken connection: it is shown (and logged) once.
    let failed = false
    const fail = (message: string) => {
      if (failed || !current()) return
      failed = true
      this.emitStatus(id, 'error', message)
    }
    // The session ended by itself (shell exited, connection lost or never made). A tab that is
    // closed or reconnected goes through close() and gets no status.
    const end = () => {
      if (!current()) return
      this.sessions.delete(id)
      try {
        session.stream?.close()
        client.end()
      } catch {
        /* already closed */
      }
      this.emitStatus(id, 'closed')
    }

    client.on('ready', () => {
      client.shell({ term: 'xterm-256color', cols: info.cols, rows: info.rows }, (err, stream) => {
        if (err) {
          fail(err.message)
          end()
          return
        }
        if (!current()) {
          stream.close()
          return
        }
        session.stream = stream
        this.emitStatus(id, 'ready')
        if (info.cwd) stream.write(`cd ${shellQuote(info.cwd)}\n`)
        stream.on('data', (d: Buffer) => this.send(this.channels.data, { sessionId: id, data: d.toString('base64') }))
        stream.stderr.on('data', (d: Buffer) => this.send(this.channels.data, { sessionId: id, data: d.toString('base64') }))
        stream.on('close', end)
      })
    })

    client.on('error', (err) => fail(err.message))
    client.on('close', end)

    // keyboard-interactive with the same password (many servers ask this way).
    client.on('keyboard-interactive', (_n, _i, _l, _p, finish) => finish([info.password ?? '']))

    dial(info.host, info.port, { retry: info.retry, onRetry: info.onRetry, signal: session.abort.signal }).then(
      (sock) => {
        if (!current()) {
          sock.destroy()
          return
        }
        client.connect({
          sock,
          username: info.username,
          password: info.password,
          tryKeyboard: true,
          // A lost link (the VPN dropped) is noticed in ~10 s: a ping every 5 s, given up after 2 unanswered.
          keepaliveInterval: 5000,
          keepaliveCountMax: 2,
          ...hostKeyOptions(info.verifyHost)
        })
      },
      (err: Error) => {
        fail(err.message) // no connection at all: the client never started
        end()
      }
    )
  }

  write(sessionId: string, data: string): void {
    this.sessions.get(sessionId)?.stream?.write(data)
  }

  resize(sessionId: string, cols: number, rows: number): void {
    this.sessions.get(sessionId)?.stream?.setWindow(rows, cols, 0, 0)
  }

  /** Close a session (tab closed or reconnecting); false if it had ended already. */
  close(sessionId: string): boolean {
    const s = this.sessions.get(sessionId)
    if (!s) return false
    this.sessions.delete(sessionId)
    s.abort.abort()
    try {
      s.stream?.close()
      s.client.end()
    } catch {
      /* already closed */
    }
    return true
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
