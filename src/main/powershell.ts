// One PowerShell kept open for Orkestro for Windows, for the files on the clipboard (the VPN uses
// orkestro-classic-vpn.exe since 0.5, so it never waits behind these): starting a new one for every
// question would cost about a second of CPU each time. Questions go
// one at a time; each answer ends with a marker line. It runs single-threaded (STA), as the
// clipboard needs.

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { log } from './log'

const END = '@@ORKESTRO-END@@'
const ANSWER_MS = 15_000

/** One PowerShell for all questions, asked one at a time. */
class PowerShell {
  private proc: ChildProcessWithoutNullStreams | null = null
  private out = ''
  private queue: Promise<unknown> = Promise.resolve()
  private waiting: ((text: string | null) => void) | null = null

  private open(): ChildProcessWithoutNullStreams {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return this.proc
    const p = spawn(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-Command', '-'],
      { windowsHide: true }
    )
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => {
      this.out += d
      const i = this.out.indexOf(END)
      if (i >= 0 && this.waiting) {
        const text = this.out.slice(0, i)
        this.out = this.out.slice(i + END.length).replace(/^\r?\n/, '')
        const w = this.waiting
        this.waiting = null
        w(text)
      }
    })
    p.stderr.on('data', () => undefined)
    p.on('exit', () => {
      if (this.proc === p) this.proc = null
      this.waiting?.(null)
      this.waiting = null
    })
    p.on('error', (e) => log.warn(`powershell: ${e.message}`))
    // Names with letters beyond ASCII (Cyrillic) come back intact.
    p.stdin.write('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n')
    p.stdin.write('Add-Type -AssemblyName System.Windows.Forms\n')
    this.proc = p
    this.out = ''
    return p
  }

  /** Close it (tests; the app leaves it to end with Orkestro). */
  close(): void {
    this.proc?.kill()
    this.proc = null
  }

  /** Run one line; its output, or null when PowerShell failed or took too long. */
  run(line: string): Promise<string | null> {
    const next = this.queue.then(
      () =>
        new Promise<string | null>((resolve) => {
          let p: ChildProcessWithoutNullStreams
          try {
            p = this.open()
          } catch {
            return resolve(null)
          }
          const timer = setTimeout(() => {
            this.waiting = null
            p.kill()
            resolve(null)
          }, ANSWER_MS)
          this.waiting = (text) => {
            clearTimeout(timer)
            resolve(text)
          }
          p.stdin.write(`${line}; Write-Output '${END}'\n`)
        })
    )
    this.queue = next.catch(() => undefined)
    return next
  }
}


export const powershell = new PowerShell()

/** A string for a PowerShell line, passed as base64 so any letters and quotes arrive intact. */
export function psString(s: string): string {
  return `([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${Buffer.from(s, 'utf8').toString('base64')}')))`
}
