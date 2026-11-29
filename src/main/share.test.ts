import { describe, expect, it } from 'vitest'
import type { FolderNode, FtpNode, RdpNode, Secret, SshNode, TreeNode } from '@shared/model'
import { toShareEntries, shareToParsed } from '@shared/share'
import { buildNodes, selectFolders } from '@shared/rdm/build'
import { encodeShare, decodeShare, isShareFile, WrongSharePassword } from './share'

// Fake vault: "ciphertext" = plain text.
const sec = (p: string): Secret => ({ ct: p, iv: '', tag: '' })
const plain = (s: Secret) => s.ct

const tree: TreeNode[] = [
  { id: 'A', kind: 'folder', name: 'Clients', parentId: null, order: 0, vpn: 'Office VPN', gfx: 'noh264' } as FolderNode,
  { id: 'B', kind: 'folder', name: 'Acme', parentId: 'A', order: 0 } as FolderNode,
  {
    id: 'r', kind: 'rdp', name: 'DC', parentId: 'B', order: 0, host: '10.0.0.1', port: 3390, username: 'admin',
    domain: 'ACME', password: sec('rdp-pass'), highDpi: 'on', scale: 150, mods: { cmd: 'win' }
  } as RdpNode,
  { id: 's', kind: 'ssh', name: 'gw', parentId: null, order: 1, host: 'gw.test', port: 22, username: 'root', password: sec('ssh-pass'), termTheme: 'dark' } as SshNode
]

describe('share with another Orkestro', () => {
  it('encrypts with a password; a wrong password is reported', async () => {
    const text = await encodeShare(toShareEntries(tree, null, plain), 'correct horse')
    expect(isShareFile(text)).toBe(true)
    expect(text).not.toContain('rdp-pass')
    expect(text).not.toContain('10.0.0.1') // the structure is encrypted too
    await expect(decodeShare(text, 'wrong')).rejects.toBeInstanceOf(WrongSharePassword)
    const entries = await decodeShare(text, 'correct horse')
    expect(entries.map((e) => e.name).sort()).toEqual(['Acme', 'Clients', 'DC', 'gw'])
  })

  it('brings over passwords and every setting, merged into a target folder', () => {
    const parsed = shareToParsed(toShareEntries(tree, null, plain))
    const target: FolderNode = { id: 'T', kind: 'folder', name: 'From friend', parentId: null, order: 0 }
    const r = buildNodes(parsed, { decodeRdm: () => null, encryptPlain: sec, existing: [target], targetParentId: 'T' })
    const clients = r.nodes.find((n) => n.name === 'Clients') as FolderNode
    expect(clients).toMatchObject({ parentId: 'T', vpn: 'Office VPN', gfx: 'noh264' })
    const dc = r.nodes.find((n) => n.name === 'DC') as RdpNode
    expect(dc).toMatchObject({ host: '10.0.0.1', port: 3390, username: 'admin', domain: 'ACME', highDpi: 'on', scale: 150 })
    expect(dc.mods).toEqual({ cmd: 'win' })
    expect(plain(dc.password!)).toBe('rdp-pass')
    expect((r.nodes.find((n) => n.name === 'gw') as SshNode).termTheme).toBe('dark')
    expect(r.passwordsImported).toBe(2)

    // Sent again with a new password: updated, not duplicated.
    const changed = tree.map((n) => (n.id === 'r' ? { ...n, password: sec('new') } : n)) as TreeNode[]
    const again = buildNodes(shareToParsed(toShareEntries(changed, null, plain)), {
      decodeRdm: () => null,
      encryptPlain: sec,
      existing: r.nodes,
      targetParentId: 'T'
    })
    expect([again.folders, again.rdp, again.ssh, again.updated]).toEqual([0, 0, 0, 2])
    expect(plain((again.nodes.find((n) => n.name === 'DC') as RdpNode).password!)).toBe('new')
  })

  it('brings over FTP connections with their encryption and start folder', () => {
    const ftp: FtpNode = {
      id: 'f', kind: 'ftp', name: 'Hosting', parentId: 'B', order: 1, host: 'ftp.shop.test', port: 990, username: 'shop',
      password: sec('ftp-pass'), encryption: 'implicit', startDir: '/www'
    }
    const r = buildNodes(shareToParsed(toShareEntries([...tree, ftp], null, plain)), { decodeRdm: () => null, encryptPlain: sec })
    const got = r.nodes.find((n) => n.name === 'Hosting') as FtpNode
    expect(got).toMatchObject({ kind: 'ftp', host: 'ftp.shop.test', port: 990, username: 'shop', encryption: 'implicit', startDir: '/www' })
    expect(plain(got.password!)).toBe('ftp-pass')
    expect(r.ftp).toBe(1)
  })

  it('exports chosen folders only, starting at them; import can pick folders too', () => {
    const entries = toShareEntries(tree, ['B'], plain)
    expect(entries.map((e) => [e.name, e.path.join('/')])).toEqual([
      ['Acme', ''],
      ['DC', 'Acme']
    ])
    const parsed = shareToParsed(toShareEntries(tree, null, plain))
    const only = selectFolders(parsed, new Set(['Clients\u0000Acme']))
    const r = buildNodes(only, { decodeRdm: () => null, encryptPlain: sec })
    expect(r.nodes.map((n) => n.name).sort()).toEqual(['Acme', 'DC'])
  })
})
