// Clipboard sync between the Mac and RDP sessions: text, files and images.
//
// While RDP sessions exist, PasteboardWatch reports each copy on the Mac and only then is the
// clipboard read; if the watcher can't run, the clipboard is polled once a second instead. What
// one server copies goes to the Mac and on to every other open session (server A → server B),
// but never back to the server it came from (no ping-pong).
//
// One kind goes to the servers, chosen in this order: files copied in Finder, text, an image. A
// table copied as text and as a picture goes as text — the same rule as for server copies.
//
// Files, server → Mac: the helper announces the files copied on the server. Sets up to
// Settings → Notifications' limit (10 MB out of the box) are downloaded right away into a
// temporary folder; larger ones wait for Download in the UI. When the download finishes, the files are put on the Mac
// clipboard, ready to paste in Finder.
// Files, Mac → server: paths copied in Finder are sent to the helper, which offers them to
// the server; the server pulls the contents while pasting.
// Whether a card shows in the tab follows Settings → Notifications (always, over 1 MB, never);
// errors and sets waiting for Download always show.
//
// Images, server → Mac: the helper sends the server's PNG or DIB (turned into PNG here).
// Images, Mac → server: the helper offers PNG and DIB; when the server pastes, it asks for the
// data and gets the Mac image converted to the requested form. Up to MAX_IMAGE_BYTES.
//
// Passwords copied in Orkestro go only to the RDP session of the tab that was active (never to
// every open server, nor to servers that connect later), and are taken back when the password
// is cleared from the Mac clipboard.

import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { showTransfer, type TransferNotice } from '@shared/model'
import {
  describeSet,
  parseFileList,
  summarize,
  type FileSetSummary
} from '@shared/clipfiles'
import type { RdpFileEvent } from '@shared/ipc'
import type { RdpFileProgress, RdpManager } from './manager'
import type { MacClip, MacClipboard } from './macclip'
import { bitmapToDib, dibSize, dibToPixels, encodePng, isPng, MAX_IMAGE_BYTES } from './image'
import { log } from '../log'
import { T } from '../i18n'

const POLL_MS = 1000
const PROGRESS_MS = 150
/** A change seen this soon after Orkestro wrote files or an image is that write (no ping-pong). */
const OWN_WRITE_MS = 3000
/** The watcher reports text written by Orkestro within this time, or polling takes over. */
const WATCH_CHECK_MS = 2500
/** An app may clear the clipboard a moment before it writes: an empty clipboard is read again. */
const EMPTY_RECHECK_MS = 300

export type ImageFormat = 'png' | 'dib'

/** Settings → Notifications for RDP file copies. */
export interface TransferPrefs {
  card: TransferNotice
  /** Download right away up to this many MB; 0 = always ask. */
  autoDownloadMb: number
}
const DEFAULT_PREFS: TransferPrefs = { card: 'all', autoDownloadMb: 10 }

/** Reports Mac clipboard changes; see pbwatch.ts. */
export interface ChangeWatch {
  start(): void
  stop(): void
}

export type WatchFactory = (onChange: () => void, onFail: (reason: string) => void) => ChangeWatch

interface Offer {
  summary: FileSetSummary
  label: string
  dir?: string
  /** Small: downloaded without a card (only an error shows). */
  quiet: boolean
}

export class ClipboardSync {
  private running = false
  private watch: ChangeWatch | null = null
  private timer: NodeJS.Timeout | null = null
  /** Changes reported by the watcher: an image's identity (its pixels are not read to compare). */
  private changes = 0
  private checking: Promise<void> | null = null
  private again = false
  private lastSeen: string | null = null
  /** The last thing Orkestro put on the Mac clipboard (from a server). */
  private own: { kind: MacClip['kind']; sig: string; at: number } | null = null
  /** Newest server copy: a slower earlier one (an image being converted) must not overwrite it. */
  private remoteSeq = 0
  /** Changes of the Mac clipboard not made by Orkestro (with remoteSeq: has it changed since?). */
  private macChanges = 0
  /** The file list each server announced, while it is being downloaded. */
  private pendingList = new Map<string, string>()
  /**
   * Per server: the set last downloaded, and the clipboard state it was written in. Windows
   * announces its clipboard again (e.g. when its tab is shown again): the same set, still on the
   * Mac clipboard, is not downloaded a second time.
   */
  private fetched = new Map<string, { list: string; clip: string }>()
  /** Set when Orkestro wrote text to the clipboard: the watcher must report it. */
  private expect: NodeJS.Timeout | null = null
  private localLabel = ''
  private offers = new Map<string, Offer>()
  /** Image requests from each session, answered in order. */
  private imageQueue = new Map<string, Promise<void>>()
  /** A password copied in Orkestro and the only session that may get it. */
  private secret: { sig: string; session: string | null } | null = null
  private lastProgress = new Map<string, number>()
  private seq = 0

