// Orkestro vault: the .orkestro file on disk plus the encryption key.
// Paths are passed in (from app.getPath in the app), so the module is testable without Electron.

import { promises as fs } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import type { TreeNode, Settings, Secret, BackupFrequency, TrustEntry } from '@shared/model'
import type { BackupInfo, BackupKind, BackupAccess } from '@shared/ipc'
import { DEFAULT_SETTINGS, SCHEMA_VERSION } from '@shared/model'
import { newKey, deriveKey, newKdfParams, encryptSecret, decryptSecret, makeSentinel, checkKey, KEY_LEN, type KdfParams } from './crypto'
import { parseVaultFile, serializeVaultFile, type VaultFile } from './format'
import { T } from '../i18n'

export interface VaultPaths {
  /** ~/Documents/Orkestro Classic/Connections.orkestro */
  vault: string
  /** ~/Library/Application Support/Orkestro Classic/vault.key — the key when no master password is set. */
  keyFile: string
  /** Backup folder next to the file. */
  backupDir: string
  /** File with the app version that last opened the vault. */
  versionFile: string
}

export type VaultStatus = 'locked' | 'unlocked'

/** Backups made before a new app version (and before a restore): the last 5 are kept. */
export const BACKUPS_KEPT = 5

const BACKUP_RE = /^Connections-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)-(.+)\.orkestro$/
const DAY = 24 * 60 * 60 * 1000

/** "2026-11-29T12-00-00-000Z" → ms. */
function stampTime(stamp: string): number {
  const iso = stamp.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z')
  return Date.parse(iso)
}

function backupKind(label: string): { kind: BackupKind; version?: string } {
  if (label === 'auto' || label === 'manual' || label === 'restore') return { kind: label }
  if (label.startsWith('before-')) return { kind: 'update', version: label.slice(7) }
  return { kind: 'manual' }
}

