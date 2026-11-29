// Clipboard sync between the Mac and RDP sessions: text and files.
//
// macOS has no clipboard change notification for apps, so while RDP sessions exist the
// clipboard is polled once a second. What one server copies goes to the Mac and on to every
// other open session (server A → server B), but never back to the server it came from: the
// poll remembers it and does not send it again (no ping-pong).
//
// Files, server → Mac: the helper announces the files copied on the server. Sets up to
// AUTO_DOWNLOAD_LIMIT are downloaded right away into a temporary folder; larger ones wait
// for Download in the UI. When the download finishes, the files are put on the Mac
// clipboard (NSFilenamesPboardType), ready to paste in Finder.
// Files, Mac → server: paths copied in Finder are sent to the helper, which offers them to
// the server; the server pulls the contents while pasting.
//
// Passwords copied in Orkestro go only to the RDP session of the tab that was active (never to
// every open server, nor to servers that connect later), and are taken back when the password
// is cleared from the Mac clipboard.

import { clipboard } from 'electron'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import {
  AUTO_DOWNLOAD_LIMIT,
  buildFilenamesPlist,
  describeSet,
  fileUrlToPath,
  parseFileList,
  parseFilenamesPlist,
  summarize,
  type FileSetSummary
} from '@shared/clipfiles'
import type { RdpFileEvent } from '@shared/ipc'
import type { RdpFileProgress, RdpManager } from './manager'
import { T } from '../i18n'

const POLL_MS = 1000
const PROGRESS_MS = 150
const FILENAMES = 'NSFilenamesPboardType'

type MacClip = { kind: 'files'; paths: string[] } | { kind: 'text'; text: string } | { kind: 'empty' }

function readMac(): MacClip {
  try {
    const plist = clipboard.readBuffer(FILENAMES).toString('utf8')
    const paths = parseFilenamesPlist(plist)
    if (paths.length) return { kind: 'files', paths }
    const p = fileUrlToPath(clipboard.read('public.file-url'))
    if (p) return { kind: 'files', paths: [p] }
  } catch {
    /* not macOS or no file formats */
  }
  const text = clipboard.readText()
  return text ? { kind: 'text', text } : { kind: 'empty' }
}

function signature(c: MacClip): string {
  if (c.kind === 'files') return 'f:' + c.paths.join('\n')
  if (c.kind === 'text') return 't:' + c.text
  return ''
}

interface Offer {
  summary: FileSetSummary
  label: string
  dir?: string
}

export class ClipboardSync {
  private timer: NodeJS.Timeout | null = null
  private lastSeen: string
  private lastRemote: string | null = null
  private localLabel = ''
  private offers = new Map<string, Offer>()
  /** A password copied in Orkestro and the only session that may get it. */
  private secret: { sig: string; session: string | null } | null = null
  private lastProgress = new Map<string, number>()
  private seq = 0

