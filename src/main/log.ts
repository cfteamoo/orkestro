// Program log: ~/Library/Logs/Orkestro Classic/orkestro-classic.log (Help → Show Log).
//
// Sessions, errors and other events, so a problem on the user's Mac can be looked at later.
// Never passwords or clipboard contents. The file rotates at 5 MB; three files are kept
// (orkestro-classic.log, .1.log, .2.log). Writes are queued, one after another.

import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'

const MAX_BYTES = 5 * 1024 * 1024
const FILES = 3

type Level = 'INFO' | 'WARN' | 'ERROR'

function stamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

/** One line per entry: errors keep their message and the first lines of the stack. */
export function formatEntry(level: Level, args: unknown[], now = new Date()): string {
  const text = args
    .map((a) =>
      a instanceof Error ? `${a.message}${a.stack ? '\n    ' + a.stack.split('\n').slice(1, 6).join('\n    ') : ''}` : a
    )
    .map((a) => (typeof a === 'string' ? a : format('%o', a)))
    .join(' ')
  return `${stamp(now)} ${level.padEnd(5)} ${text}\n`
}

export class Log {
  private dir: string | null = null
  private size = 0
  private queue: Promise<void> = Promise.resolve()
  private early: string[] = []

  get path(): string | null {
    return this.dir ? join(this.dir, 'orkestro-classic.log') : null
  }

  /** Start writing into dir (entries made before are written first). */
  async init(dir: string): Promise<void> {
    await fs.mkdir(dir, { recursive: true })
    this.dir = dir
    try {
      this.size = (await fs.stat(this.path!)).size
    } catch {
      this.size = 0
    }
    const pending = this.early
    this.early = []
    for (const line of pending) this.enqueue(line)
    await this.queue
  }

  info(...args: unknown[]): void {
    this.add('INFO', args)
  }

  warn(...args: unknown[]): void {
    this.add('WARN', args)
  }

  error(...args: unknown[]): void {
    this.add('ERROR', args)
  }

  /** Wait until everything is on disk (tests, quit). */
  flush(): Promise<void> {
    return this.queue
  }

  private add(level: Level, args: unknown[]): void {
    const line = formatEntry(level, args)
    if (process.env.ELECTRON_RENDERER_URL) process.stdout.write(line)
    if (!this.dir) {
      if (this.early.length < 500) this.early.push(line)
      return
    }
    this.enqueue(line)
  }

  private enqueue(line: string): void {
    this.queue = this.queue
      .then(async () => {
        if (this.size + line.length > MAX_BYTES) await this.rotate()
        await fs.appendFile(this.path!, line)
        this.size += Buffer.byteLength(line)
      })
      .catch(() => undefined) // the log must never break the app
  }

  private async rotate(): Promise<void> {
    const name = (i: number) => join(this.dir!, i === 0 ? 'orkestro-classic.log' : `orkestro-classic.${i}.log`)
    await fs.rm(name(FILES - 1), { force: true })
    for (let i = FILES - 2; i >= 0; i--) await fs.rename(name(i), name(i + 1)).catch(() => undefined)
    this.size = 0
  }
}

export const log = new Log()