  constructor(
    private rdp: RdpManager,
    private mac: MacClipboard,
    private emit: (e: RdpFileEvent) => void,
    private tempRoot: string,
    private newWatch: WatchFactory | null,
    private prefs: () => TransferPrefs = () => DEFAULT_PREFS,
    /** Every transfer step, shown in the tab or not (Dock progress, notifications). */
    private onTransfer: (e: RdpFileEvent) => void = () => {}
  ) {
    // Downloads from a previous run are no longer on the clipboard.
    this.cleanup()
  }

  start(): void {
    if (this.running) return
    this.running = true
    if (!this.newWatch) return this.startPolling()
    this.watch = this.newWatch(
      () => {
        this.changes++
        if (this.expect) clearTimeout(this.expect)
        this.expect = null
        void this.check()
      },
      (reason) => this.watchFailed(reason)
    )
    this.watch.start()
  }

  stop(): void {
    this.running = false
    this.watch?.stop()
    this.watch = null
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (this.expect) clearTimeout(this.expect)
    this.expect = null
  }

  /** Orkestro came to the front, maybe after a copy in another app: look again (a safety net). */
  windowFocused(): void {
    if (this.running) void this.check()
  }

  private startPolling(): void {
    if (!this.timer) this.timer = setInterval(() => void this.check(), POLL_MS)
    void this.check()
  }

  private watchFailed(reason: string): void {
    log.warn('clipboard watcher stopped, polling instead:', reason)
    this.watch?.stop()
    this.watch = null
    if (this.running) this.startPolling()
  }

  /**
   * Orkestro wrote text to the clipboard: if the watcher does not notice, it is not working.
   * (Text always changes the pasteboard; a picture Electron can't decode is silently not written.)
   */
  private wrote(): void {
    if (!this.watch || this.expect) return
    this.expect = setTimeout(() => {
      this.expect = null
      if (this.watch) this.watchFailed('a clipboard change was not reported')
    }, WATCH_CHECK_MS)
  }

  private signature(c: MacClip): string {
    if (c.kind === 'files') return 'f:' + c.paths.join('\n')
    if (c.kind === 'text') return 't:' + c.text
    // With the watcher every copy is new; polling can only tell images apart by their types.
    if (c.kind === 'image') return 'i:' + (this.watch ? this.changes : c.types)
    return ''
  }

  private async read(): Promise<MacClip> {
    try {
      return await this.mac.read()
    } catch (e) {
      log.warn('clipboard read failed:', (e as Error).message)
      return { kind: 'empty' }
    }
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
  }

  /** A session finished connecting: give it the current Mac clipboard. */
  async sessionReady(sessionId: string): Promise<void> {
    const c = await this.read()
    if (this.secret && this.signature(c) === this.secret.sig) return // a password: not for new sessions
    if (this.rdp.isReady(sessionId)) this.offer([sessionId], c)
  }

  sessionClosed(sessionId: string): void {
    this.clearOffer(sessionId)
    this.pendingList.delete(sessionId)
    this.fetched.delete(sessionId)
    this.lastProgress.delete(sessionId)
    this.imageQueue.delete(sessionId)
    if (this.rdp.count === 0) this.stop()
  }

  private clearOffer(sessionId: string): void {
    if (this.offers.delete(sessionId)) this.emit({ sessionId, kind: 'clear' })
  }

  /** Ready sessions other than the one the content came from. */
  private others(origin: string): string[] {
    return this.rdp.sessionIds.filter((id) => id !== origin && this.rdp.isReady(id))
  }

  private offer(ids: string[], c: MacClip): void {
    if (c.kind === 'files') this.sendFiles(ids, c.paths)
    else if (c.kind === 'text') for (const id of ids) this.rdp.clipboard(id, c.text)
    else if (c.kind === 'image') for (const id of ids) this.rdp.imageOffer(id)
  }

