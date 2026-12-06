// RDP session manager. Each session is a helper process (orkestro-classic-rdp-helper, FreeRDP).
// Frames, info, clipboard, cursor and file-transfer messages come from its protocol
// output; input, resize requests, clipboard text, files and images go to its stdin.
// See native/rdp-helper/helper.c and clipfiles.c.

import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { app } from 'electron'
import { T } from '../i18n'
import { FrameReader } from './framing'

/** Mac clipboard text larger than this is not sent to the servers (the helper accepts up to 32 MB). */
export const MAX_CLIP_BYTES = 32 * 1024 * 1024

export interface RdpConnectInfo {
  sessionId: string
  host: string
  port: number
  username: string
  domain: string
  password?: string
  width: number
  height: number
  /** ORK_RDP_OPTS: graphics mode and performance flags. */
  options: string
}

export type RdpStatus = 'connecting' | 'ready' | 'closed' | 'error'

export type RdpCursor =
  | { kind: 'cursor-new'; id: number; w: number; h: number; hotX: number; hotY: number; rgba: Buffer }
  | { kind: 'cursor-set'; id: number }
  | { kind: 'cursor-hide' }
  | { kind: 'cursor-default' }

export interface RdpOut {
  size: (sessionId: string, w: number, h: number) => void
  /** One whole frame: every tile the server sent until the helper's frame-end mark. */
  frame: (sessionId: string, tiles: RdpTile[]) => void
  status: (sessionId: string, status: RdpStatus, message?: string) => void
  info: (sessionId: string, text: string) => void
  clipboard: (sessionId: string, text: string) => void
  cursor: (sessionId: string, c: RdpCursor) => void
  /** Files copied on the server ("isDir\tsize\tpath" lines). */
  files: (sessionId: string, list: string) => void
  fileProgress: (sessionId: string, p: RdpFileProgress) => void
  /** Server files were downloaded into this folder. */
  filesDone: (sessionId: string, dir: string) => void
  filesError: (sessionId: string, message: string) => void
  /** An image copied on the server: PNG bytes or a Windows DIB. */
  image: (sessionId: string, format: 'png' | 'dib', data: Buffer) => void
  /** The server pastes the Mac image: answer with imageData(). */
  imageRequest: (sessionId: string, format: 'png' | 'dib') => void
  /** Certificate check on: the server's certificate chain (PEM); answer with certAnswer(). */
  certificate: (sessionId: string, host: string, port: number, pem: string) => void
  /** The server gave no answer right after the VPN came up: the helper tries once more. */
  retrying: (sessionId: string) => void
}

export interface RdpTile {
  x: number
  y: number
  w: number
  h: number
  /** RGBA, alpha 255. */
  rgba: Buffer
}

/** A frame is passed on at its end mark, or earlier if it grows this large (safety). */
const MAX_FRAME_TILES = 256

export interface RdpFileProgress {
  direction: 'download' | 'upload'
  index: number
  count: number
  done: number
  total: number
}

interface Session {
  proc: ChildProcess
  reader: FrameReader
  /** Last helper log lines (stderr), shown when the connection fails. */
  log: string[]
  error?: string
  ready: boolean
  /** Tiles of the frame being received. */
  tiles: RdpTile[]
}

const LOG_LINES = 30

function helperPath(): string {
  // Packaged: Contents/Resources/rdp (macOS) or resources\rdp (Windows, with its DLLs);
  // development: native/rdp-helper/build.
  // Full names, as the owner wants them in Task Manager / Activity Monitor (no "ork-").
  const name = process.platform === 'win32' ? 'orkestro-classic-rdp-helper.exe' : 'orkestro-classic-rdp-helper'
  if (app.isPackaged) return join(process.resourcesPath, 'rdp', name)
  return join(app.getAppPath(), 'native/rdp-helper/build', name)
}

// Messages for the helper's stdin: [u8 type][u32 len][payload], big-endian.
function msg(type: number, payload: Buffer): Buffer {
  const h = Buffer.alloc(5)
  h.writeUInt8(type, 0)
  h.writeUInt32BE(payload.length, 1)
  return Buffer.concat([h, payload])
}

export class RdpManager {
  private sessions = new Map<string, Session>()

  constructor(private out: RdpOut) {}

  get sessionIds(): string[] {
    return [...this.sessions.keys()]
  }

  /** Sessions that exist (connecting or connected). */
  get count(): number {
    return this.sessions.size
  }

  isReady(sessionId: string): boolean {
    return this.sessions.get(sessionId)?.ready ?? false
  }

