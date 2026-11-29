// On-disk .orkestro file format and schema migrations.
// Pure module: no fs/electron, only parsing and transforming — easy to test.

import {
  SCHEMA_VERSION,
  type TreeNode,
  type Settings,
  DEFAULT_SETTINGS,
  TOOLBAR_V2_BUTTONS,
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
 * Bring a file of any previous version to the current schema.
 * There is one version so far; future steps are added here in ascending order.
 */
export function migrate(obj: Record<string, unknown>): VaultFile {
  let schema = obj.schema as number

  // Example of a future step:
  // if (schema < 2) { ...transform...; schema = 2 }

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
  // Before 1.10 the row height was "density": regular = 28 px.
  if (savedSettings.listRowHeight === undefined && savedSettings.density === 'regular') settings.listRowHeight = 28
  // Toolbars saved before v2 don't know the new buttons: append them once.
  if (savedSettings.toolbar && (savedSettings.toolbarVersion ?? 1) < TOOLBAR_VERSION) {
    settings.toolbar = [...savedSettings.toolbar, ...TOOLBAR_V2_BUTTONS.filter((b) => !savedSettings.toolbar!.includes(b))]
    settings.toolbarVersion = TOOLBAR_VERSION
  }

  const file: VaultFile = {
    app: 'orkestro',
    schema: SCHEMA_VERSION,
    kdf: (obj.kdf as KdfParams | null) ?? null,
    sentinel: obj.sentinel as Secret,
    nodes: Array.isArray(obj.nodes) ? (obj.nodes as TreeNode[]) : [],
    settings
  }
  void schema
  return file
}

export function serializeVaultFile(file: VaultFile): string {
  return JSON.stringify(file, null, 2)
}
