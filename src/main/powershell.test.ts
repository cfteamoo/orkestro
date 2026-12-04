import { afterAll, describe, expect, it } from 'vitest'
import { powershell, psString } from './powershell'

// The one PowerShell of Orkestro for Windows answers line by line, Cyrillic intact. Runs on the
// Windows test machine only.
describe.runIf(process.platform === 'win32')('PowerShell kept open (Windows)', () => {
  afterAll(() => powershell.close())
  it('answers each line, in order, with any letters', async () => {
    expect((await powershell.run("Write-Output 'one'"))?.trim()).toBe('one')
    expect((await powershell.run(`Write-Output ${psString("Кенгуру 'CF-04'")}`))?.trim()).toBe("Кенгуру 'CF-04'")
    expect((await powershell.run('[System.Windows.Forms.Clipboard] -ne $null'))?.trim()).toBe('True')
  }, 30_000)
})
