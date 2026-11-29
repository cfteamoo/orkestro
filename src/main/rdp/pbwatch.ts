// Notices when something is copied on the Mac.
//
// macOS has no clipboard change notification for apps; the pasteboard only has a change counter.
// A small osascript loop (JavaScript for Automation, AppKit's NSPasteboard) reads the counter four
// times a second and prints it when it changes, so the clipboard itself is read only after a
// copy — reading the counter does not touch the clipboard contents. Every few seconds the counter
// is printed again even if unchanged: once Orkestro is gone that write fails and the loop ends.

import { spawn, type ChildProcess } from 'node:child_process'

const JXA = `
ObjC.import('AppKit');
var pb = $.NSPasteboard.generalPasteboard;
var out = $.NSFileHandle.fileHandleWithStandardOutput;
var last = -1, quiet = 0;
for (;;) {
  var n = pb.changeCount;
  if (n !== last || ++quiet >= 20) {
    last = n;
    quiet = 0;
    out.writeData($(n + '\\n').dataUsingEncoding($.NSUTF8StringEncoding));
  }
  $.NSThread.sleepForTimeInterval(0.25);
}
`

export class PasteboardWatch {
  private proc: ChildProcess | null = null
  private last: string | null = null
  private pending = ''
  private stopped = false

  /**
   * @param onChange the pasteboard changed (also called once at start)
   * @param onFail the watcher could not start or ended by itself
   */
  constructor(
    private onChange: () => void,
    private onFail: (reason: string) => void
  ) {}

  start(): void {
    let p: ChildProcess
    try {
      p = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) {
      this.onFail((e as Error).message)
      return
    }
    this.proc = p
    let err = ''
    p.stdout!.on('data', (d: Buffer) => this.data(d.toString('utf8')))
    p.stderr!.on('data', (d: Buffer) => (err = (err + d.toString('utf8')).slice(-500)))
    p.on('error', (e) => this.ended(e.message))
    p.on('exit', (code, signal) => this.ended(err.trim() || `exit ${code ?? signal}`))
  }

  stop(): void {
    this.stopped = true
    this.proc?.kill()
    this.proc = null
  }

  private data(s: string): void {
    const lines = (this.pending + s).split('\n')
    this.pending = lines.pop() ?? ''
    for (const line of lines) {
      const n = line.trim()
      if (!n || n === this.last) continue
      this.last = n
      this.onChange()
    }
  }

  private ended(reason: string): void {
    if (this.stopped || !this.proc) return
    this.proc = null
    this.onFail(reason)
  }
}
