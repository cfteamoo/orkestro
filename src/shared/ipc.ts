// Contract between main and renderer. The renderer only sees this API (via preload), no Node.

import type { TreeNode, Settings } from './model'

export interface VaultInfo {
  status: 'locked' | 'unlocked'
  hasMasterPassword: boolean
  path: string
  /** Error while opening (corrupt file, missing key, etc.). */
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

/** Why the last backup attempt failed: no space, no access, or anything else. */
export type BackupError = 'no-space' | 'no-access' | 'other'

export interface BackupStatus {
  enabled: boolean
  /** Time of the newest automatic or manual backup, null if there is none. */
  last: number | null
  error: BackupError | null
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
  | 'toggle-home'
  | 'delete'
  | 'rename'
  | 'import-rdm'
  | 'export-rdm'
  | 'send-cad'
  | 'export-share'

export interface ImportSummary {
  ok: boolean
  canceled?: boolean
  error?: string
  /** The file was exported from RDM with a password (not supported). */
  protectedFile?: boolean
  folders?: number
  rdp?: number
  ssh?: number
  /** Existing connections updated (same name and address in the same folder). */
  updated?: number
  passwordsImported?: number
  passwordsFailed?: number
  skipped?: { name: string; type: string }[]
}

export interface RdmPicked {
  ok: boolean
  canceled?: boolean
  error?: string
  protectedFile?: boolean
  /** An .orkestro-share file: its password is needed (unlockShare). */
  needPassword?: boolean
  wrongPassword?: boolean
  token?: string
  fileName?: string
  /** Folder paths in the file (segments). */
  folders?: string[][]
  rdp?: number
  ssh?: number
}

export interface ExportSummary {
  ok: boolean
  canceled?: boolean
  error?: string
  path?: string
  passwordsWritten?: number
}

export type BackupKind = 'auto' | 'manual' | 'update' | 'restore'

export interface BackupInfo {
  name: string
  kind: BackupKind
  /** App version for 'update' backups. */
  version?: string
  /** ms since epoch. */
  time: number
  size: number
}

export interface OrkestroApi {
  app: {
    info(): Promise<AppInfo>
    accentColor(): Promise<string>
    openExternal(url: string): Promise<void>
    showVaultInFinder(): Promise<void>
    /** Put plain text on the system clipboard. */
    copyText(text: string): Promise<void>
    onMenu(cb: (cmd: MenuCommand) => void): () => void
    onAccentChange(cb: (color: string) => void): () => void
    /** The window entered or left full screen (the traffic lights are hidden there). */
    onFullScreen(cb: (full: boolean) => void): () => void
  }
  vault: {
    open(): Promise<VaultInfo>
    unlock(password: string): Promise<{ ok: boolean; error?: string }>
    state(): Promise<VaultState>
    saveNodes(nodes: TreeNode[]): Promise<void>
    saveSettings(settings: Settings): Promise<void>
    /** Encrypt a password in main; the renderer only keeps the encrypted form. */
    encrypt(plaintext: string): Promise<import('./model').Secret>
    /** Decrypt a connection's password in main and put it on the clipboard (never reaches the UI). */
    copyPassword(nodeId: string): Promise<{ ok: boolean; error?: string }>
    /** Decrypt a stored password to show it in the properties dialog (eye icon). */
    reveal(secret: import('./model').Secret): Promise<string | null>
    enableMasterPassword(password: string): Promise<void>
    disableMasterPassword(): Promise<void>
  }
  updates: {
    check(): Promise<UpdateInfo>
  }
  rdm: {
    /** Choose and read an .rdm file; returns its folders for the import dialog. */
    pick(): Promise<RdmPicked>
    /** Import the picked file into a folder (null = root); checked = file folder paths or null for all. */
    import(token: string, targetParentId: string | null, checked: string[] | null): Promise<ImportSummary>
    /** Export the whole tree (null) or these folders. */
    export(folderIds: string[] | null, defaultName?: string): Promise<ExportSummary>
    /** Decrypt a picked .orkestro-share file. */
    unlockShare(token: string, password: string): Promise<RdmPicked>
    /** Export for another Orkestro, encrypted with a password. */
    exportShare(folderIds: string[] | null, password: string, defaultName?: string): Promise<ExportSummary>
  }
  ssh: {
    /** Open a session. username/password are one-time values if the connection has none. */
    open(req: SshOpenRequest): Promise<{ ok: boolean; error?: string }>
    input(sessionId: string, data: string): void
    resize(sessionId: string, cols: number, rows: number): void
    close(sessionId: string): void
    onData(cb: (e: { sessionId: string; data: string }) => void): () => void
    onStatus(cb: (e: SshStatusEvent) => void): () => void
  }
  vpn: {
    /** VPN services from System Settings (modems hidden, full names). */
    list(): Promise<import('./vpn').VpnService[]>
    disconnect(name: string): Promise<void>
    onStep(cb: (e: { sessionId: string; step: { name: string; done: boolean } | null }) => void): () => void
    onActive(cb: (names: string[]) => void): () => void
  }
  backups: {
    list(): Promise<{ dir: string; items: BackupInfo[] }>
    now(): Promise<void>
    /** Restore a backup by file name (the current file is backed up first). */
    restore(name: string): Promise<{ ok: boolean; error?: string }>
    showInFinder(): Promise<void>
    /** Last regular backup and the error of the last attempt, for the Home status line. */
    status(): Promise<BackupStatus>
    onChanged(cb: () => void): () => void
  }
  rdp: {
    open(req: RdpOpenRequest): Promise<{ ok: boolean; error?: string }>
    mouse(sessionId: string, flags: number, x: number, y: number): void
    key(sessionId: string, flags: number, code: number): void
    unicode(sessionId: string, flags: number, code: number): void
    /** delta in RDP units (120 = one notch; positive = up / right). */
    wheel(sessionId: string, delta: number, horizontal: boolean): void
    /** Ask the server to resize the remote desktop (Display Control); scale factors for High DPI. */
    resize(sessionId: string, width: number, height: number, desktopScale?: number, deviceScale?: number): void
    /** While an RDP view has focus, menu shortcuts (⌘N, ⌘W, ⌘C…) go to the server. */
    focus(focused: boolean): void
    close(sessionId: string): void
    onFrame(cb: (e: RdpFrameEvent) => void): () => void
    onStatus(cb: (e: RdpStatusEvent) => void): () => void
    onInfo(cb: (e: { sessionId: string; text: string }) => void): () => void
    onCursor(cb: (e: RdpCursorEvent) => void): () => void
    /** Download the large file set copied on the server (small ones download by themselves). */
    filesDownload(sessionId: string): void
    filesDismiss(sessionId: string): void
    onFiles(cb: (e: RdpFileEvent) => void): () => void
  }
}

interface RdpFileCounts {
  sessionId: string
  direction: 'download' | 'upload'
  label: string
  done: number
  total: number
}

/** Clipboard file transfer state for the UI (one transfer per session). */
export type RdpFileEvent =
  | { sessionId: string; kind: 'offer'; label: string; files: number; bytes: number }
  | (RdpFileCounts & { kind: 'progress' })
  | (RdpFileCounts & { kind: 'done' })
  | { sessionId: string; kind: 'error'; message: string }
  | { sessionId: string; kind: 'clear' }

export interface RdpOpenRequest {
  sessionId: string
  nodeId: string
  width: number
  height: number
  username?: string
  /** Windows scale for the opening size (see remoteGeometry). */
  desktopScale?: number
  deviceScale?: number
  /** Domain typed in the connect prompt (else the saved one). */
  domain?: string
  password?: string
}

export interface RdpStatusEvent {
  sessionId: string
  status: 'connecting' | 'ready' | 'closed' | 'error'
  message?: string
}

export type RdpCursorEvent =
  | { sessionId: string; kind: 'cursor-new'; id: number; w: number; h: number; hotX: number; hotY: number; bgra: Uint8Array }
  | { sessionId: string; kind: 'cursor-set'; id: number }
  | { sessionId: string; kind: 'cursor-hide' }
  | { sessionId: string; kind: 'cursor-default' }

export type RdpFrameEvent =
  | { sessionId: string; kind: 'size'; w: number; h: number }
  | { sessionId: string; kind: 'frame'; tiles: { x: number; y: number; w: number; h: number; data: Uint8Array }[] }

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
  copyText: 'app:copy-text',
  vaultCopyPassword: 'vault:copy-password',
  vaultReveal: 'vault:reveal',
  menu: 'app:menu',
  accentChanged: 'app:accent-changed',
  fullScreen: 'app:full-screen',
  vaultOpen: 'vault:open',
  vaultUnlock: 'vault:unlock',
  vaultState: 'vault:state',
  vaultSaveNodes: 'vault:save-nodes',
  vaultSaveSettings: 'vault:save-settings',
  vaultEncrypt: 'vault:encrypt',
  vaultEnableMaster: 'vault:enable-master',
  vaultDisableMaster: 'vault:disable-master',
  updatesCheck: 'updates:check',
  rdmPick: 'rdm:pick',
  rdmUnlockShare: 'rdm:unlock-share',
  rdmExportShare: 'rdm:export-share',
  rdmImport: 'rdm:import',
  rdmExport: 'rdm:export',
  sshOpen: 'ssh:open',
  sshInput: 'ssh:input',
  sshResize: 'ssh:resize',
  sshClose: 'ssh:close',
  sshData: 'ssh:data',
  sshStatus: 'ssh:status',
  backupsList: 'backups:list',
  backupsNow: 'backups:now',
  backupsRestore: 'backups:restore',
  backupsShow: 'backups:show',
  backupsStatus: 'backups:status',
  backupsChanged: 'backups:changed',
  rdpOpen: 'rdp:open',
  rdpMouse: 'rdp:mouse',
  rdpKey: 'rdp:key',
  rdpUnicode: 'rdp:unicode',
  rdpWheel: 'rdp:wheel',
  rdpClose: 'rdp:close',
  rdpFrame: 'rdp:frame',
  rdpStatus: 'rdp:status',
  rdpResize: 'rdp:resize',
  rdpFocus: 'rdp:focus',
  rdpInfo: 'rdp:info',
  rdpCursor: 'rdp:cursor',
  rdpFilesDownload: 'rdp:files-download',
  rdpFilesDismiss: 'rdp:files-dismiss',
  rdpFiles: 'rdp:files',
  vpnList: 'vpn:list',
  vpnDisconnect: 'vpn:disconnect',
  vpnStep: 'vpn:step',
  vpnActive: 'vpn:active'
} as const

export const REPO_OWNER = 'cfteamoo'
export const REPO_NAME = 'orkestro'
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`
