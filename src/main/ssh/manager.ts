// Менеджер SSH-сессий. Каждая сессия: клиент ssh2 + интерактивный shell-поток.
// Вывод уходит в renderer событием, ввод и resize приходят обратно по id сессии.

import { Socket } from 'node:net'
import { Client, type ClientChannel } from 'ssh2'
import type { WebContents } from 'electron'

export interface SshConnectInfo {
  sessionId: string
  host: string
  port: number
  username: string
  /** Открытый пароль (используется один раз, нигде не сохраняется). */
  password?: string
  cols: number
  rows: number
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
        stream.on('data', (d: Buffer) => this.send(this.channels.data, { sessionId: info.sessionId, data: d.toString('base64') }))
        stream.stderr.on('data', (d: Buffer) => this.send(this.channels.data, { sessionId: info.sessionId, data: d.toString('base64') }))
        stream.on('close', () => this.close(info.sessionId))
      })
    })

    client.on('error', (err) => this.emitStatus(info.sessionId, 'error', err.message))
    client.on('close', () => {
      this.sessions.delete(info.sessionId)
      this.emitStatus(info.sessionId, 'closed')
    })

    // Свой сокет с TCP_NODELAY: каждое нажатие уходит сразу, без задержки Нейгла.
    const sock = new Socket()
    sock.setNoDelay(true)
    sock.on('error', (err) => this.emitStatus(info.sessionId, 'error', err.message))
    sock.connect(info.port, info.host, () => {
      client.connect({
        sock,
        username: info.username,
        password: info.password,
        tryKeyboard: true,
        keepaliveInterval: 20000
      })
    })

    // keyboard-interactive с тем же паролем (многие серверы просят так).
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

/** Привязать менеджер к конкретному окну. */
export function makeSshManager(wc: WebContents, channels: { data: string; status: string }): SshManager {
  return new SshManager((channel, payload) => {
    if (!wc.isDestroyed()) wc.send(channel, payload)
  }, channels)
}