export class WrongPasswordError extends Error {
  constructor() {
    super(T().vault.wrongMaster)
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

let tmpSeq = 0

/**
 * Atomic write: to a temp file next to it, flushed to disk, then renamed over the old one.
 * Without the flush a power loss right after the rename could leave an empty file.
 */
async function writeAtomic(path: string, data: string | Buffer, mode?: number): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true })
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.${++tmpSeq}.tmp`)
  const fh = await fs.open(tmp, 'w', mode)
  try {
    await fh.writeFile(data)
    await fh.sync()
  } finally {
    await fh.close()
  }
  try {
    await fs.rename(tmp, path)
  } catch (e) {
    await fs.rm(tmp, { force: true })
    throw e
  }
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
  /** Writes run one after another, in the order they were asked for: the newest state always wins. */
  private writing: Promise<void> = Promise.resolve()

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
      if (key && checkKey(this.file.sentinel, key)) {
        this.key = key
      } else {
        // Encrypted with a key this computer had before: that key becomes the current one again (the
        // file is left as it is), and the current one is kept with the old keys.
        const sentinel = this.file.sentinel
        const old = (await this.oldKeys()).find((k) => checkKey(sentinel, k))
        if (!old) throw new Error(T().vault.noKey)
        await this.makeCurrentKey(old)
        this.key = old
      }
    }
    return this.status
  }

  async unlock(password: string): Promise<void> {
    if (!this.file?.kdf) throw new Error(T().vault.masterNotOn)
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
    if (!this.file) throw new Error(T().vault.notOpen)
    this.file = { ...this.file, settings }
    await this.write()
  }

  /** Remembered server certificates and keys. */
  getTrust(): TrustEntry[] {
    this.requireUnlocked()
    const t = this.file!.trust
    if (!t) return []
    try {
      const list = JSON.parse(decryptSecret(t, this.key!)) as unknown
      return Array.isArray(list) ? (list as TrustEntry[]) : []
    } catch {
      return []
    }
  }

  async saveTrust(entries: TrustEntry[]): Promise<void> {
    this.requireUnlocked()
    this.file = { ...this.file!, trust: entries.length ? encryptSecret(JSON.stringify(entries), this.key!) : null }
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

  /**
   * Enable the master password. Every backup in the backup folder that this computer's keys open
   * is re-encrypted with the password too; only when all of them are done are the keys deleted
   * (vault.key and the old keys) — the one case where keys are deleted (owner's rule, 1.34):
   * with the master password on, no key is left on the disk.
   */
  async enableMasterPassword(password: string): Promise<void> {
    this.requireUnlocked()
    const kdf = newKdfParams()
    const newK = await deriveKey(password, kdf)
    const current = await this.readKeyFile()
    const keys = [this.key!, ...(current ? [current] : []), ...(await this.oldKeys())]
    const backups = await this.prepareBackups(keys, newK, kdf)
    await this.commitBackups(backups)
    this.rekey(newK)
    this.file = { ...this.file!, kdf, settings: { ...this.file!.settings, masterPassword: true } }
    await this.write()
    await fs.rm(this.paths.keyFile, { force: true })
    await fs.rm(this.oldKeysFile, { force: true })
  }

  /**
   * Disable the master password (the current one is checked first): one new key for this computer; the file and every backup the
   * password opens are re-encrypted with it. A key file that is there anyway is kept with the old.
   */
  async disableMasterPassword(current: string): Promise<void> {
    this.requireUnlocked()
    // The current password is asked first (owner, 1.36): an unlocked app left open is not enough to
    // take the protection off.
    if (!this.file?.kdf) throw new Error(T().vault.masterNotOn)
    if (!checkKey(this.file.sentinel, await deriveKey(current, this.file.kdf))) throw new WrongPasswordError()
    const newK = newKey()
    const backups = await this.prepareBackups([this.key!], newK, null)
    const prev = await this.readKeyFile()
    if (prev) await this.retireKey(prev)
    // The key first: whatever happens next, what is already re-encrypted can be opened.
    await writeAtomic(this.paths.keyFile, newK.toString('base64'), 0o600)
    await this.commitBackups(backups)
    this.rekey(newK)
    this.file = {
      ...this.file!,
      kdf: null,
      settings: { ...this.file!.settings, masterPassword: false }
    }
    await this.write()
  }

  /**
   * Change the master password: the current one is asked for first. The file and every backup the
   * current password opens are re-encrypted with the new one.
   */
  async changeMasterPassword(current: string, password: string): Promise<void> {
    this.requireUnlocked()
    if (!this.file?.kdf) throw new Error(T().vault.masterNotOn)
    const check = await deriveKey(current, this.file.kdf)
    if (!checkKey(this.file.sentinel, check)) throw new WrongPasswordError()
    const kdf = newKdfParams()
    const newK = await deriveKey(password, kdf)
    const backups = await this.prepareBackups([this.key!], newK, kdf)
    await this.commitBackups(backups)
    this.rekey(newK)
    this.file = { ...this.file!, kdf }
    await this.write()
  }

  /**
   * Re-encrypt into temporary files every backup that one of `keys` opens, for `newK` (with the
   * master password's `kdf`, or none). Each one is read back and checked: every secret must open
   * with the new key. Nothing is replaced yet; on any failure the temporary files go and the
   * error is thrown, so nothing has changed. Backups the keys don't open stay as they are.
   */
  private async prepareBackups(keys: Buffer[], newK: Buffer, kdf: KdfParams | null): Promise<string[]> {
    const done: string[] = []
    try {
      for (const b of await this.listBackups()) {
        const path = join(this.paths.backupDir, b.name)
        let file: VaultFile
        try {
          file = parseVaultFile(await fs.readFile(path, 'utf8'))
        } catch {
          continue // damaged: left as it is
        }
        const oldK = keys.find((k) => checkKey(file.sentinel, k))
        if (!oldK) continue
        const next = rekeyFile(file, oldK, newK)
        next.kdf = kdf
        next.settings = { ...next.settings, masterPassword: kdf !== null }
        const tmp = path + '.tmp'
        await writeAtomic(tmp, serializeVaultFile(next))
        done.push(tmp)
        const back = parseVaultFile(await fs.readFile(tmp, 'utf8'))
        if (!checkKey(back.sentinel, newK)) throw new Error('backup check failed')
        mapSecrets(back.nodes, (sec) => (decryptSecret(sec, newK), sec))
        if (back.trust) decryptSecret(back.trust, newK)
      }
      return done
    } catch (e) {
      await Promise.all(done.map((t) => fs.rm(t, { force: true })))
      throw e
    }
  }

  /** Put the checked temporary files in place of their backups. */
  private async commitBackups(tmps: string[]): Promise<void> {
    for (const tmp of tmps) await fs.rename(tmp, tmp.slice(0, -'.tmp'.length))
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

  /**
   * Copy the file into the backup folder. label: 'auto' | 'manual' | 'restore' | 'before-<version>'.
   * keep: how many automatic/manual backups to keep (update and restore copies: BACKUPS_KEPT).
   */
  async backup(label: string, keep = 7): Promise<string> {
    await fs.mkdir(this.paths.backupDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const safe = label.replace(/[^\w.-]/g, '_')
    const dest = join(this.paths.backupDir, `Connections-${stamp}-${safe}.orkestro`)
    await fs.copyFile(this.paths.vault, dest)
    await this.pruneBackups(keep)
    return dest
  }

  /** Backups, newest first. */
  async listBackups(): Promise<BackupInfo[]> {
    let names: string[]
    try {
      names = await fs.readdir(this.paths.backupDir)
    } catch {
      return []
    }
    const out: BackupInfo[] = []
    for (const name of names) {
      const m = BACKUP_RE.exec(name)
      if (!m) continue
      const time = stampTime(m[1]!)
      if (Number.isNaN(time)) continue
      let size = 0
      try {
        size = (await fs.stat(join(this.paths.backupDir, name))).size
      } catch {
        continue
      }
      out.push({ name, time, size, access: 'key', ...backupKind(m[2]!) })
    }
    out.sort((a, b) => b.time - a.time)
    const current = await this.readKeyFile()
    const keys = [...(current ? [current] : []), ...(await this.oldKeys())]
    for (const b of out) b.access = await this.backupAccess(join(this.paths.backupDir, b.name), keys)
    return out
  }

  /** Can this backup be opened here? Read once per file; the key file is read by the caller. */
  private async backupAccess(path: string, keys: Buffer[]): Promise<BackupAccess> {
    let file: VaultFile
    try {
      file = parseVaultFile(await fs.readFile(path, 'utf8'))
    } catch {
      return 'damaged'
    }
    if (file.kdf) return 'master'
    return keys.some((k) => checkKey(file.sentinel, k)) ? 'key' : 'otherKey'
  }

  /**
   * Automatic backup when it is due: daily / weekly since the newest automatic or manual backup,
   * or 'launch' (the caller runs it once per app start). Returns the path, or null.
   */
  async autoBackupIfDue(frequency: BackupFrequency, keep: number, now = Date.now()): Promise<string | null> {
    if (!(await exists(this.paths.vault))) return null
    if (frequency !== 'launch') {
      const last = (await this.listBackups()).find((b) => b.kind === 'auto' || b.kind === 'manual')
      const interval = frequency === 'weekly' ? 7 * DAY : DAY
      if (last && now - last.time < interval) return null
    }
    return this.backup('auto', keep)
  }

  /**
   * Restore a backup: the current file is backed up first ('restore'), then replaced and reopened.
   * Returns the new status (locked when the backup has a master password).
   * A backup that cannot be opened here (damaged, or made with another key) is refused before
   * anything is changed, so the current file stays as it was.
   */
  async restoreBackup(name: string): Promise<VaultStatus> {
    if (!BACKUP_RE.test(name) || basename(name) !== name) throw new Error('invalid backup name')
    const src = join(this.paths.backupDir, name)
    const text = await fs.readFile(src, 'utf8')
    const file = parseVaultFile(text) // must be a readable Orkestro file
    // Made with a key this computer had before (kept with the old keys): the backup comes back
    // exactly as it is and its key becomes the current one; the current key joins the old ones
    // (owner's choice, 1.33). Made elsewhere: refused, nothing changed.
    let switchTo: Buffer | null = null
    if (!file.kdf) {
      const key = await this.readKeyFile()
      if (!key || !checkKey(file.sentinel, key)) {
        switchTo = (await this.oldKeys()).find((k) => checkKey(file.sentinel, k)) ?? null
        if (!switchTo) throw new Error(T().vault.backupOtherKey)
      }
    }
    if (await exists(this.paths.vault)) await this.backup('restore')
    // The key first: if the file write fails, open() still finds the current file's key among the old.
    if (switchTo) await this.makeCurrentKey(switchTo)
    await writeAtomic(this.paths.vault, text)
    return this.open()
  }

  private async pruneBackups(keep: number): Promise<void> {
    const all = await this.listBackups() // newest first
    const regular = all.filter((b) => b.kind === 'auto' || b.kind === 'manual')
    const other = all.filter((b) => b.kind === 'update' || b.kind === 'restore')
    for (const b of [...regular.slice(Math.max(1, keep)), ...other.slice(BACKUPS_KEPT)]) {
      await fs.rm(join(this.paths.backupDir, b.name), { force: true })
    }
  }

  private rekey(newK: Buffer): void {
    this.file = rekeyFile(this.file!, this.key!, newK)
    this.key = newK
  }

  private async createNew(): Promise<void> {
    // The key this computer already has, if any: a new file made after the old one was deleted
    // keeps the key, so every backup still opens.
    const key = await this.ensureKey()
    this.key = key
    this.file = {
      app: 'orkestro',
      schema: SCHEMA_VERSION,
      kdf: null,
      sentinel: makeSentinel(key),
      nodes: [],
      settings: { ...DEFAULT_SETTINGS },
      trust: null
    }
    await this.write()
  }

  /** This computer's key: the one in the key file, or a new one written there (none or a broken one). */
  private async ensureKey(): Promise<Buffer> {
    const have = await this.readKeyFile()
    if (have) return have
    const key = newKey()
    await writeAtomic(this.paths.keyFile, key.toString('base64'), 0o600)
    return key
  }

  /** Where keys this computer had before are kept, one per line: "<date> <base64>". */
  private get oldKeysFile(): string {
    return this.paths.keyFile + '.old'
  }

  /** Keep a key that is being replaced or removed: backups made with it still open. */
  private async retireKey(key: Buffer): Promise<void> {
    const known = await this.oldKeys()
    if (known.some((k) => k.equals(key))) return
    const lines = (await this.readOldKeysText()).split('\n').filter((l) => l.trim())
    lines.push(`${new Date().toISOString()} ${key.toString('base64')}`)
    await writeAtomic(this.oldKeysFile, lines.join('\n') + '\n', 0o600)
  }

  /**
   * An old key becomes this computer's key again: the current one is kept with the old keys
   * first (nothing is lost if anything below fails), then the old one is written as the key and
   * taken off the old list.
   */
  private async makeCurrentKey(key: Buffer): Promise<void> {
    const current = await this.readKeyFile()
    if (current?.equals(key)) return
    if (current) await this.retireKey(current)
    await writeAtomic(this.paths.keyFile, key.toString('base64'), 0o600)
    const b64 = key.toString('base64')
    const lines = (await this.readOldKeysText()).split('\n').filter((l) => l.trim() && l.trim().split(/\s+/).pop() !== b64)
    await writeAtomic(this.oldKeysFile, lines.length ? lines.join('\n') + '\n' : '', 0o600)
  }

  private async readOldKeysText(): Promise<string> {
    try {
      return await fs.readFile(this.oldKeysFile, 'utf8')
    } catch {
      return ''
    }
  }

  /** Keys this computer had before, newest last. */
  private async oldKeys(): Promise<Buffer[]> {
    return (await this.readOldKeysText())
      .split('\n')
      .map((l) => l.trim().split(/\s+/).pop() ?? '')
      .map((b) => Buffer.from(b, 'base64'))
      .filter((k) => k.length === KEY_LEN)
  }

  private async readKeyFile(): Promise<Buffer | null> {
    try {
      const k = Buffer.from((await fs.readFile(this.paths.keyFile, 'utf8')).trim(), 'base64')
      return k.length === KEY_LEN ? k : null
    } catch {
      return null
    }
  }

  private write(): Promise<void> {
    const text = serializeVaultFile(this.file!) // the state at the moment of the call
    const done = this.writing.then(() => writeAtomic(this.paths.vault, text))
    this.writing = done.catch(() => undefined)
    return done
  }

  private requireUnlocked(): void {
    if (!this.file || !this.key) throw new Error(T().vault.locked)
  }
}

/** The file with every secret (and the trust list) re-encrypted from oldK to newK. */
function rekeyFile(file: VaultFile, oldK: Buffer, newK: Buffer): VaultFile {
  const nodes = mapSecrets(file.nodes, (s) => encryptSecret(decryptSecret(s, oldK), newK))
  const trust = file.trust ? encryptSecret(decryptSecret(file.trust, oldK), newK) : null
  return { ...file, nodes, trust, sentinel: makeSentinel(newK) }
}
