// Copying a password to the Mac clipboard.
//
// - Marked for clipboard history apps (Raycast, Paste, Alfred…) as concealed and transient, so
//   they don't keep it (nspasteboard.org conventions). Electron's clipboard can't add such marks,
//   so on macOS it's written with osascript (JavaScript for Automation, AppKit's NSPasteboard);
//   the password goes through stdin, never the command line.
// - Cleared after CLEAR_AFTER_MS if it is still on the clipboard.

import { spawn } from 'node:child_process'
import { clipboard } from 'electron'
import { log } from './log'

export const CLEAR_AFTER_MS = 60_000

const JXA = `
ObjC.import('AppKit');
var data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
var text = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding);
var pb = $.NSPasteboard.generalPasteboard;
pb.clearContents;
pb.setStringForType(text, $.NSPasteboardTypeString);
pb.setStringForType($(''), $('org.nspasteboard.ConcealedType'));
pb.setStringForType($(''), $('org.nspasteboard.TransientType'));
'ok';
`

function writeConcealed(text: string): Promise<boolean> {
  if (process.platform !== 'darwin') return Promise.resolve(false)
  return new Promise((resolve) => {
    let out = ''
    const p = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA], { stdio: ['pipe', 'pipe', 'ignore'] })
    p.stdout.on('data', (d: Buffer) => (out += d.toString()))
    p.on('error', () => resolve(false))
    p.on('close', (code) => resolve(code === 0 && out.trim() === 'ok'))
    p.stdin.end(text, 'utf8')
  })
}

let clearTimer: NodeJS.Timeout | null = null

/** Put a password on the clipboard; `onCleared` runs when it is taken off after the minute. */
export async function copySecret(text: string, onCleared?: () => void): Promise<void> {
  if (!(await writeConcealed(text))) {
    log.warn('concealed clipboard write failed, using a plain one')
    await clipboard.writeText(text)
  }
  if (clearTimer) clearTimeout(clearTimer)
  clearTimer = setTimeout(() => {
    clearTimer = null
    void clipboard.readText().then((now) => {
      if (now !== text) return // something else was copied since
      clipboard.clear()
      onCleared?.()
    })
  }, CLEAR_AFTER_MS)
}
