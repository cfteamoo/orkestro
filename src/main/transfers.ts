// Transfers seen from outside the tabs: progress on the Dock icon and a macOS notification
// when downloads finish while Orkestro is in the background (Settings → Notifications).
//
// Both RDP clipboard copies and file-tab transfers report here. A file tab sends one event per
// file, so its notification waits until that tab has no downloads left queued or running, and
// then names the file or counts them.

import type { FilesTransferEvent, RdpFileEvent } from '@shared/ipc'

export interface TransferHooks {
  /** Dock progress, 0…1, or -1 to hide it. */
  progress(fraction: number): void
  /** A macOS notification. */
  notify(body: string): void
  /** The window is in front (no notification then). */
  focused(): boolean
  prefs(): { notifyDownloads: boolean; dockProgress: boolean }
  /** "N files" for the notification of several downloads. */
  files(n: number): string
}

interface Active {
  done: number
  total: number
  down: boolean
}

export class TransferWatch {
  private active = new Map<string, Active>()
  /** Names of downloads finished per session, waiting for its other downloads. */
  private finished = new Map<string, string[]>()
  private shown = -1

  constructor(private hooks: TransferHooks) {}

  rdp(e: RdpFileEvent): void {
    const key = `rdp:${e.sessionId}`
    if (e.kind === 'progress') this.active.set(key, { done: e.done, total: e.total, down: e.direction === 'download' })
    else this.active.delete(key)
    if (e.kind === 'done' && e.direction === 'download') this.downloaded(e.label)
    this.update()
  }

  files(e: FilesTransferEvent): void {
    const key = `files:${e.sessionId}:${e.id}`
    if (e.state === 'queued' || e.state === 'running') {
      this.active.set(key, { done: e.done, total: e.total, down: e.dir === 'down' })
    } else {
      this.active.delete(key)
      // Files opened in an app are not downloads the user waits for.
      if (e.state === 'done' && e.dir === 'down' && !e.purpose) {
        const list = this.finished.get(e.sessionId) ?? []
        list.push(e.name)
        this.finished.set(e.sessionId, list)
      }
      const prefix = `files:${e.sessionId}:`
      const busy = [...this.active].some(([k, a]) => k.startsWith(prefix) && a.down)
      const names = this.finished.get(e.sessionId)
      if (!busy && names?.length) {
        this.finished.delete(e.sessionId)
        this.downloaded(names.length === 1 ? names[0]! : this.hooks.files(names.length))
      }
    }
    this.update()
  }

  /** A session closed: its transfers are gone. */
  end(sessionId: string): void {
    for (const k of [...this.active.keys()]) {
      if (k === `rdp:${sessionId}` || k.startsWith(`files:${sessionId}:`)) this.active.delete(k)
    }
    this.finished.delete(sessionId)
    this.update()
  }

  /** Settings changed: the Dock follows at once. */
  refresh(): void {
    this.shown = NaN
    this.update()
  }

  private downloaded(what: string): void {
    if (this.hooks.prefs().notifyDownloads && !this.hooks.focused()) this.hooks.notify(what)
  }

  private update(): void {
    let done = 0
    let total = 0
    for (const a of this.active.values()) {
      done += Math.min(a.done, a.total)
      total += a.total
    }
    // Hidden when off or idle; a bar that has started but knows no sizes yet shows empty.
    const value = !this.hooks.prefs().dockProgress || this.active.size === 0 ? -1 : total > 0 ? done / total : 0
    // Steps under a percent are not worth redrawing the Dock.
    const rounded = value < 0 ? -1 : Math.floor(value * 100) / 100
    if (rounded === this.shown) return
    this.shown = rounded
    this.hooks.progress(rounded)
  }
}