  constructor(
    private rdp: RdpManager,
    private emit: (e: RdpFileEvent) => void,
    private tempRoot: string
  ) {
    this.lastSeen = signature(readMac())
    // Downloads from a previous run are no longer on the clipboard.
    this.cleanup()
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.poll(), POLL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** A password is about to be copied: offer it only to this session (null = to none). */
  restrictSecret(text: string, session: string | null): void {
    this.secret = { sig: 't:' + text, session }
  }

  /** The password was cleared from the Mac clipboard: take it back from the session too. */
  secretCleared(text: string): void {
    if (this.secret?.sig !== 't:' + text) return
    const s = this.secret.session
    this.secret = null
    if (s && this.rdp.isReady(s)) this.rdp.clipboard(s, '')
    this.lastSeen = signature(readMac())
  }

  /** A session finished connecting: give it the current Mac clipboard. */
  sessionReady(sessionId: string): void {
    const c = readMac()
    if (this.secret && signature(c) === this.secret.sig) return // a password: not for new sessions
    if (c.kind === 'files') this.sendFiles([sessionId], c.paths)
    else if (c.kind === 'text') this.rdp.clipboard(sessionId, c.text)
  }

  /** Ready sessions other than the one the content came from. */
  private others(origin: string): string[] {
    return this.rdp.sessionIds.filter((id) => id !== origin && this.rdp.isReady(id))
  }

  sessionClosed(sessionId: string): void {
    if (this.offers.delete(sessionId)) this.emit({ sessionId, kind: 'clear' })
    this.lastProgress.delete(sessionId)
  }

  /** Text copied on a server: to the Mac clipboard and to the other sessions. */
  fromRemote(sessionId: string, text: string): void {
    // The server clipboard now holds text: an earlier file offer is gone.
    if (this.offers.has(sessionId) && !this.offers.get(sessionId)!.dir) this.sessionClosed(sessionId)
    this.lastRemote = 't:' + text
    this.lastSeen = this.lastRemote
    clipboard.writeText(text)
    for (const id of this.others(sessionId)) this.rdp.clipboard(id, text)
  }

  // ---- server → Mac ----

  remoteFiles(sessionId: string, listText: string): void {
    const list = parseFileList(listText)
    if (!list.length) return
    const summary = summarize(list)
    const offer: Offer = { summary, label: describeSet(summary, T()) }
    this.offers.set(sessionId, offer)
    if (summary.bytes <= AUTO_DOWNLOAD_LIMIT) this.download(sessionId)
    else this.emit({ sessionId, kind: 'offer', label: offer.label, files: summary.files, bytes: summary.bytes })
  }

  /** Download in the UI (or automatic for small sets). */
  download(sessionId: string): void {
    const offer = this.offers.get(sessionId)
    if (!offer || offer.dir) return
    this.cleanup()
    const dir = join(this.tempRoot, `${Date.now()}-${++this.seq}`)
    try {
      mkdirSync(dir, { recursive: true })
    } catch {
      this.emit({ sessionId, kind: 'error', message: 'temp-folder' })
      return
    }
    offer.dir = dir
    this.emit({ sessionId, kind: 'progress', direction: 'download', label: offer.label, done: 0, total: offer.summary.bytes })
    this.rdp.filesDownload(sessionId, dir)
  }

  dismiss(sessionId: string): void {
    this.offers.delete(sessionId)
    this.rdp.filesDismiss(sessionId)
    this.emit({ sessionId, kind: 'clear' })
  }

  progress(sessionId: string, p: RdpFileProgress): void {
    const now = Date.now()
    const finished = p.total > 0 && p.done >= p.total
    if (!finished && now - (this.lastProgress.get(sessionId) ?? 0) < PROGRESS_MS) return
    this.lastProgress.set(sessionId, now)
    if (p.direction === 'download') {
      const offer = this.offers.get(sessionId)
      if (!offer?.dir) return
      this.emit({ sessionId, kind: 'progress', direction: 'download', label: offer.label, done: p.done, total: p.total })
    } else {
      const counts = { sessionId, direction: 'upload' as const, label: this.localLabel, done: p.done, total: p.total }
      this.emit(finished ? { ...counts, kind: 'done' } : { ...counts, kind: 'progress' })
    }
  }

  downloaded(sessionId: string, dir: string): void {
    const offer = this.offers.get(sessionId)
    this.offers.delete(sessionId)
    let names: string[]
    try {
      const present = new Set(readdirSync(dir))
      names = (offer?.summary.roots ?? [...present]).filter((n) => present.has(n))
    } catch {
      names = []
    }
    if (!names.length) {
      this.emit({ sessionId, kind: 'error', message: 'not-downloaded' })
      return
    }
    const paths = names.map((n) => join(dir, n))
    try {
      clipboard.writeBuffer(FILENAMES, Buffer.from(buildFilenamesPlist(paths), 'utf8'))
    } catch {
      this.emit({ sessionId, kind: 'error', message: 'clipboard-failed' })
      return
    }
    this.lastRemote = 'f:' + paths.join('\n')
    this.lastSeen = signature(readMac())
    // On to the other servers (they pull the files from the Mac when pasting).
    const others = this.others(sessionId)
    if (others.length) this.sendFiles(others, paths)
    const total = offer?.summary.bytes ?? 0
    this.emit({ sessionId, kind: 'done', direction: 'download', label: offer?.label ?? names[0]!, done: total, total })
  }

  failed(sessionId: string, message: string): void {
    this.offers.delete(sessionId)
    this.emit({ sessionId, kind: 'error', message })
  }

  // ---- Mac → server ----

  private sendFiles(ids: string[], paths: string[]): void {
    const n = paths.length
    this.localLabel = n === 1 ? basename(paths[0]!) : T().files.items(n)
    for (const id of ids) if (this.rdp.isReady(id)) this.rdp.filesLocal(id, paths)
  }

  private poll(): void {
    const ids = this.rdp.sessionIds
    if (ids.length === 0) return this.stop()
    const c = readMac()
    const sig = signature(c)
    if (sig === this.lastSeen) return
    this.lastSeen = sig
    if (sig === this.lastRemote || c.kind === 'empty') return
    if (this.secret) {
      if (sig === this.secret.sig) {
        const s = this.secret.session
        if (c.kind === 'text' && s && this.rdp.isReady(s)) this.rdp.clipboard(s, c.text)
        return
      }
      this.secret = null // something else was copied since
    }
    if (c.kind === 'files') this.sendFiles(ids, c.paths)
    else for (const id of ids) if (this.rdp.isReady(id)) this.rdp.clipboard(id, c.text)
  }

  /** Remove earlier downloads (a new one replaces them on the clipboard); keep ones in progress. */
  private cleanup(): void {
    const active = new Set([...this.offers.values()].map((o) => o.dir).filter(Boolean))
    try {
      for (const name of readdirSync(this.tempRoot)) {
        const dir = join(this.tempRoot, name)
        if (!active.has(dir)) rmSync(dir, { recursive: true, force: true })
      }
    } catch {
      /* nothing there yet */
    }
  }
}
