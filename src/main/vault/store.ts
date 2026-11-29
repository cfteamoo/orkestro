// Orkestro vault: the .orkestro file on disk plus the encryption key.
// Paths are passed in (from app.getPath in the app), so the module is testable without Electron.

import { promises as fs } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import type { TreeNode, Settings, Secret } from '@shared/model'
import { DEFAULT_SETTINGS, SCHEMA_VERSION } from '@shared/model'
import {
  newKey,
  deriveKey,
  newKdfParams,
  encryptSecret,
  decryptSecret,
  makeSentinel,
  checkKey,
  KEY_LEN
} from './crypto'
import { parseVaultFile, serializeVaultFile, type VaultFile } from './format'

export interface VaultPaths {
  /** ~/Documents/Orkestro/Connections.orkestro */
  vault: string
  /** ~/Library/Application Support/Orkestro/vault.key — the key when no master password is set. */
  keyFile: string
  /** Backup folder next to the file. */
  backupDir: string
  /** File with the app version that last opened the vault. */
  versionFile: string
}

export type VaultStatus = 'locked' | 'unlocked'

export const BACKUPS_KEPT = 5

export class WrongPasswordError extends Error {
  constructor() {
    super('неверный мастер-пароль')
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** Atomic write: to a temp file next to it, then rename. */
async function writeAtomic(path: string, data: string | Buffer, mode?: number): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true })
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.tmp`)
  await fs.writeFile(tmp, data, mode !== undefined ? { mode } : undefined)
  await fs.rename(tmp, path)
}

function mapSecrets(nodes: TreeNode[], fn: (s: Secret) => Secret): TreeNode[] {
  return nodes.map((n) => {
    if (n.kind === 'folder' || !n.password) return n
    return { ...n, password: fn(n.password) }
  })
}

export class VaultStore {
  private file: VaultFile | null = null
  private key: Buffer | null = null

  constructor(private readonly paths: VaultPaths) {}

  get status(): VaultStatus {
    return this.key ? 'unlocked' : 'locked'
  }

  get hasMasterPassword(): boolean {
    return !!this.file?.kdf
  }

  get path(): string {
    return this.paths.vault
  }

  /**
   * Open the vault. If there is no file, a new one is created (no master password).
   * Without a master password it unlocks right away with the key file.
   * With a master password it stays 'locked' until unlock().
   */
  async open(): Promise<VaultStatus> {
    if (!(await exists(this.paths.vault))) {
      await this.createNew()
      return this.status
    }
    const text = await fs.readFile(this.paths.vault, 'utf8')
    this.file = parseVaultFile(text)
    this.key = null
    if (!this.file.kdf) {
      const key = await this.readKeyFile()
      if (!key || !checkKey(this.file.sentinel, key)) {
        throw new Error(
          'не найден ключ шифрования для этого файла. Если файл перенесён с другого Mac, включите на старом Mac мастер-пароль и перенесите файл снова.'
        )
      }
      this.key = key
    }
    return this.status
  }

  async unlock(password: string): Promise<void> {
    if (!this.file?.kdf) throw new Error('мастер-пароль не включён')
    const key = await deriveKey(password, this.file.kdf)
    if (!checkKey(this.file.sentinel, key)) throw new WrongPasswordError()
    this.key = key
  }

  lock(): void {
    if (this.file?.kdf) this.key = null
  }

  getNodes(): TreeNode[] {
    this.requireUnlocked()
    return this.file!.nodes
  }

  getSettings(): Settings {
    return this.file?.settings ?? { ...DEFAULT_SETTINGS }
  }

  async save(nodes: TreeNode[], settings?: Settings): Promise<void> {
    this.requireUnlocked()
    this.file = { ...this.file!, nodes, settings: settings ?? this.file!.settings }
    await this.write()
  }

  async saveSettings(settings: Settings): Promise<void> {
    if (!this.file) throw new Error('хранилище не открыто')
    this.file = { ...this.file, settings }
    await this.write()
  }

  encrypt(plaintext: string): Secret {
    this.requireUnlocked()
    return encryptSecret(plaintext, this.key!)
  }

  decrypt(secret: Secret): string {
    this.requireUnlocked()
    return decryptSecret(secret, this.key!)
  }

  /** Enable the master password: new key from it, all passwords re-encrypted, key file deleted. */
  async enableMasterPassword(password: string): Promise<void> {
    this.requireUnlocked()
    const kdf = newKdfParams()
    const newK = await deriveKey(password, kdf)
    this.rekey(newK)
    this.file = { ...this.file!, kdf, settings: { ...this.file!.settings, masterPassword: true } }
    await this.write()
    await fs.rm(this.paths.keyFile, { force: true })
  }

  /** Disable the master password: random key in the key file, all passwords re-encrypted. */
  async disableMasterPassword(): Promise<void> {
    this.requireUnlocked()
    const newK = newKey()
    await writeAtomic(this.paths.keyFile, newK.toString('base64'), 0o600)
    this.rekey(newK)
    this.file = {
      ...this.file!,
      kdf: null,
      settings: { ...this.file!.settings, masterPassword: false }
    }
    await this.write()
  }

  /**
   * Back up the file before the first launch of a new app version. Keeps the last BACKUPS_KEPT.
   * Returns the backup path, or null when no backup was needed.
   */
  async backupIfNewVersion(appVersion: string): Promise<string | null> {
    let last: string | null = null
    try {
      last = (await fs.readFile(this.paths.versionFile, 'utf8')).trim()
    } catch {
      /* first launch */
    }
    let copy: string | null = null
    if (last !== appVersion && (await exists(this.paths.vault))) {
      copy = await this.backup(`before-${appVersion}`)
    }
    await writeAtomic(this.paths.versionFile, appVersion)
    return copy
  }

  async backup(label: string): Promise<string> {
    await fs.mkdir(this.paths.backupDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const safe = label.replace(/[^\w.-]/g, '_')
    const dest = join(this.paths.backupDir, `Connections-${stamp}-${safe}.orkestro`)
    await fs.copyFile(this.paths.vault, dest)
    await this.pruneBackups()
    return dest
  }

  private async pruneBackups(): Promise<void> {
    const entries = (await fs.readdir(this.paths.backupDir))
      .filter((f) => f.endsWith('.orkestro'))
      .sort()
    const extra = entries.length - BACKUPS_KEPT
    for (let i = 0; i < extra; i++) {
      await fs.rm(join(this.paths.backupDir, entries[i]!), { force: true })
    }
  }

  private rekey(newK: Buffer): void {
    const oldK = this.key!
    const nodes = mapSecrets(this.file!.nodes, (s) => encryptSecret(decryptSecret(s, oldK), newK))
    this.file = { ...this.file!, nodes, sentinel: makeSentinel(newK) }
    this.key = newK
  }

  private async createNew(): Promise<void> {
    const key = newKey()
    await writeAtomic(this.paths.keyFile, key.toString('base64'), 0o600)
    this.key = key
    this.file = {
      app: 'orkestro',
      schema: SCHEMA_VERSION,
      kdf: null,
      sentinel: makeSentinel(key),
      nodes: [],
      settings: { ...DEFAULT_SETTINGS }
    }
    await this.write()
  }

  private async readKeyFile(): Promise<Buffer | null> {
    try {
      const k = Buffer.from((await fs.readFile(this.paths.keyFile, 'utf8')).trim(), 'base64')
      return k.length === KEY_LEN ? k : null
    } catch {
      return null
    }
  }

  private async write(): Promise<void> {
    await writeAtomic(this.paths.vault, serializeVaultFile(this.file!))
  }

  private requireUnlocked(): void {
    if (!this.file || !this.key) throw new Error('хранилище заблокировано')
  }
}