  /** Text copied on a server: to the Mac clipboard and to the other sessions. */
  fromRemote(sessionId: string, text: string): void {
    // The server clipboard now holds text: an earlier file offer is gone.
    if (this.offers.has(sessionId) && !this.offers.get(sessionId)!.dir) this.clearOffer(sessionId)
    this.remoteSeq++
    this.own = { kind: 'text', sig: 't:' + text, at: Date.now() }
    this.lastSeen = this.own.sig
    this.mac.writeText(text).then(
      () => this.wrote(),
      (e: Error) => log.warn('clipboard write failed:', e.message)
    )
    for (const id of this.others(sessionId)) this.rdp.clipboard(id, text)
  }

  /** An image copied on a server: to the Mac clipboard (as PNG) and offered to the other sessions. */
  async remoteImage(sessionId: string, format: ImageFormat, data: Buffer): Promise<void> {
    if (this.offers.has(sessionId) && !this.offers.get(sessionId)!.dir) this.clearOffer(sessionId)
    const seq = ++this.remoteSeq
    if (data.length > MAX_IMAGE_BYTES) {
      this.emit({ sessionId, kind: 'error', message: 'image-too-large' })
      return
    }
    let png: Buffer | null = null
    if (format === 'png') png = isPng(data) ? data : null
    else {
      const pixels = dibToPixels(data)
      png = pixels ? await encodePng(pixels) : null
    }
    if (!png) {
      log.warn(`clipboard image from the server unreadable (${format}, ${data.length} bytes)`)
      this.emit({ sessionId, kind: 'error', message: 'image-unreadable' })
      return
    }
    if (seq !== this.remoteSeq) return // the server copied something else meanwhile
    this.own = { kind: 'image', sig: '', at: Date.now() }
    try {
      await this.mac.writePng(png)
    } catch (e) {
      log.warn('clipboard image write failed:', (e as Error).message)
      this.emit({ sessionId, kind: 'error', message: 'image-unreadable' })
      return
    }
    for (const id of this.others(sessionId)) this.rdp.imageOffer(id)
  }

  /** The server pastes the Mac image: send it in the form it asked for (requests answered in order). */
  imageRequest(sessionId: string, format: ImageFormat): void {
    const prev = this.imageQueue.get(sessionId) ?? Promise.resolve()
    const next = prev
      .then(() => this.serveImage(sessionId, format))
      .catch((e: Error) => log.warn('clipboard image request failed:', e.message))
    this.imageQueue.set(sessionId, next)
  }

  private async serveImage(sessionId: string, format: ImageFormat): Promise<void> {
    let data: Buffer | null = null
    let error: string | null = null
    try {
      const png = await this.mac.readPng()
      if (png && format === 'png') {
        if (png.length <= MAX_IMAGE_BYTES) data = png
        else error = 'image-too-large'
      } else if (png) {
        const bm = this.mac.decodePng(png)
        if (!bm) error = 'image-unreadable'
        else if (dibSize(bm.width, bm.height) > MAX_IMAGE_BYTES) error = 'image-too-large'
        else data = bitmapToDib(bm.width, bm.height, bm.bgra)
      }
      // No image any more: the clipboard changed after it was offered (the new content follows).
    } catch (e) {
      log.warn('clipboard image read failed:', (e as Error).message)
      error = 'image-unreadable'
    }
    if (!this.rdp.isReady(sessionId)) return
    this.rdp.imageData(sessionId, data)
    if (error) this.emit({ sessionId, kind: 'error', message: error })
  }

  // ---- files, server → Mac ----

  /** Where the Mac clipboard is now: changes with every write by a server and every copy on the Mac. */
  private get clipState(): string {
    return `${this.remoteSeq}:${this.macChanges}`
  }

  remoteFiles(sessionId: string, listText: string): void {
    const list = parseFileList(listText)
    if (!list.length) return
    const done = this.fetched.get(sessionId)
    if (done && done.list === listText && done.clip === this.clipState) {
      this.rdp.filesDismiss(sessionId)
      return
    }
    this.pendingList.set(sessionId, listText)
    const summary = summarize(list)
    const { card, autoDownloadMb } = this.prefs()
    const offer: Offer = { summary, label: describeSet(summary, T()), quiet: !showTransfer(card, summary.bytes) }
    this.offers.set(sessionId, offer)
    if (autoDownloadMb > 0 && summary.bytes <= autoDownloadMb * 1024 * 1024) this.download(sessionId)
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
    // A small set comes without a card; an older card (another copy) would no longer be true.
    if (offer.quiet) this.emit({ sessionId, kind: 'clear' })
    this.show({ sessionId, kind: 'progress', direction: 'download', label: offer.label, done: 0, total: offer.summary.bytes }, offer.quiet)
    this.rdp.filesDownload(sessionId, dir)
  }

