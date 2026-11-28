// Импорт и экспорт .rdm на стороне main: диалоги файлов, чтение/запись, склейка с хранилищем.

import { dialog, BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import { parseRdm } from '@shared/rdm/parse'
import { buildNodes } from '@shared/rdm/build'
import { exportRdm } from '@shared/rdm/export'
import { codecFor } from './codec'
import type { VaultStore } from '../vault/store'
import { nextOrder } from '@shared/tree'

export interface ImportSummary {
  ok: boolean
  canceled?: boolean
  error?: string
  folders?: number
  rdp?: number
  ssh?: number
  passwordsImported?: number
  passwordsFailed?: number
  /** true, если кодек паролей недоступен (нужна парольная фраза мастер-ключа). */
  passwordsUnavailable?: boolean
  warnings?: string[]
}

export interface ExportSummary {
  ok: boolean
  canceled?: boolean
  error?: string
  path?: string
  passwordsOmitted?: number
}

export async function importRdm(
  vault: VaultStore,
  win: BrowserWindow | null,
  passphrase?: string
): Promise<ImportSummary> {
  const pick = await dialog.showOpenDialog(win!, {
    title: 'Импорт из Remote Desktop Manager',
    filters: [{ name: 'Remote Desktop Manager', extensions: ['rdm', 'xml'] }],
    properties: ['openFile']
  })
  if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true }

  try {
    const xml = await fs.readFile(pick.filePaths[0], 'utf8')
    const parsed = parseRdm(xml)
    const codec = codecFor(passphrase)
    const existing = vault.getNodes()
    const built = buildNodes(parsed, {
      decodeRdm: (s) => codec.decode(s),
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
      passwordsUnavailable: !codec.available,
      warnings: parsed.warnings
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

export async function exportRdmFile(
  vault: VaultStore,
  win: BrowserWindow | null,
  passphrase?: string
): Promise<ExportSummary> {
  const save = await dialog.showSaveDialog(win!, {
    title: 'Экспорт в Remote Desktop Manager',
    defaultPath: 'Orkestro.rdm',
    filters: [{ name: 'Remote Desktop Manager', extensions: ['rdm'] }]
  })
  if (save.canceled || !save.filePath) return { ok: false, canceled: true }

  try {
    const codec = codecFor(passphrase)
    const nodes = vault.getNodes()
    let omitted = 0
    const xml = exportRdm(nodes, {
      decryptVault: (s) => vault.decrypt(s),
      encodeRdm: (p) => {
        const out = codec.encode(p)
        if (out === null) omitted++
        return out
      }
    })
    await fs.writeFile(save.filePath, xml, 'utf8')
    return { ok: true, path: save.filePath, passwordsOmitted: omitted }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
