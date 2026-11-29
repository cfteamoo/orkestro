// .rdm import/export in main: file dialogs, reading/writing, merging into the vault.

import { dialog, BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import { parseRdm } from '@shared/rdm/parse'
import { buildNodes } from '@shared/rdm/build'
import { exportRdm } from '@shared/rdm/export'
import { decodeSafePassword, encodeSafePassword, isProtectedRdm } from './codec'
import type { VaultStore } from '../vault/store'
import { nextOrder } from '@shared/tree'
import { T } from '../i18n'
import type { ImportSummary, ExportSummary } from '@shared/ipc'

export async function importRdm(vault: VaultStore, win: BrowserWindow | null): Promise<ImportSummary> {
  const pick = await dialog.showOpenDialog(win!, {
    title: T().main.importTitle,
    filters: [{ name: 'Remote Desktop Manager', extensions: ['rdm', 'xml'] }],
    properties: ['openFile']
  })
  if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true }

  try {
    const text = await fs.readFile(pick.filePaths[0], 'utf8')
    if (isProtectedRdm(text)) return { ok: false, protectedFile: true }
    const parsed = parseRdm(text)
    const existing = vault.getNodes()
    const built = buildNodes(parsed, {
      decodeRdm: decodeSafePassword,
      encryptPlain: (p) => vault.encrypt(p),
      targetParentId: null,
      startOrder: nextOrder(existing, null)
    })
    await vault.save([...existing, ...built.nodes])
    return {
      ok: true,
      folders: built.folders,
      rdp: built.rdp,
      ssh: built.ssh,
      passwordsImported: built.passwordsImported,
      passwordsFailed: built.passwordsFailed,
      skipped: parsed.skipped
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

/** Export in the format RDM opens without a password (passwords with RDM's built-in key). */
export async function exportRdmFile(vault: VaultStore, win: BrowserWindow | null): Promise<ExportSummary> {
  const save = await dialog.showSaveDialog(win!, {
    title: T().main.exportTitle,
    defaultPath: 'Orkestro.rdm',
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
      }
    })
    await fs.writeFile(save.filePath, xml, 'utf8')
    return { ok: true, path: save.filePath, passwordsWritten: written }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
