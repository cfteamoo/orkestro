// Формат файла .orkestro на диске и миграции схемы.
// Чистый модуль: ничего из fs/electron, только разбор и преобразование — удобно тестировать.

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

/** То, что реально лежит в файле. */
export interface VaultFile {
  app: 'orkestro'
  schema: number
  /** Параметры Argon2id, если включён мастер-пароль; иначе null (ключ в keyfile). */
  kdf: KdfParams | null
  /** Проба для проверки ключа при открытии. */
  sentinel: Secret
  nodes: TreeNode[]
  settings: Settings
}

export class VaultFormatError extends Error {}

/** Разобрать текст файла в объект, проверив базовую структуру. */
export function parseVaultFile(text: string): VaultFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new VaultFormatError('файл повреждён: не читается как JSON')
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new VaultFormatError('файл повреждён: не объект')
  }
  const obj = raw as Record<string, unknown>
  if (obj.app !== 'orkestro') {
    throw new VaultFormatError('это не файл Orkestro')
  }
  if (typeof obj.schema !== 'number') {
    throw new VaultFormatError('нет версии схемы')
  }
  return migrate(obj)
}

/**
 * Привести файл любой прошлой версии к текущей схеме.
 * Пока версия одна; дальше сюда добавляются шаги по возрастанию.
 */
export function migrate(obj: Record<string, unknown>): VaultFile {
  let schema = obj.schema as number

  // Пример будущего шага:
  // if (schema < 2) { ...преобразование...; schema = 2 }

  if (schema > SCHEMA_VERSION) {
    throw new VaultFormatError(
      `файл сделан более новой версией Orkestro (схема ${schema}), обновите программу`
    )
  }

  const savedSettings = (obj.settings as Partial<Settings> | undefined) ?? {}
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...savedSettings,
    rdpPerf: { ...DEFAULT_SETTINGS.rdpPerf, ...(savedSettings.rdpPerf ?? {}) },
    rdpMods: { ...DEFAULT_SETTINGS.rdpMods, ...(savedSettings.rdpMods ?? {}) }
  }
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
