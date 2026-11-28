// Контракт между main и renderer. Renderer видит только этот API (через preload), без Node.

import type { TreeNode, Settings } from './model'

export interface VaultInfo {
  status: 'locked' | 'unlocked'
  hasMasterPassword: boolean
  path: string
  /** Ошибка открытия (файл повреждён, нет ключа и т.п.). */
  error?: string
}

export interface VaultState {
  nodes: TreeNode[]
  settings: Settings
}

export interface AppInfo {
  version: string
  name: string
  repoUrl: string
}

export interface UpdateInfo {
  ok: boolean
  current: string
  latest?: string
  newer?: boolean
  url?: string
  error?: string
}

export type MenuCommand =
  | 'new-folder'
  | 'new-rdp'
  | 'new-ssh'
  | 'settings'
  | 'about'
  | 'check-updates'
  | 'toggle-sidebar'
  | 'delete'
  | 'rename'
  | 'import-rdm'
  | 'export-rdm'

export interface ImportSummary {
  ok: boolean
  canceled?: boolean
  error?: string
  folders?: number
  rdp?: number
  ssh?: number
  passwordsImported?: number
  passwordsFailed?: number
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

export interface OrkestroApi {
  app: {
    info(): Promise<AppInfo>
    accentColor(): Promise<string>
    openExternal(url: string): Promise<void>
    showVaultInFinder(): Promise<void>
    onMenu(cb: (cmd: MenuCommand) => void): () => void
    onAccentChange(cb: (color: string) => void): () => void
  }
  vault: {
    open(): Promise<VaultInfo>
    unlock(password: string): Promise<{ ok: boolean; error?: string }>
    state(): Promise<VaultState>
    saveNodes(nodes: TreeNode[]): Promise<void>
    saveSettings(settings: Settings): Promise<void>
    /** Зашифровать пароль в main; renderer хранит только зашифрованный вид. */
    encrypt(plaintext: string): Promise<import('./model').Secret>
    enableMasterPassword(password: string): Promise<void>
    disableMasterPassword(): Promise<void>
  }
  updates: {
    check(): Promise<UpdateInfo>
  }
  rdm: {
    import(): Promise<ImportSummary>
    export(): Promise<ExportSummary>
  }
  ssh: {
    /** Открыть сессию. username/password — разовые, если у подключения их нет. */
    open(req: SshOpenRequest): Promise<{ ok: boolean; error?: string }>
    input(sessionId: string, data: string): void
    resize(sessionId: string, cols: number, rows: number): void
    close(sessionId: string): void
    onData(cb: (e: { sessionId: string; data: string }) => void): () => void
    onStatus(cb: (e: SshStatusEvent) => void): () => void
  }
}

export interface SshOpenRequest {
  sessionId: string
  nodeId: string
  cols: number
  rows: number
  username?: string
  password?: string
}

export interface SshStatusEvent {
  sessionId: string
  status: 'connecting' | 'ready' | 'closed' | 'error'
  message?: string
}

export const IPC = {
  appInfo: 'app:info',
  accent: 'app:accent',
  openExternal: 'app:open-external',
  showVault: 'app:show-vault',
  menu: 'app:menu',
  accentChanged: 'app:accent-changed',
  vaultOpen: 'vault:open',
  vaultUnlock: 'vault:unlock',
  vaultState: 'vault:state',
  vaultSaveNodes: 'vault:save-nodes',
  vaultSaveSettings: 'vault:save-settings',
  vaultEncrypt: 'vault:encrypt',
  vaultEnableMaster: 'vault:enable-master',
  vaultDisableMaster: 'vault:disable-master',
  updatesCheck: 'updates:check',
  rdmImport: 'rdm:import',
  rdmExport: 'rdm:export',
  sshOpen: 'ssh:open',
  sshInput: 'ssh:input',
  sshResize: 'ssh:resize',
  sshClose: 'ssh:close',
  sshData: 'ssh:data',
  sshStatus: 'ssh:status'
} as const

export const REPO_OWNER = 'cfteamoo'
export const REPO_NAME = 'orkestro'
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`
