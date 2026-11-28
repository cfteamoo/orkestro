// Модель данных Orkestro. Общая для main и renderer.
// Хранится в файле ~/Documents/Orkestro/Connections.orkestro (JSON).

export type NodeKind = 'folder' | 'rdp' | 'ssh'

/** Унаследованное значение настройки: 'default' берёт из родителя (папка → глобально). */
export type Inherited<T> = T | 'default'

export interface BaseNode {
  id: string
  kind: NodeKind
  name: string
  parentId: string | null
  /** Позиция среди соседей при ручной сортировке. */
  order: number
}

export interface FolderNode extends BaseNode {
  kind: 'folder'
  collapsed?: boolean
}

/** Зашифрованное поле. Пароли в файле всегда в таком виде. */
export interface Secret {
  /** base64 шифртекста (AES-256-GCM). */
  ct: string
  /** base64 nonce (12 байт). */
  iv: string
  /** base64 auth tag (16 байт). */
  tag: string
}

export interface RdpNode extends BaseNode {
  kind: 'rdp'
  host: string
  port: number
  username: string
  domain: string
  password: Secret | null
  /** Поля из импортированного .rdm, которые Orkestro пока не трогает — чтобы вернуть при экспорте. */
  foreign?: Record<string, unknown>
}

export type TermTheme = 'app' | 'dark' | 'light'

export interface SshNode extends BaseNode {
  kind: 'ssh'
  host: string
  port: number
  username: string
  password: Secret | null
  /** Тема цветов терминала для этого подключения; 'default' — как в настройках программы. */
  termTheme?: TermTheme | 'default'
  foreign?: Record<string, unknown>
}

export type ConnectionNode = RdpNode | SshNode
export type TreeNode = FolderNode | ConnectionNode

export type Theme = 'system' | 'light' | 'dark'
export type IconWeight = 'regular' | 'bold' | 'heavy'
export type SortMode = 'az' | 'manual'

export type Density = 'compact' | 'regular'
export type Contrast = 'high' | 'normal'

/** Кнопки панели инструментов сайдбара. */
export type ToolbarButton =
  | 'new-rdp'
  | 'new-ssh'
  | 'new-folder'
  | 'properties'
  | 'copy-user'
  | 'copy-pass'
  | 'delete'
  | 'sort'
  | 'settings'
export const ALL_TOOLBAR_BUTTONS: ToolbarButton[] = [
  'new-rdp', 'new-ssh', 'new-folder', 'properties', 'copy-user', 'copy-pass', 'delete', 'sort', 'settings'
]
/** Buttons added in toolbar version 2; appended to toolbars saved by older versions. */
export const TOOLBAR_V2_BUTTONS: ToolbarButton[] = ['properties', 'copy-user', 'copy-pass']
export const TOOLBAR_VERSION = 2

export const SIDEBAR_MIN = 220
export const SIDEBAR_MAX = 520

export interface Settings {
  theme: Theme
  /** Цвет иконок в списке: индекс в палитре; -1 = системный акцент macOS. */
  iconColor: number
  iconWeight: IconWeight
  sort: SortMode
  density: Density
  contrast: Contrast
  /** Видимые кнопки панели инструментов, по порядку. */
  toolbar: ToolbarButton[]
  /** Toolbar layout version (used to append newly added buttons once). */
  toolbarVersion: number
  /** Sidebar width in px (user-resizable). */
  sidebarWidth: number
  /** Тема цветов терминала по умолчанию. */
  terminalTheme: TermTheme
  /** Проверять обновления при запуске. */
  checkUpdates: boolean
  /** Включён ли мастер-пароль (ключ выводится из пароля, не хранится). */
  masterPassword: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  iconColor: -1,
  iconWeight: 'regular',
  sort: 'az',
  density: 'compact',
  contrast: 'high',
  toolbar: ['new-rdp', 'new-ssh', 'new-folder', 'properties', 'copy-user', 'copy-pass', 'settings'],
  toolbarVersion: TOOLBAR_VERSION,
  sidebarWidth: 280,
  terminalTheme: 'app',
  checkUpdates: true,
  masterPassword: false
}

/** Версия схемы файла. Поднимается при миграциях. */
export const SCHEMA_VERSION = 1

export interface VaultData {
  schema: number
  nodes: TreeNode[]
  settings: Settings
}

export function emptyVault(): VaultData {
  return { schema: SCHEMA_VERSION, nodes: [], settings: { ...DEFAULT_SETTINGS } }
}