  /** Opening a session with an existing id always ends the old process first. */
  open(info: RdpConnectInfo): void {
    if (this.sessions.has(info.sessionId)) this.close(info.sessionId)
    this.out.status(info.sessionId, 'connecting')

    let proc: ChildProcess
    try {
      proc = spawn(
        helperPath(),
        [info.host, String(info.port), info.username, info.domain, String(info.width), String(info.height)],
        {
          env: { ...process.env, ORK_RDP_PW: info.password ?? '', ORK_RDP_OPTS: info.options, WLOG_LEVEL: 'INFO' },
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true // Windows: no console window for the helper
        }
      )
    } catch (e) {
      this.out.status(info.sessionId, 'error', (e as Error).message)
      return
    }

    const sess: Session = { proc, reader: new FrameReader(), log: [], ready: false, tiles: [] }
    this.sessions.set(info.sessionId, sess)

    proc.stdout!.on('data', (chunk: Buffer) => {
      sess.reader.push(chunk)
      this.drain(info.sessionId, sess)
    })
    proc.stderr!.on('data', (d: Buffer) => {
      for (const line of d.toString().split('\n')) {
        const t = line.trim()
        if (t) sess.log.push(t)
      }
      if (sess.log.length > LOG_LINES) sess.log.splice(0, sess.log.length - LOG_LINES)
    })
    proc.on('error', (e) => {
      sess.error = T().main.helperStartFailed(e.message)
      this.out.status(info.sessionId, 'error', sess.error)
    })
    proc.on('exit', (code, signal) => {
      // A newer process may already own this id (reconnect): only clean up our own entry.
      if (this.sessions.get(info.sessionId) === sess) this.sessions.delete(info.sessionId)
      else return
      if (sess.error || (!sess.ready && code !== 0)) {
        const head = sess.error ?? T().main.helperExited(String(code ?? signal))
        this.out.status(info.sessionId, 'error', [head, '', ...sess.log.slice(-12)].join('\n'))
      } else {
        this.out.status(info.sessionId, 'closed')
      }
    })
  }

  private drain(sessionId: string, sess: Session): void {
    for (let m = sess.reader.next(); m; m = sess.reader.next()) {
      const { type, payload: p } = m
      const len = p.length
      switch (type) {
        case 1:
          if (len >= 4) this.out.size(sessionId, p.readUInt16BE(0), p.readUInt16BE(2))
          break
        case 2:
          if (len >= 8) {
            const x = p.readUInt16BE(0),
              y = p.readUInt16BE(2),
              w = p.readUInt16BE(4),
              h = p.readUInt16BE(6)
            sess.tiles.push({ x, y, w, h, rgba: p.subarray(8) })
            if (sess.tiles.length >= MAX_FRAME_TILES) this.flushFrame(sessionId, sess)
          }
          break
        case 14:
          this.flushFrame(sessionId, sess)
          break
        case 3:
          this.out.info(sessionId, p.toString('utf8'))
          break
        case 4:
          this.out.clipboard(sessionId, p.toString('utf8'))
          break
        case 5:
          if (len >= 12) {
            this.out.cursor(sessionId, {
              kind: 'cursor-new',
              id: p.readUInt32BE(0),
              w: p.readUInt16BE(4),
              h: p.readUInt16BE(6),
              hotX: p.readUInt16BE(8),
              hotY: p.readUInt16BE(10),
              rgba: p.subarray(12)
            })
          }
          break
        case 6:
          if (len >= 4) this.out.cursor(sessionId, { kind: 'cursor-set', id: p.readUInt32BE(0) })
          break
        case 7:
          this.out.cursor(sessionId, { kind: 'cursor-hide' })
          break
        case 8:
          this.out.cursor(sessionId, { kind: 'cursor-default' })
          break
        case 10:
          this.out.files(sessionId, p.toString('utf8'))
          break
        case 11:
          if (len >= 25) {
            this.out.fileProgress(sessionId, {
              direction: p.readUInt8(0) === 1 ? 'upload' : 'download',
              index: p.readUInt32BE(1),
              count: p.readUInt32BE(5),
              done: Number(p.readBigUInt64BE(9)),
              total: Number(p.readBigUInt64BE(17))
            })
          }
          break
        case 12:
          this.out.filesDone(sessionId, p.toString('utf8'))
          break
        case 13:
          this.out.filesError(sessionId, p.toString('utf8'))
          break
        case 15:
          if (len >= 1) this.out.image(sessionId, p.readUInt8(0) === 1 ? 'dib' : 'png', p.subarray(1))
          break
        case 16:
          if (len >= 1) this.out.imageRequest(sessionId, p.readUInt8(0) === 1 ? 'dib' : 'png')
          break
        case 17: {
          // host \n port \n flags \n PEM
          const text = p.toString('utf8')
          const [host = '', port = '0'] = text.split('\n', 2)
          const pem = text.split('\n').slice(3).join('\n')
          this.out.certificate(sessionId, host, Number(port) || 0, pem)
          break
        }
        case 9: {
          const text = p.toString('utf8')
          if (text === 'connected') {
            sess.ready = true
            this.out.status(sessionId, 'ready')
          } else if (text === 'retrying') {
            this.out.retrying(sessionId)
          } else if (text.startsWith('error:')) {
            sess.error = text.slice(6).trim()
          }
          break
        }
      }
    }
  }

