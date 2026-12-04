// The Windows clipboard for RDP (Orkestro for Windows). Text and images go through Electron as on
// the Mac (macclip.ts); files copied in Explorer don't, so:
// - files are asked of the open PowerShell (System.Windows.Forms.Clipboard: a file drop list or
//   nothing) — a few milliseconds a second while an RDP session runs;
// - files downloaded from a server are put on the clipboard with Set-Clipboard -LiteralPath, so
//   Ctrl+V in Explorer pastes them.

import { macClipboard, type MacClipboard } from './macclip'
import { powershell, psString } from '../powershell'

export const winClipboard: MacClipboard = {
  ...macClipboard,

  async read() {
    const out = await powershell.run(
      'if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { [System.Windows.Forms.Clipboard]::GetFileDropList() }'
    )
    const paths = (out ?? '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (paths.length) return { kind: 'files', paths }
    return macClipboard.read()
  },

  async writeFiles(paths) {
    if (!paths.length) return
    await powershell.run(`Set-Clipboard -LiteralPath @(${paths.map(psString).join(', ')})`)
  }
}
