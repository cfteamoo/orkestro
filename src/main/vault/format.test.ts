import { describe, it, expect } from 'vitest'
import { migrate } from './format'
import { TOOLBAR_VERSION } from '@shared/model'

const sentinel = { ct: '', iv: '', tag: '' }

describe('settings migration', () => {
  it('appends new toolbar buttons once for toolbars saved by v1', () => {
    const file = migrate({
      app: 'orkestro',
      schema: 1,
      kdf: null,
      sentinel,
      nodes: [],
      settings: { toolbar: ['new-rdp', 'settings'] }
    })
    expect(file.settings.toolbar).toEqual(['new-rdp', 'settings', 'properties', 'copy-user', 'copy-pass'])
    expect(file.settings.toolbarVersion).toBe(TOOLBAR_VERSION)
  })

  it('keeps a v2 toolbar as the user arranged it (no re-adding removed buttons)', () => {
    const file = migrate({
      app: 'orkestro',
      schema: 1,
      kdf: null,
      sentinel,
      nodes: [],
      settings: { toolbar: ['new-rdp'], toolbarVersion: 2 }
    })
    expect(file.settings.toolbar).toEqual(['new-rdp'])
  })

  it('fills new settings with defaults', () => {
    const file = migrate({ app: 'orkestro', schema: 1, kdf: null, sentinel, nodes: [], settings: {} })
    expect(file.settings.sidebarWidth).toBeGreaterThan(0)
    expect(file.settings.toolbar).toContain('copy-pass')
  })
})
