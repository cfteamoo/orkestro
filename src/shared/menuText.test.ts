import { describe, expect, it } from 'vitest'
import { formatAccelerator } from './menuText'

describe('☰ menu shortcuts as Windows shows them', () => {
  it('writes Ctrl for CmdOrCtrl and keeps the rest', () => {
    expect(formatAccelerator('CmdOrCtrl+=')).toBe('Ctrl+=')
    expect(formatAccelerator('Ctrl+Shift+N')).toBe('Ctrl+Shift+N')
    expect(formatAccelerator('Alt+F4')).toBe('Alt+F4')
    expect(formatAccelerator('F11')).toBe('F11')
    expect(formatAccelerator(undefined)).toBeUndefined()
  })
})
