// Менеджер RDP-сессий. Каждая сессия — вспомогательный процесс ork-rdp-helper (FreeRDP).
// Из его stdout читаем картинку (size/tile), в stdin пишем ввод (мышь/клавиши/колесо).

import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { app } from 'electron'

export interface RdpConnectInfo {
  sessionId: string
  host: string
  port: number
  username: string
  domain: string
  password?: string
  width: number
  height: number
}

export type RdpStatus = 'connecting' | 'ready' | 'closed' | 'error'

export interface RdpOut {
  size: (sessionId: string, w: number, h: number) => void
  tile: (sessionId: string, x: number, y: number, w: number, h: number, bgra: Buffer) => void
  status: (sessionId: string, status: RdpStatus, message?: string) => void
}

interface Session {
  proc: ChildProcess
  buf: Buffer
}

function helperPath(): string {
  // В собранном приложении — в ресурсах; в разработке — в native/rdp-helper/build.
  if (app.isPackaged) return join(process.resourcesPath, 'rdp', 'ork-rdp-helper')
  return join(app.getAppPath(), 'native/rdp-helper/build/ork-rdp-helper')
}

// Кодирование сообщений для stdin helper: [u8 type][u32 len][payload], big-endian.
function msg(type: number, payload: Buffer): Buffer {
  const h = Buffer.alloc(5)
  h.writeUInt8(type, 0)
  h.writeUInt32BE(payload.length, 1)
  return Buffer.concat([h, payload])
}

export class RdpManager {
  private sessions = new Map<string, Session>()

  constructor(private out: RdpOut) {}

  open(info: RdpConnectInfo): void {
    if (this.sessions.has(info.sessionId)) this.close(info.sessionId)
    this.out.status(info.sessionId, 'connecting')

    let proc: ChildProcess
    try {
      proc = spawn(
        helperPath(),
        [info.host, String(info.port), info.username, info.domain, String(info.width), String(info.height)],
        { env: { ...process.env, ORK_RDP_PW: info.password ?? '' }, stdio: ['pipe', 'pipe', 'pipe'] }
      )
    } catch (e) {
      this.out.status(info.sessionId, 'error', (e as Error).message)
      return
    }

    const sess: Session = { proc, buf: Buffer.alloc(0) }
    this.sessions.set(info.sessionId, sess)

    proc.stdout!.on('data', (chunk: Buffer) => {
      sess.buf = sess.buf.length ? Buffer.concat([sess.buf, chunk]) : chunk
      this.drain(info.sessionId, sess)
    })
    proc.stderr!.on('data', (d: Buffer) => this.out.status(info.sessionId, 'connecting', d.toString().trim()))
    proc.on('error', (e) => this.out.status(info.sessionId, 'error', e.message))
    proc.on('exit', () => {
      this.sessions.delete(info.sessionId)
      this.out.status(info.sessionId, 'closed')
    })
  }

  private drain(sessionId: string, sess: Session): void {
    let off = 0
    const b = sess.buf
    while (b.length - off >= 5) {
      const type = b.readUInt8(off)
      const len = b.readUInt32BE(off + 1)
      if (b.length - off - 5 < len) break
      const p = b.subarray(off + 5, off + 5 + len)
      if (type === 1 && len >= 4) {
        this.out.size(sessionId, p.readUInt16BE(0), p.readUInt16BE(2))
      } else if (type === 2 && len >= 8) {
        const x = p.readUInt16BE(0), y = p.readUInt16BE(2), w = p.readUInt16BE(4), h = p.readUInt16BE(6)
        this.out.tile(sessionId, x, y, w, h, Buffer.from(p.subarray(8)))
      } else if (type === 9) {
        const text = p.toString('utf8')
        if (text === 'connected') this.out.status(sessionId, 'ready')
        else this.out.status(sessionId, text === 'closed' ? 'closed' : 'connecting', text)
      }
      off += 5 + len
    }
    sess.buf = off > 0 ? b.subarray(off) : b
  }

  private send(sessionId: string, m: Buffer): void {
    const s = this.sessions.get(sessionId)
    if (s?.proc.stdin?.writable) s.proc.stdin.write(m)
  }

  mouse(sessionId: string, flags: number, x: number, y: number): void {
    const p = Buffer.alloc(6)
    p.writeUInt16BE(flags & 0xffff, 0)
    p.writeUInt16BE(x & 0xffff, 2)
    p.writeUInt16BE(y & 0xffff, 4)
    this.send(sessionId, msg(1, p))
  }

  key(sessionId: string, flags: number, code: number): void {
    const p = Buffer.alloc(4)
    p.writeUInt16BE(flags & 0xffff, 0)
    p.writeUInt16BE(code & 0xffff, 2)
    this.send(sessionId, msg(2, p))
  }

  unicode(sessionId: string, flags: number, code: number): void {
    const p = Buffer.alloc(4)
    p.writeUInt16BE(flags & 0xffff, 0)
    p.writeUInt16BE(code & 0xffff, 2)
    this.send(sessionId, msg(4, p))
  }

  wheel(sessionId: string, delta: number): void {
    const p = Buffer.alloc(2)
    p.writeInt16BE(Math.max(-32768, Math.min(32767, delta)), 0)
    this.send(sessionId, msg(5, p))
  }

  close(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    try {
      s.proc.stdin?.end()
      s.proc.kill()
    } catch {
      /* noop */
    }
    this.sessions.delete(sessionId)
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }
}
