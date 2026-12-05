// On-disk .orkestro file format and schema migrations.
// Pure module: no fs/electron, only parsing and transforming — easy to test.

import { migrateThemeColors } from '@shared/theme'
import {
  SCHEMA_VERSION,
  type TreeNode,
  type Settings,
  type ToolbarButton,
  DEFAULT_SETTINGS,
  TOOLBAR_ADDED,
  TOOLBAR_VERSION
} from '@shared/model'
import type { KdfParams } from './crypto'
import type { Secret } from '@shared/model'
import { T } from '../i18n'

/** What is actually stored in the file. */
export interface VaultFile {
  app: 'orkestro'
  schema: number
  /** Argon2id parameters when a master password is set; otherwise null (key in the key file). */
  kdf: KdfParams | null
  /** Sentinel used to verify the key when opening. */
  sentinel: Secret
  nodes: TreeNode[]
  settings: Settings
  /** Remembered server certificates and keys (TrustEntry[] as JSON), encrypted; since schema 2. */
  trust: Secret | null
}

export class VaultFormatError extends Error {}

/** Parse the file text into an object, checking the basic structure. */
export function parseVaultFile(text: string): VaultFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new VaultFormatError(T().vault.damagedJson)
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new VaultFormatError(T().vault.damagedObject)
  }
  const obj = raw as Record<string, unknown>
  if (obj.app !== 'orkestro') {
    throw new VaultFormatError(T().vault.notOrkestro)
  }
  if (typeof obj.schema !== 'number') {
    throw new VaultFormatError(T().vault.noSchema)
  }
  return migrate(obj)
}

/**
 * Bring a file of any previous version to the current schema; steps in ascending order.
 * Schema 2 (1.19) adds the remembered server certificates and keys: nothing to convert, but
 * versions before 1.19 refuse the file instead of dropping them when they save it.
 */
export function migrate(obj: Record<string, unknown>): VaultFile {
  let schema = obj.schema as number


  if (schema > SCHEMA_VERSION) {
    throw new VaultFormatError(T().vault.newerSchema(schema))
  }

  const savedSettings = (obj.settings as Partial<Settings> | undefined) ?? {}
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...savedSettings,
    rdpPerf: { ...DEFAULT_SETTINGS.rdpPerf, ...(savedSettings.rdpPerf ?? {}) },
    rdpMods: { ...DEFAULT_SETTINGS.rdpMods, ...(savedSettings.rdpMods ?? {}) },
    typeColors: { ...DEFAULT_SETTINGS.typeColors, ...(savedSettings.typeColors ?? {}) }
  }
  // Theme colours of 1.31–1.32 that left the rows in 1.33: your own colour of the same look.
  Object.assign(settings, migrateThemeColors(settings))
  // The small toolbar was removed in 1.25.
  if ((settings.toolbarSize as string) === 'small') settings.toolbarSize = 'medium'
  // Before 1.12 the scale was "Windows scale for High DPI" (100/150/200): the same look is now
  // picture scale = Windows scale / 2 (only when High DPI was on; otherwise it had no effect).
  const legacy = savedSettings as Partial<Settings> & { rdpScale?: number }
  if (savedSettings.rdpZoom === undefined && legacy.rdpScale && savedSettings.rdpHighDpi) settings.rdpZoom = legacy.rdpScale / 2
  delete (settings as { rdpScale?: number }).rdpScale
  // Before 1.10 the row height was "density": regular = 28 px.
  if (savedSettings.listRowHeight === undefined && savedSettings.density === 'regular') settings.listRowHeight = 28
  // 1.19–1.20 had "⌘ → Control" for SSH terminals (removed in 1.21).
  delete (settings as { sshCmdKey?: unknown }).sshCmdKey
  // Toolbars saved before v2 don't know the new buttons: append them once.
  const savedVersion = savedSettings.toolbarVersion ?? 1
  if (savedSettings.toolbar && savedVersion < TOOLBAR_VERSION) {
    const added: ToolbarButton[] = []
    for (let v = savedVersion + 1; v <= TOOLBAR_VERSION; v++) added.push(...(TOOLBAR_ADDED[v] ?? []))
    settings.toolbar = [...savedSettings.toolbar, ...added.filter((b) => !savedSettings.toolbar!.includes(b))]
    settings.toolbarVersion = TOOLBAR_VERSION
  }

  const file: VaultFile = {
    app: 'orkestro',
    schema: SCHEMA_VERSION,
    kdf: (obj.kdf as KdfParams | null) ?? null,
    sentinel: obj.sentinel as Secret,
    nodes: Array.isArray(obj.nodes) ? migrateNodes(obj.nodes as TreeNode[], settings.rdpHighDpi) : [],
    settings,
    trust: (obj.trust as Secret | null | undefined) ?? null
  }
  void schema
  return file
}

/**
 * Per-connection "Windows scale" (before 1.12) → picture scale, when High DPI was on for it.
 * SSH connections drop their "⌘ → Control" choice (1.19–1.20, removed in 1.21).
 */
function migrateNodes(nodes: TreeNode[], globalHighDpi: boolean): TreeNode[] {
  return nodes.map((n) => {
    if (n.kind === 'ssh' && 'cmdKey' in n) {
      const { cmdKey: _cmdKey, ...rest } = n as TreeNode & { cmdKey?: unknown }
      return rest as TreeNode
    }
    const old = n as TreeNode & { scale?: number }
    if (n.kind !== 'rdp' || old.scale === undefined) return n
    const { scale, ...rest } = old
    const hidpi = n.highDpi === 'on' || (n.highDpi === undefined && globalHighDpi)
    return (hidpi && n.zoom === undefined ? { ...rest, zoom: scale / 2 } : rest) as TreeNode
  })
}

export function serializeVaultFile(file: VaultFile): string {
  return JSON.stringify(file, null, 2)
}