  private flushFrame(sessionId: string, sess: Session): void {
    if (!sess.tiles.length) return
    const tiles = sess.tiles
    sess.tiles = []
    this.out.frame(sessionId, tiles)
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

  /** Resize request; desktop/device scale factors for High DPI (100 = normal). */
  resize(sessionId: string, w: number, h: number, desktopScale = 100, deviceScale = 100): void {
    const p = Buffer.alloc(8)
    p.writeUInt16BE(Math.max(0, Math.min(0xffff, Math.round(w))), 0)
    p.writeUInt16BE(Math.max(0, Math.min(0xffff, Math.round(h))), 2)
    p.writeUInt16BE(Math.max(100, Math.min(500, Math.round(desktopScale))), 4)
    p.writeUInt16BE(deviceScale, 6)
    this.send(sessionId, msg(3, p))
  }

  unicode(sessionId: string, flags: number, code: number): void {
    const p = Buffer.alloc(4)
    p.writeUInt16BE(flags & 0xffff, 0)
    p.writeUInt16BE(code & 0xffff, 2)
    this.send(sessionId, msg(4, p))
  }

  /** delta in RDP units (120 = one notch; positive = up / right). */
  wheel(sessionId: string, delta: number, horizontal: boolean): void {
    const p = Buffer.alloc(3)
    p.writeInt16BE(Math.max(-32768, Math.min(32767, Math.round(delta))), 0)
    p.writeUInt8(horizontal ? 1 : 0, 2)
    this.send(sessionId, msg(5, p))
  }

  /** Mac clipboard text for the server ('' = cleared). Too large texts are not sent. */
  clipboard(sessionId: string, text: string): void {
    const data = Buffer.from(text, 'utf8')
    if (data.length > MAX_CLIP_BYTES) return
    this.send(sessionId, msg(6, data))
  }

  /** Lock keys as on the Mac: Caps Lock from the event, Num Lock always on (a Mac keypad types digits). */
  syncLocks(sessionId: string, capsLock: boolean): void {
    const p = Buffer.alloc(4)
    p.writeUInt32BE((capsLock ? 0x04 : 0) | 0x02, 0)
    this.send(sessionId, msg(10, p))
  }

  /** Back / forward mouse buttons (RDP extended mouse event). */
  xmouse(sessionId: string, flags: number, x: number, y: number): void {
    const p = Buffer.alloc(6)
    p.writeUInt16BE(flags & 0xffff, 0)
    p.writeUInt16BE(x & 0xffff, 2)
    p.writeUInt16BE(y & 0xffff, 4)
    this.send(sessionId, msg(11, p))
  }

  /** Download the files announced by the server into dir. */
  filesDownload(sessionId: string, dir: string): void {
    this.send(sessionId, msg(7, Buffer.from(dir, 'utf8')))
  }

  /** Files copied in Finder (absolute paths): offered to the server for pasting. */
  filesLocal(sessionId: string, paths: string[]): void {
    this.send(sessionId, msg(8, Buffer.from(paths.join('\n'), 'utf8')))
  }

  filesDismiss(sessionId: string): void {
    this.send(sessionId, msg(9, Buffer.alloc(0)))
  }

  /** The Mac clipboard holds an image: the helper offers it to the server (PNG and DIB). */
  imageOffer(sessionId: string): void {
    this.send(sessionId, msg(12, Buffer.alloc(0)))
  }

  /** Answer to the certificate question: the connection goes on or stops. */
  certAnswer(sessionId: string, accept: boolean): void {
    this.send(sessionId, msg(14, Buffer.from([accept ? 1 : 0])))
  }

  /** Answer to an image request (null: the image could not be given). */
  imageData(sessionId: string, data: Buffer | null): void {
    this.send(sessionId, msg(13, data ?? Buffer.alloc(0)))
  }

  close(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    this.sessions.delete(sessionId)
    try {
      s.proc.stdin?.end()
      s.proc.kill()
    } catch {
      /* already gone */
    }
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }
}
