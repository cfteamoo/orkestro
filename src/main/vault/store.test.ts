import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, readdirSync, existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VaultStore, WrongPasswordError, BACKUPS_KEPT, type VaultPaths } from './store'
import type { RdpNode } from '@shared/model'

function makePaths(): VaultPaths {
  const root = mkdtempSync(join(tmpdir(), 'orkestro-'))
  return {
    vault: join(root, 'Documents/Orkestro/Connections.orkestro'),
    keyFile: join(root, 'AppSupport/vault.key'),
    backupDir: join(root, 'Documents/Orkestro/Backups'),
    versionFile: join(root, 'AppSupport/last-version')
  }
}

function rdp(id: string, password: RdpNode['password']): RdpNode {
  return {
    id,
    kind: 'rdp',
    name: id,
    parentId: null,
    order: 0,
    host: '10.0.0.1',
    port: 3389,
    username: 'u',
    domain: '',
    password
  }
}

describe('VaultStore', () => {
  let paths: VaultPaths
  beforeEach(() => {
    paths = makePaths()
  })

  it('creates a new file without a master password, open right away', async () => {
    const s = new VaultStore(paths)
    expect(await s.open()).toBe('unlocked')
    expect(existsSync(paths.vault)).toBe(true)
    expect(existsSync(paths.keyFile)).toBe(true)
  })

  it('passwords are stored encrypted and readable after a restart', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('a', s.encrypt('секрет-42'))])
    expect(readFileSync(paths.vault, 'utf8')).not.toContain('секрет-42')

    const s2 = new VaultStore(paths)
    expect(await s2.open()).toBe('unlocked')
    const n = s2.getNodes()[0] as RdpNode
    expect(s2.decrypt(n.password!)).toBe('секрет-42')
  })

  it('quick saves in a row land in order: the last one wins', async () => {
    const s = new VaultStore(paths)
    await s.open()
    const saves = []
    for (let i = 0; i < 30; i++) saves.push(s.save([rdp(`n${i}`, null)]))
    await Promise.all(saves)
    const s2 = new VaultStore(paths)
    await s2.open()
    expect(s2.getNodes().map((n) => n.id)).toEqual(['n29'])
    // No temp files left next to the vault.
    expect(readdirSync(join(paths.vault, '..')).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('remembered server certificates: encrypted in the file, kept through a master password change', async () => {
    const s = new VaultStore(paths)
    await s.open()
    expect(s.getTrust()).toEqual([])
    const entry = { kind: 'tls' as const, host: 'dc01.secret-host', port: 3389, fingerprint: 'AA:BB', savedAt: '2026-11-30' }
    await s.saveTrust([entry])
    expect(readFileSync(paths.vault, 'utf8')).not.toContain('dc01.secret-host')
    expect(JSON.parse(readFileSync(paths.vault, 'utf8')).schema).toBe(2)
    await s.enableMasterPassword('мастер')
    const s2 = new VaultStore(paths)
    await s2.open()
    await s2.unlock('мастер')
    expect(s2.getTrust()).toEqual([entry])
    await s2.save([]) // saving the tree keeps them
    await s2.saveTrust([])
    expect(JSON.parse(readFileSync(paths.vault, 'utf8')).trust).toBeNull()
  })

  it('master password: the file opens locked, a wrong password does not fit', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('a', s.encrypt('p1'))])
    await s.enableMasterPassword('мастер')
    expect(existsSync(paths.keyFile)).toBe(false)

    const s2 = new VaultStore(paths)
    expect(await s2.open()).toBe('locked')
    await expect(s2.unlock('не тот')).rejects.toBeInstanceOf(WrongPasswordError)
    await s2.unlock('мастер')
    expect(s2.decrypt((s2.getNodes()[0] as RdpNode).password!)).toBe('p1')
  })

  it('turning off the master password brings back the key file and keeps passwords', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('a', s.encrypt('p1'))])
    await s.enableMasterPassword('мастер')
    await s.disableMasterPassword()

    const s2 = new VaultStore(paths)
    expect(await s2.open()).toBe('unlocked')
    expect(s2.decrypt((s2.getNodes()[0] as RdpNode).password!)).toBe('p1')
  })

  it('without the key (file from another Mac) a clear error', async () => {
    const s = new VaultStore(paths)
    await s.open()
    writeFileSync(paths.keyFile, Buffer.alloc(32, 7).toString('base64'))
    await expect(new VaultStore(paths).open()).rejects.toThrow(/key/)
  })

  it('backup before a new version, at most 5 kept', async () => {
    const s = new VaultStore(paths)
    await s.open()
    expect(await s.backupIfNewVersion('1.0.0')).not.toBeNull()
    expect(await s.backupIfNewVersion('1.0.0')).toBeNull()
    for (let i = 1; i <= 7; i++) {
      await s.backupIfNewVersion(`1.${i}.0`)
      await new Promise((r) => setTimeout(r, 5))
    }
    expect(readdirSync(paths.backupDir).length).toBe(BACKUPS_KEPT)
  })

  it('automatic backups: due once a day, kept separately from update copies', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.backupIfNewVersion('1.0.0')
    const now = Date.now()
    expect(await s.autoBackupIfDue('daily', 3, now)).not.toBeNull()
    expect(await s.autoBackupIfDue('daily', 3, now + 60_000)).toBeNull() // same day
    expect(await s.autoBackupIfDue('weekly', 3, now + 2 * 86_400_000)).toBeNull()
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 5))
      await s.backup('manual', 3)
    }
    const list = await s.listBackups()
    expect(list.filter((b) => b.kind === 'auto' || b.kind === 'manual')).toHaveLength(3)
    expect(list.filter((b) => b.kind === 'update').map((b) => b.version)).toEqual(['1.0.0'])
    expect(list[0]!.time).toBeGreaterThanOrEqual(list[list.length - 1]!.time) // newest first
  })

  it('restore brings back the old file and keeps a copy of the current one', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('old', s.encrypt('p1'))])
    await s.backup('manual')
    await s.save([rdp('new', null)])
    const name = (await s.listBackups())[0]!.name
    expect(await s.restoreBackup(name)).toBe('unlocked')
    expect(s.getNodes().map((n) => n.id)).toEqual(['old'])
    expect(s.decrypt((s.getNodes()[0] as RdpNode).password!)).toBe('p1')
    expect((await s.listBackups()).some((b) => b.kind === 'restore')).toBe(true)
    await expect(s.restoreBackup('../Connections.orkestro')).rejects.toThrow()
  })

  it('a backup made on another computer is marked and refused without touching the current file', async () => {
    // Another computer: its own folders and its own key.
    const other = new VaultStore(makePaths())
    await other.open()
    await other.save([rdp('elsewhere', other.encrypt('p1'))])
    const copy = await other.backup('manual')
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('current', null)])
    const name = copy!.replace(/.*[\\/]/, '')
    mkdirSync(paths.backupDir, { recursive: true })
    copyFileSync(copy!, join(paths.backupDir, name))
    const before = readFileSync(paths.vault, 'utf8')
    expect((await s.listBackups()).find((b) => b.name === name)!.access).toBe('otherKey')
    await expect(s.restoreBackup(name)).rejects.toThrow(/another key/)
    expect(readFileSync(paths.vault, 'utf8')).toBe(before)
    expect((await s.listBackups()).some((b) => b.kind === 'restore')).toBe(false)
    expect(s.getNodes().map((n) => n.id)).toEqual(['current'])
  })

  it('deleting the connections file keeps the key: old backups still restore', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('old', s.encrypt('p1'))])
    const copy = await s.backup('manual')
    const key = readFileSync(paths.keyFile, 'utf8')
    rmSync(paths.vault)
    const fresh = new VaultStore(paths)
    await fresh.open() // a new empty file
    expect(readFileSync(paths.keyFile, 'utf8')).toBe(key)
    expect(fresh.getNodes()).toEqual([])
    const name = copy!.replace(/.*[\\/]/, '')
    expect((await fresh.listBackups()).find((b) => b.name === name)!.access).toBe('key')
    await fresh.restoreBackup(name)
    const n = fresh.getNodes()[0] as RdpNode
    expect(n.id).toBe('old')
    expect(fresh.decrypt(n.password!)).toBe('p1')
  })

  it('a backup made with an earlier key comes back as it is, and that key becomes the current one', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('old', s.encrypt('p1'))])
    const copy = await s.backup('manual')
    const k0 = readFileSync(paths.keyFile, 'utf8')
    // The master password on and off again: a new key for this computer.
    await s.enableMasterPassword('m')
    await s.disableMasterPassword()
    await s.save([rdp('current', s.encrypt('p2'))])
    const k1 = readFileSync(paths.keyFile, 'utf8')
    expect(k1).not.toBe(k0)
    const newer = await s.backup('manual')
    const name = copy!.replace(/.*[\\/]/, '')
    expect((await s.listBackups()).find((b) => b.name === name)!.access).toBe('key')
    await s.restoreBackup(name)
    // The file is the backup byte for byte; its key is current, the other one is kept.
    expect(readFileSync(paths.vault, 'utf8')).toBe(readFileSync(copy!, 'utf8'))
    expect(readFileSync(paths.keyFile, 'utf8')).toBe(k0)
    expect(readFileSync(paths.keyFile + '.old', 'utf8')).toContain(k1)
    expect(readFileSync(paths.keyFile + '.old', 'utf8')).not.toContain(k0)
    const n = s.getNodes()[0] as RdpNode
    expect(n.id).toBe('old')
    expect(s.decrypt(n.password!)).toBe('p1')
    // The backup made with the other key still restores, switching back.
    const newerName = newer!.replace(/.*[\\/]/, '')
    expect((await s.listBackups()).find((b) => b.name === newerName)!.access).toBe('key')
    await s.restoreBackup(newerName)
    expect(readFileSync(paths.keyFile, 'utf8')).toBe(k1)
    expect(s.decrypt((s.getNodes()[0] as RdpNode).password!)).toBe('p2')
  })

  it('a connections file encrypted with an earlier key opens: that key becomes the current one', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('old', s.encrypt('p1'))])
    const text = readFileSync(paths.vault, 'utf8')
    const k0 = readFileSync(paths.keyFile, 'utf8')
    await s.enableMasterPassword('m')
    await s.disableMasterPassword()
    writeFileSync(paths.vault, text) // the file as it was, with the earlier key
    const again = new VaultStore(paths)
    await again.open()
    expect(readFileSync(paths.vault, 'utf8')).toBe(text)
    expect(readFileSync(paths.keyFile, 'utf8')).toBe(k0)
    expect(again.decrypt((again.getNodes()[0] as RdpNode).password!)).toBe('p1')
  })

  it('backups with a master password and damaged ones are marked', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.enableMasterPassword('m')
    await s.backup('manual')
    await new Promise((r) => setTimeout(r, 5))
    const damaged = (await s.backup('manual')).replace(/.*[\\/]/, '')
    writeFileSync(join(paths.backupDir, damaged), 'not json')
    const list = await s.listBackups()
    expect(list.find((b) => b.name === damaged)!.access).toBe('damaged')
    expect(list.find((b) => b.name !== damaged)!.access).toBe('master')
  })
})