  dismiss(sessionId: string): void {
    this.offers.delete(sessionId)
    this.rdp.filesDismiss(sessionId)
    this.show({ sessionId, kind: 'clear' }, false)
  }

  progress(sessionId: string, p: RdpFileProgress): void {
    const now = Date.now()
    const finished = p.total > 0 && p.done >= p.total
    if (!finished && now - (this.lastProgress.get(sessionId) ?? 0) < PROGRESS_MS) return
    this.lastProgress.set(sessionId, now)
    if (p.direction === 'download') {
      const offer = this.offers.get(sessionId)
      if (!offer?.dir) return
      this.show({ sessionId, kind: 'progress', direction: 'download', label: offer.label, done: p.done, total: p.total }, offer.quiet)
    } else {
      const quiet = !showTransfer(this.prefs().card, p.total) // files pasted on the server
      const counts = { sessionId, direction: 'upload' as const, label: this.localLabel, done: p.done, total: p.total }
      this.show(finished ? { ...counts, kind: 'done' } : { ...counts, kind: 'progress' }, quiet)
    }
  }

  async downloaded(sessionId: string, dir: string): Promise<void> {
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
      this.fail(sessionId, 'not-downloaded')
      return
    }
    const paths = names.map((n) => join(dir, n))
    this.remoteSeq++
    this.own = { kind: 'files', sig: 'f:' + paths.join('\n'), at: Date.now() }
    try {
      await this.mac.writeFiles(paths)
    } catch {
      this.fail(sessionId, 'clipboard-failed')
      return
    }
    const listText = this.pendingList.get(sessionId)
    this.pendingList.delete(sessionId)
    if (listText !== undefined) this.fetched.set(sessionId, { list: listText, clip: this.clipState })
    // On to the other servers (they pull the files from the Mac when pasting).
    const others = this.others(sessionId)
    if (others.length) this.sendFiles(others, paths)
    const total = offer?.summary.bytes ?? 0
    const done: RdpFileEvent = { sessionId, kind: 'done', direction: 'download', label: offer?.label ?? names[0]!, done: total, total }
    this.show(done, !!offer?.quiet)
  }

  failed(sessionId: string, message: string): void {
    if (!message.startsWith('image-')) this.offers.delete(sessionId)
    this.fail(sessionId, message)
  }

  /** A transfer step: always reported, shown in the tab unless quiet. */
  private show(e: RdpFileEvent, quiet: boolean): void {
    this.onTransfer(e)
    if (!quiet) this.emit(e)
  }

  private fail(sessionId: string, message: string): void {
    this.show({ sessionId, kind: 'error', message }, false)
  }

  // ---- Mac → server ----

  private sendFiles(ids: string[], paths: string[]): void {
    const n = paths.length
    this.localLabel = n === 1 ? basename(paths[0]!) : T().files.items(n)
    for (const id of ids) if (this.rdp.isReady(id)) this.rdp.filesLocal(id, paths)
  }

  /** Read the Mac clipboard and offer what changed to the servers (one check at a time). */
  check(): Promise<void> {
    if (this.checking) {
      this.again = true
      return this.checking
    }
    this.checking = (async () => {
      do {
        this.again = false
        await this.checkOnce()
      } while (this.again && this.running)
    })().finally(() => (this.checking = null))
    return this.checking
  }

  private async checkOnce(): Promise<void> {
    const ids = this.rdp.sessionIds
    if (ids.length === 0) return this.stop()
    const c = await this.read()
    const sig = this.signature(c)
    if (sig === this.lastSeen) return
    this.lastSeen = sig
    const own = this.own
    this.own = null
    // Orkestro's own write (from a server): already sent to the other sessions.
    if (own && own.kind === c.kind && (own.sig === sig || (c.kind !== 'text' && Date.now() - own.at < OWN_WRITE_MS))) return
    this.macChanges++
    if (c.kind === 'empty') {
      if (this.watch) setTimeout(() => void this.check(), EMPTY_RECHECK_MS)
      return
    }
    if (this.secret) {
      if (sig === this.secret.sig) {
        const s = this.secret.session
        if (c.kind === 'text' && s && this.rdp.isReady(s)) this.rdp.clipboard(s, c.text)
        return
      }
      this.secret = null // something else was copied since
    }
    this.offer(
      ids.filter((id) => this.rdp.isReady(id)),
      c
    )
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
