// Clipboard sync between the Mac and RDP sessions (plain text).
//
// macOS has no clipboard change notification for apps, so while RDP sessions exist the
// clipboard is polled once a second. Text copied on the server is written to the Mac
// clipboard and remembered, so the poll does not send it straight back (no ping-pong).

import { clipboard } from 'electron'
import type { RdpManager } from './manager'

const POLL_MS = 1000

export class ClipboardSync {
  private timer: NodeJS.Timeout | null = null
  private lastSeen: string
  private lastRemote: string | null = null

  constructor(private rdp: RdpManager) {
    this.lastSeen = clipboard.readText()
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.poll(), POLL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** A session finished connecting: give it the current Mac clipboard. */
  sessionReady(sessionId: string): void {
    const text = clipboard.readText()
    if (text) this.rdp.clipboard(sessionId, text)
  }

  /** Text copied on the server. */
  fromRemote(text: string): void {
    this.lastRemote = text
    this.lastSeen = text
    clipboard.writeText(text)
  }

  private poll(): void {
    const ids = this.rdp.sessionIds
    if (ids.length === 0) return this.stop()
    const text = clipboard.readText()
    if (text === this.lastSeen) return
    this.lastSeen = text
    if (text === this.lastRemote || !text) return
    for (const id of ids) if (this.rdp.isReady(id)) this.rdp.clipboard(id, text)
  }
}
