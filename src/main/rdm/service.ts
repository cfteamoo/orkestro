// Import/export in main: file dialogs, reading/writing, merging into the vault.
//
// Import reads two formats: Remote Desktop Manager (.rdm) and files from another Orkestro
// (.orkestro-share, encrypted with a password). It has steps so the UI can show the file:
//   pickRdm()      — choose and read a file; .rdm → its folders; .orkestro-share → asks a password
//   unlockShare()  — decrypt an .orkestro-share file with its password → its folders
//   importPicked() — import all of it or the checked folders into the root or a folder
// Export writes the whole tree or the chosen folders, as .rdm or as .orkestro-share.

import { dialog, BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import { basename } from 'node:path'
import { parseRdm, type ParsedRdm } from '@shared/rdm/parse'
import { buildNodes, fileFolders, selectFolders } from '@shared/rdm/build'
import { exportRdm } from '@shared/rdm/export'
import { decodeSafePassword, encodeSafePassword, isProtectedRdm } from './codec'
import type { VaultStore } from '../vault/store'
import { T } from '../i18n'
import type { ImportSummary, ExportSummary, RdmPicked } from '@shared/ipc'
import { toShareEntries, shareToParsed } from '@shared/share'
import { SHARE_EXT, encodeShare, decodeShare, isShareFile, WrongSharePassword } from '../share'

/** Files read by pickRdm(), waiting for importPicked(). */
const picked = new Map<string, ParsedRdm>()
/** .orkestro-share files waiting for their password. */
const locked = new Map<string, { text: string; fileName: string }>()

function describe(token: string, fileName: string, parsed: ParsedRdm): RdmPicked {
  const count = (k: string) => parsed.connections.filter((c) => c.kind === k).length
  return { ok: true, token, fileName, folders: fileFolders(parsed), rdp: count('rdp'), ssh: count('ssh'), ftp: count('ftp') }
}

export async function pickRdm(win: BrowserWindow | null): Promise<RdmPicked> {
  const pick = await dialog.showOpenDialog(win!, {
    title: T().main.importTitle,
    filters: [{ name: 'Remote Desktop Manager, Orkestro', extensions: ['rdm', 'xml', SHARE_EXT] }],
    properties: ['openFile']
  })
  if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true }
  try {
    const text = await fs.readFile(pick.filePaths[0], 'utf8')
    const fileName = basename(pick.filePaths[0])
    const token = crypto.randomUUID()
    picked.clear() // only the latest file is kept
    locked.clear()
    if (isShareFile(text)) {
      locked.set(token, { text, fileName })
      return { ok: true, token, fileName, needPassword: true }
    }
    if (isProtectedRdm(text)) return { ok: false, protectedFile: true }
    const parsed = parseRdm(text)
    picked.set(token, parsed)
    return describe(token, fileName, parsed)
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

/** Decrypt a picked .orkestro-share file. A wrong password returns wrongPassword. */
export async function unlockShare(token: string, password: string): Promise<RdmPicked> {
  const file = locked.get(token)
  if (!file) return { ok: false, error: 'file not loaded' }
  try {
    const parsed = shareToParsed(await decodeShare(file.text, password))
    locked.delete(token)
    picked.set(token, parsed)
    return describe(token, file.fileName, parsed)
  } catch (e) {
    if (e instanceof WrongSharePassword) return { ok: false, wrongPassword: true }
    return { ok: false, error: (e as Error).message }
  }
}

/** Export for another Orkestro: the whole tree or these folders, encrypted with a password. */
export async function exportShareFile(
  vault: VaultStore,
  win: BrowserWindow | null,
  folderIds: string[] | null,
  password: string,
  defaultName = 'Orkestro Classic'
): Promise<ExportSummary> {
  const save = await dialog.showSaveDialog(win!, {
    title: T().main.exportShareTitle,
    defaultPath: `${defaultName.replace(/[/\\:]/g, '_')}.${SHARE_EXT}`,
    filters: [{ name: 'Orkestro', extensions: [SHARE_EXT] }]
  })
  if (save.canceled || !save.filePath) return { ok: false, canceled: true }
  try {
    const entries = toShareEntries(vault.getNodes(), folderIds, (s) => vault.decrypt(s))
    await fs.writeFile(save.filePath, await encodeShare(entries, password), 'utf8')
    return { ok: true, path: save.filePath, passwordsWritten: entries.filter((e) => e.password !== undefined).length }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

/**
 * Import a picked file into targetParentId (null = root). checked: folder paths of the file
 * (segments joined with '\u0000') to import, or null for everything.
 */
export async function importPicked(
  vault: VaultStore,
  token: string,
  targetParentId: string | null,
  checked: string[] | null
): Promise<ImportSummary> {
  const parsed = picked.get(token)
  if (!parsed) return { ok: false, error: 'file not loaded' }
  try {
    const source = checked ? selectFolders(parsed, new Set(checked)) : parsed
    const built = buildNodes(source, {
      decodeRdm: decodeSafePassword,
      encryptPlain: (p) => vault.encrypt(p),
      existing: vault.getNodes(),
      targetParentId
    })
    await vault.save(built.nodes)
    picked.delete(token)
    return {
      ok: true,
      folders: built.folders,
      rdp: built.rdp,
      ssh: built.ssh,
      ftp: built.ftp,
      updated: built.updated,
      passwordsImported: built.passwordsImported,
      passwordsFailed: built.passwordsFailed,
      skipped: parsed.skipped
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

/**
 * Export in the format RDM opens without a password (passwords with RDM's built-in key).
 * folderIds: only these folders and the connections in them; null = the whole tree.
 */
export async function exportRdmFile(
  vault: VaultStore,
  win: BrowserWindow | null,
  folderIds: string[] | null,
  defaultName = 'Orkestro Classic'
): Promise<ExportSummary> {
  const save = await dialog.showSaveDialog(win!, {
    title: T().main.exportTitle,
    defaultPath: `${defaultName.replace(/[/\\:]/g, '_')}.rdm`,
    filters: [{ name: 'Remote Desktop Manager', extensions: ['rdm'] }]
  })
  if (save.canceled || !save.filePath) return { ok: false, canceled: true }

  try {
    let written = 0
    const xml = exportRdm(vault.getNodes(), {
      decryptVault: (s) => vault.decrypt(s),
      encodeRdm: (p, kind) => {
        written++
        return encodeSafePassword(p, kind)
      },
      folders: folderIds ? new Set(folderIds) : undefined
    })
    await fs.writeFile(save.filePath, xml, 'utf8')
    return { ok: true, path: save.filePath, passwordsWritten: written }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
