import { describe, it, expect } from 'vitest'
import { migrate, parseVaultFile, VaultFormatError } from './format'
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
    expect(file.settings.toolbar).toEqual(['new-rdp', 'settings', 'properties', 'copy-user', 'copy-pass', 'collapse'])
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
    // Only buttons added after v2 come in (Collapse All); removed ones stay removed.
    expect(file.settings.toolbar).toEqual(['new-rdp', 'collapse'])
    const v3 = migrate({ app: 'orkestro', schema: 1, kdf: null, sentinel, nodes: [], settings: { toolbar: ['new-rdp'], toolbarVersion: 3 } })
    expect(v3.settings.toolbar).toEqual(['new-rdp'])
  })

  it('fills new settings with defaults', () => {
    const file = migrate({ app: 'orkestro', schema: 1, kdf: null, sentinel, nodes: [], settings: {} })
    expect(file.settings.sidebarWidth).toBeGreaterThan(0)
    expect(file.settings.toolbar).toContain('copy-pass')
  })

  it('moves the removed small toolbar to medium', () => {
    const file = migrate({ app: 'orkestro', schema: 1, kdf: null, sentinel, nodes: [], settings: { toolbarSize: 'small' } })
    expect(file.settings.toolbarSize).toBe('medium')
  })

  it('turns the old Windows scale into the picture scale without changing the look', () => {
    const file = migrate({
      app: 'orkestro',
      schema: 1,
      kdf: null,
      sentinel,
      nodes: [
        { id: 'a', kind: 'rdp', name: 'a', parentId: null, order: 0, host: 'h', port: 3389, username: '', domain: '', password: null, scale: 150 },
        { id: 'b', kind: 'rdp', name: 'b', parentId: null, order: 1, host: 'h', port: 3389, username: '', domain: '', password: null, scale: 150, highDpi: 'off' }
      ],
      settings: { rdpHighDpi: true, rdpScale: 200 }
    })
    expect(file.settings.rdpZoom).toBe(100)
    expect('rdpScale' in file.settings).toBe(false)
    expect(file.nodes[0]).toMatchObject({ zoom: 75 })
    expect('scale' in file.nodes[1]!).toBe(false)
    expect((file.nodes[1] as { zoom?: number }).zoom).toBeUndefined() // High DPI was off: no effect then
  })

  it('drops the removed SSH "⌘ → Control" choice from settings and connections', () => {
    const file = migrate({
      app: 'orkestro',
      schema: 2,
      kdf: null,
      sentinel,
      nodes: [{ id: 's', kind: 'ssh', name: 's', parentId: null, order: 0, host: 'h', port: 22, username: '', password: null, cmdKey: 'ctrl' }],
      settings: { sshCmdKey: 'ctrl' }
    })
    expect('sshCmdKey' in file.settings).toBe(false)
    expect('cmdKey' in file.nodes[0]!).toBe(false)
    expect(file.nodes[0]).toMatchObject({ id: 's', host: 'h' })
  })
})


describe('schema 2 (remembered certificates and keys)', () => {
  it('a 1.18 file opens with none; a 1.19 file keeps them; a newer file is refused', () => {
    const v1 = migrate({ app: 'orkestro', schema: 1, kdf: null, sentinel, nodes: [], settings: {} })
    expect(v1.schema).toBe(2)
    expect(v1.trust).toBeNull()
    const trust = { ct: 'x', iv: 'y', tag: 'z' }
    expect(migrate({ app: 'orkestro', schema: 2, kdf: null, sentinel, nodes: [], settings: {}, trust }).trust).toEqual(trust)
    const newer = JSON.stringify({ app: 'orkestro', schema: 3, kdf: null, sentinel, nodes: [], settings: {} })
    expect(() => parseVaultFile(newer)).toThrow(VaultFormatError)
  })
})
