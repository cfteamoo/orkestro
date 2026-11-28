import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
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
    id, kind: 'rdp', name: id, parentId: null, order: 0,
    host: '10.0.0.1', port: 3389, username: 'u', domain: '', password
  }
}

describe('VaultStore', () => {
  let paths: VaultPaths
  beforeEach(() => {
    paths = makePaths()
  })

  it('создаёт новый файл без мастер-пароля и сразу открыт', async () => {
    const s = new VaultStore(paths)
    expect(await s.open()).toBe('unlocked')
    expect(existsSync(paths.vault)).toBe(true)
    expect(existsSync(paths.keyFile)).toBe(true)
  })

  it('пароли в файле лежат зашифрованными и читаются после перезапуска', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('a', s.encrypt('секрет-42'))])
    expect(readFileSync(paths.vault, 'utf8')).not.toContain('секрет-42')

    const s2 = new VaultStore(paths)
    expect(await s2.open()).toBe('unlocked')
    const n = s2.getNodes()[0] as RdpNode
    expect(s2.decrypt(n.password!)).toBe('секрет-42')
  })

  it('мастер-пароль: файл открывается заблокированным, неверный пароль не подходит', async () => {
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

  it('выключение мастер-пароля возвращает ключ в файл и сохраняет пароли', async () => {
    const s = new VaultStore(paths)
    await s.open()
    await s.save([rdp('a', s.encrypt('p1'))])
    await s.enableMasterPassword('мастер')
    await s.disableMasterPassword()

    const s2 = new VaultStore(paths)
    expect(await s2.open()).toBe('unlocked')
    expect(s2.decrypt((s2.getNodes()[0] as RdpNode).password!)).toBe('p1')
  })

  it('без ключа (файл с другого Mac) понятная ошибка', async () => {
    const s = new VaultStore(paths)
    await s.open()
    writeFileSync(paths.keyFile, Buffer.alloc(32, 7).toString('base64'))
    await expect(new VaultStore(paths).open()).rejects.toThrow(/ключ/)
  })

  it('копия перед новой версией, хранится не больше 5', async () => {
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
})
