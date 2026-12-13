import { app, BrowserWindow, ipcMain, shell, systemPreferences, nativeTheme, clipboard, dialog, Notification, Menu, type WebContents } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { join, basename } from 'node:path'
import { APP_NAME } from '@shared/app'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { IPC, REPO_URL, type VaultInfo, type BackupError, type BackupStatus, type SaveResult } from '@shared/ipc'
import type { Settings, TreeNode, Secret, FtpNode, FtpEncryption } from '@shared/model'
import { VaultStore, WrongPasswordError } from './vault/store'
import { checkForUpdates, displayVersion } from './updates'
import { buildMenu, popupMenu, popupMenuEntries, clickPopupItem } from './menu'
import { loadWindowState, initialSize, trackWindowState } from './windowState'
import { pickRdm, importPicked, exportRdmFile, unlockShare, exportShareFile } from './rdm/service'
import { SshManager } from './ssh/manager'
import { VpnController, listVpns } from './vpn'
import { TransferWatch } from './transfers'
import { trafficLightPosition } from '@shared/toolbar'
import { winTitleBarOverlay } from '@shared/winTitleBar'
import { resolveVpn, companyVpns } from '@shared/vpn'
import { probeServer, serverPort } from './net'
import { RdpManager } from './rdp/manager'
import type { SshOpenRequest, RdpOpenRequest, FilesOpenRequest } from '@shared/ipc'
import { FilesManager } from './files/manager'
import { connectSftp, connectFtp, type Backend } from './files/backends'
import type { RemoteEntry } from '@shared/files'
import { resolveGfx, resolvePerf, resolveRdp, helperOptions } from '@shared/rdp'
import { ClipboardSync } from './rdp/clipboard'
import { macClipboard } from './rdp/macclip'
import { winClipboard } from './rdp/winclip'
import { PasteboardWatch } from './rdp/pbwatch'
import { Trust, describeSshKey, describeCert, parseChain, chainTrusted } from './trust'
import type { TLSSocket } from 'node:tls'
import { checkOn, DEFAULT_SETTINGS } from '@shared/model'
import { loadLang, setLang, T } from './i18n'
import { log } from './log'
import { copySecret } from './secret'
import { release as osRelease } from 'node:os'

// macOS must not ask for the keychain password on launch: Chromium uses a mock keychain.
app.commandLine.appendSwitch('use-mock-keychain')
// No local network device discovery — otherwise macOS asks for local network access on launch.
app.commandLine.appendSwitch('disable-features', 'MediaRouter,DialMediaRouteProvider,GlobalMediaControls')

// Its own folders everywhere (shared/app.ts).
app.setName(APP_NAME)
app.setPath('userData', join(app.getPath('appData'), APP_NAME))
app.setAppLogsPath(
  process.platform === 'darwin'
    ? join(app.getPath('home'), 'Library', 'Logs', APP_NAME)
    : join(app.getPath('userData'), 'logs')
)

let win: BrowserWindow | null = null
/**
 * The RDP view that has the keyboard: every ⌘ shortcut goes to its server. null = the app's menu
 * gets them. Released when that view loses focus or goes away, when its session ends, and
 * whenever focus lands on an ordinary control — so the menu shortcuts can never stay switched off.
 */
let keyOwner: { sessionId: string } | null = null

function setKeyOwner(contents: WebContents | null | undefined, owner: typeof keyOwner): void {
  keyOwner = owner
  if (contents && !contents.isDestroyed()) contents.setIgnoreMenuShortcuts(owner !== null)
}

/** The menu gets ⌘ shortcuts again — if this session (null = any) still had the keyboard. */
function releaseKeys(sessionId: string | null): void {
  if (!keyOwner || (sessionId !== null && keyOwner.sessionId !== sessionId)) return
  setKeyOwner(win?.webContents, null)
}
let vault: VaultStore
let trust: Trust
/** Sessions whose server identity the user declined: their error says so. */
const declined = new Set<string>()
/** Reachability checks before the login prompt (1.37), by session id: closing the tab stops one. */
const probes = new Map<string, AbortController>()

/** The error to show: "not trusted" after the user declined the server. */
function declinedMessage(sessionId: string, message?: string): string | undefined {
  if (!declined.has(sessionId)) return message
  declined.delete(sessionId)
  return T().trust.declined
}
let ssh: SshManager | null = null
let rdp: RdpManager | null = null
let clipSync: ClipboardSync | null = null
/** macOS build; the Windows build (Orkestro for Windows) differs in the window, menu and what it has yet. */
const IS_MAC = process.platform === 'darwin'
if (process.platform === 'win32') app.setAppUserModelId('com.cfteamoo.orkestro-classic') // notifications and taskbar
let vpnCtl: VpnController | null = null
let files: FilesManager | null = null
/** Dock progress and "download finished" notifications (Settings → Notifications). */
const transfers = new TransferWatch({
  progress: (f) => {
    if (win && !win.isDestroyed()) win.setProgressBar(f)
  },
  notify: (body) => {
    if (!Notification.isSupported()) return
    const n = new Notification({ title: T().main.downloadDone, body, silent: false })
    n.on('click', () => {
      win?.show()
      win?.focus()
    })
    n.show()
  },
  focused: () => !!win && !win.isDestroyed() && win.isFocused(),
  prefs: () => {
    try {
      const s = vault.getSettings()
      return { notifyDownloads: s.notifyDownloads, dockProgress: s.dockProgress }
    } catch {
      return { notifyDownloads: DEFAULT_SETTINGS.notifyDownloads, dockProgress: DEFAULT_SETTINGS.dockProgress }
    }
  },
  files: (n) => T().files.items(n)
})
let quitting = false
/** The user agreed to close the open connections (quit or close the window). */
let closeConfirmed = false

/**
 * The session's VPN went down: the session ends at once and its tab says why, with Reconnect.
 * (Closing a session from here is silent, so the status sent below is the only one.)
 */
function endForVpn(id: string, name: string): void {
  const ended = { sessionId: id, status: 'closed', vpn: name }
  log.warn(`session ${id.slice(0, 8)}: vpn "${name}" went down, session ended`)
  trust?.cancel(id)
  declined.delete(id)
  if (ssh?.close(id)) {
    sendToWindow(IPC.sshStatus, ended)
  } else if (rdp?.sessionIds.includes(id)) {
    releaseKeys(id)
    rdp.close(id)
    clipSync?.sessionClosed(id)
    transfers.end(id)
    sendToWindow(IPC.rdpStatus, ended)
  } else if (files?.has(id)) {
    files.close(id)
    transfers.end(id)
    sendToWindow(IPC.filesStatus, ended)
  }
}

function sendToWindow(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload)
}

function vaultPaths() {
  const docs = join(app.getPath('documents'), APP_NAME)
  const support = app.getPath('userData') // ~/Library/Application Support/Orkestro Classic
  return {
    vault: join(docs, 'Connections.orkestro'),
    backupDir: join(docs, 'Backups'),
    keyFile: join(support, 'vault.key'),
    versionFile: join(support, 'last-version')
  }
}

function accentHex(): string {
  try {
    const c = systemPreferences.getAccentColor() // RRGGBBAA
    return `#${c.slice(0, 6)}`
  } catch {
    return '#007aff'
  }
}

let backupTimer: NodeJS.Timeout | null = null
let launchBackupDone = false
let backupError: BackupError | null = null

function backupErrorKind(e: unknown): BackupError {
  const code = (e as NodeJS.ErrnoException)?.code
  if (code === 'ENOSPC' || code === 'EDQUOT') return 'no-space'
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return 'no-access'
  return 'other'
}

/** Run a backup and remember how it went for the Home status line. */
async function trackBackup<T>(run: () => Promise<T>): Promise<T> {
  try {
    const r = await run()
    backupError = null
    return r
  } catch (e) {
    backupError = backupErrorKind(e)
    throw e
  } finally {
    sendToWindow(IPC.backupsChanged, undefined)
  }
}

/** Automatic backups (Settings → Security → Backup): checked now and every hour. */
function startAutoBackup(): void {
  const run = async () => {
    const s = vault.getSettings()
    if (!s.backupEnabled) return
    if (s.backupFrequency === 'launch') {
      if (launchBackupDone) return
      launchBackupDone = true
    }
    try {
      await trackBackup(() => vault.autoBackupIfDue(s.backupFrequency, s.backupKeep))
    } catch (e) {
      log.error('auto backup failed', e)
    }
  }
  void run()
  if (!backupTimer) backupTimer = setInterval(() => void run(), 60 * 60 * 1000)
}

/**
 * The tab bar shows every connected VPN, also one connected or disconnected by hand: checked
 * every 3 s while the window is in front, every 15 s while it is only visible, not at all while
 * it is hidden or minimized (and at once when it comes to the front).
 */
function startVpnWatch(): void {
  let ticks = 0
  setInterval(() => {
    ticks++
    if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return
    if (win.isFocused() || ticks % 5 === 0) void vpnCtl?.refresh()
  }, 3000)
}

/** The red/yellow/green buttons line up with the sidebar toolbar icons (its size and labels). */
function placeWindowButtons(s: Settings): void {
  if (!IS_MAC || !win || win.isDestroyed()) return
  win.setWindowButtonPosition(trafficLightPosition(s.toolbarSize, s.toolbarLabels))
}

function rebuildMenu(): void {
  buildMenu((cmd) => win?.webContents.send(IPC.menu, cmd))
}

/** Interface language from the settings: menu and main-process messages follow it. */
function applyLang(settings: Settings): void {
  if (setLang(settings.language)) rebuildMenu()
  // Items macOS adds itself (AutoFill, Dictation, Emoji) use the app's language from its
  // defaults; it is read at launch, so they switch after a restart.
  try {
    systemPreferences.setUserDefault('AppleLanguages', 'array', [settings.language === 'ru' ? 'ru' : 'en'])
  } catch {
    /* not macOS */
  }
}

/** Windows' window buttons over the tab bar: its background and text colours (styles.css --content). */
/** Windows: a dialog is open, so Windows' buttons are darkened with the rest of the window. */
let dialogOpen = false
/** Windows: the tab bar's colour from Settings → Theme (null — the standard one). */
let tabBarColor: string | null = null

function overlayColors(): { color: string; symbolColor: string; height: number } {
  return winTitleBarOverlay(nativeTheme.shouldUseDarkColors, dialogOpen, tabBarColor)
}

function applyTheme(settings: Settings): void {
  nativeTheme.themeSource = settings.theme
}

function createWindow(): void {
  const winState = loadWindowState()
  win = new BrowserWindow({
    ...initialSize(winState),
    minWidth: 760,
    minHeight: 480,
    show: false,
    // macOS: the toolbar and tabs go up into the title bar, beside the window buttons (moved to the
    // settings' toolbar size once the vault is open). Windows: the usual frame with its menu row.
    // Windows: no title bar and no menu row (like Chrome); Windows draws its own minimize / maximize
    // / close over the right end of the tab bar, and the menu opens from the ☰ button.
    ...(IS_MAC
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: trafficLightPosition('medium', false) }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: overlayColors() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })
  // A reloaded page has no dialog open: Windows' buttons take the tab bar's colour again.
  win.webContents.on('did-start-loading', () => {
    if (!dialogOpen || IS_MAC || !win || win.isDestroyed()) return
    dialogOpen = false
    win.setTitleBarOverlay(overlayColors())
  })
  win.on('enter-full-screen', () => win?.webContents.send(IPC.fullScreen, true))
  win.on('leave-full-screen', () => win?.webContents.send(IPC.fullScreen, false))

  ssh = new SshManager(
    (channel, payload) => {
      const p = payload as { sessionId?: string; status?: string; message?: string }
      if (channel === IPC.sshStatus && p.sessionId && p.status === 'error') p.message = declinedMessage(p.sessionId, p.message)
      sendToWindow(channel, payload)
      if (channel === IPC.sshStatus && p.sessionId) {
        if (p.status === 'error') log.warn(`ssh ${p.sessionId.slice(0, 8)} error:`, p.message ?? '')
        else if (p.status === 'ready' || p.status === 'closed') log.info(`ssh ${p.sessionId.slice(0, 8)} ${p.status}`)
        if (p.status === 'closed' || p.status === 'error') void vpnCtl?.release(p.sessionId)
      }
    },
    { data: IPC.sshData, status: IPC.sshStatus }
  )

  const wc = win.webContents
  const emit = (channel: string, payload: unknown) => {
    if (!wc.isDestroyed()) wc.send(channel, payload)
  }
  rdp = new RdpManager({
    size: (sessionId, w, h) => emit(IPC.rdpFrame, { sessionId, kind: 'size', w, h }),
    frame: (sessionId, tiles) =>
      emit(IPC.rdpFrame, {
        sessionId,
        kind: 'frame',
        tiles: tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, data: t.rgba }))
      }),
    status: (sessionId, status, message) => {
      if (status === 'error') message = declinedMessage(sessionId, message)
      if (status === 'closed' || status === 'error') trust?.cancel(sessionId)
      emit(IPC.rdpStatus, { sessionId, status, message })
      if (status === 'error') log.warn(`rdp ${sessionId.slice(0, 8)} error:\n${message ?? ''}`)
      else if (status !== 'connecting') log.info(`rdp ${sessionId.slice(0, 8)} ${status}`)
      if (status === 'ready') void clipSync?.sessionReady(sessionId)
      if (status === 'closed' || status === 'error') {
        releaseKeys(sessionId)
        clipSync?.sessionClosed(sessionId)
        transfers.end(sessionId)
        void vpnCtl?.release(sessionId)
      }
    },
    retrying: (sessionId) => vpnCtl?.retrying(sessionId),
    info: (sessionId, text) => emit(IPC.rdpInfo, { sessionId, text }),
    clipboard: (sessionId, text) => clipSync?.fromRemote(sessionId, text),
    cursor: (sessionId, c) => emit(IPC.rdpCursor, { sessionId, ...c }),
    files: (sessionId, list) => clipSync?.remoteFiles(sessionId, list),
    fileProgress: (sessionId, p) => clipSync?.progress(sessionId, p),
    filesDone: (sessionId, dir) => void clipSync?.downloaded(sessionId, dir),
    filesError: (sessionId, message) => clipSync?.failed(sessionId, message),
    image: (sessionId, format, data) => void clipSync?.remoteImage(sessionId, format, data),
    imageRequest: (sessionId, format) => clipSync?.imageRequest(sessionId, format),
    certificate: (sessionId, host, port, pem) => void checkRdpCertificate(sessionId, host, port, pem)
  })
  files = new FilesManager(
    {
      transfer: (e) => {
        transfers.files(e)
        emit(IPC.filesTransfer, e)
      },
      lost: (sessionId, message) => {
        transfers.end(sessionId)
        log.info(`files ${sessionId.slice(0, 8)} connection lost`, message ?? '')
        emit(IPC.filesStatus, { sessionId, status: 'closed', message })
        files?.close(sessionId)
        void vpnCtl?.release(sessionId)
      },
      openLocal,
      parallel: () => vault.getSettings().filesParallel
    },
    join(app.getPath('temp'), `${APP_NAME}-files`)
  )
  clipSync = new ClipboardSync(
    rdp,
    IS_MAC ? macClipboard : winClipboard,
    (e) => emit(IPC.rdpFiles, e),
    join(app.getPath('temp'), `${APP_NAME}-clipboard`),
    process.platform === 'darwin' ? (onChange, onFail) => new PasteboardWatch(onChange, onFail) : null,
    () => {
      const s = vault.getSettings()
      return { card: s.rdpTransferCard, autoDownloadMb: s.rdpAutoDownloadMb }
    },
    (e) => transfers.rdp(e)
  )

  trackWindowState(win, winState)
  win.on('focus', () => {
    clipSync?.windowFocused()
    void vpnCtl?.refresh()
  })
  win.once('ready-to-show', () => win?.show())
  // Closing the window ends every session (and quits): ask first when connections are open.
  win.on('close', (e) => {
    if (closeConfirmed || openSessions() === 0) return
    e.preventDefault()
    void confirmClose().then((ok) => {
      if (!ok) return
      closeConfirmed = true
      win?.close()
    })
  })
  wc.on('render-process-gone', (_e, d) => log.error('renderer gone:', d.reason, d.exitCode))
  wc.on('unresponsive', () => log.warn('window unresponsive'))

  // External links open in the browser, not inside the window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  win.on('closed', () => {
    clipSync?.stop()
    clipSync = null
    ssh?.closeAll()
    rdp?.closeAll()
    files?.closeAll()
    ssh = null
    rdp = null
    files = null
    win = null
  })
}

/** Connections that would be dropped by quitting. */
function openSessions(): number {
  return (ssh?.count ?? 0) + (rdp?.count ?? 0) + (files?.count ?? 0)
}

/** "Close N open connections?" — true when there are none or the user agrees. */
async function confirmClose(): Promise<boolean> {
  const n = openSessions()
  if (n === 0) return true
  const opts = {
    type: 'warning' as const,
    buttons: [T().main.quitButton, T().common.cancel],
    defaultId: 0,
    cancelId: 1,
    message: T().main.quitQuestion(n),
    detail: T().main.quitDetail
  }
  const r = win && !win.isDestroyed() ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
  return r.response === 0
}

/** Open a downloaded file: in its default app, or (edit) in the chosen editor / default text editor. */
function openLocal(path: string, edit: boolean): Promise<string | null> {
  if (edit && IS_MAC) {
    const editor = vault.getSettings().filesEditor
    const args = editor ? ['-a', editor, path] : ['-t', path]
    return new Promise((resolve) => execFile('/usr/bin/open', args, (err) => resolve(err ? err.message : null)))
  }
  const editor = edit ? vault.getSettings().filesEditor : ''
  if (editor && /\.exe$/i.test(editor)) {
    // Windows: the chosen editor (an .exe), left running on its own.
    return new Promise((resolve) => {
      const p = spawn(editor, [path], { detached: true, stdio: 'ignore' })
      p.once('error', (e) => resolve(e.message))
      p.once('spawn', () => {
        p.unref()
        resolve(null)
      })
    })
  }
  return shell.openPath(path).then((err) => err || null)
}

function registerFilesIpc(): void {
  ipcMain.handle(IPC.filesOpen, async (_e, req: FilesOpenRequest) => {
    const send = (status: string, message?: string) =>
      sendToWindow(IPC.filesStatus, { sessionId: req.sessionId, status, message })
    const fail = (error: string) => {
      log.warn(`files ${req.sessionId.slice(0, 8)} error:`, error)
      send('error', error)
      void vpnCtl?.release(req.sessionId)
      return { ok: false as const, error }
    }
    if (!files) return { ok: false, error: T().main.windowClosed }
    const node = vault.getNodes().find((n) => n.id === req.nodeId)
    if (!node || (node.kind !== 'ssh' && node.kind !== 'ftp')) return fail(T().main.connectionNotFound)
    send('connecting')
    let fresh = false
    const vpnName = resolveVpn(vault.getNodes(), node.id)
    if (vpnName && vpnCtl) {
      const v = await vpnCtl.ensure(vpnName, req.sessionId, node.host)
      if (v.error) return fail(v.error)
      fresh = v.fresh
    }
    const retry = { retry: fresh, onRetry: () => vpnCtl?.retrying(req.sessionId) }
    const username = req.username || node.username
    const sftp = node.kind === 'ssh' || node.encryption === 'sftp'
    if (!username && sftp) return fail(T().main.needUser)
    let password = req.password
    if (password === undefined && node.password) {
      try {
        password = vault.decrypt(node.password)
      } catch {
        return fail(T().main.decryptFailed)
      }
    }
    let backend: Backend
    const settings = vault.getSettings()
    try {
      const startDir = node.kind === 'ftp' ? node.startDir : undefined
      if (sftp) {
        const port = node.port || 22
        const check = checkOn(node.hostKeyCheck, settings.sshHostKeyCheck)
        backend = await connectSftp({
          host: node.host,
          port,
          username,
          password,
          startDir,
          verifyHost: check ? hostKeyChecker(req.sessionId, node.host, port) : undefined,
          ...retry
        })
      } else {
        const ftp = node as FtpNode
        const encryption = (ftp.encryption ?? 'explicit') as Exclude<FtpEncryption, 'sftp'>
        const port = ftp.port || 21
        const check = encryption !== 'none' && checkOn(ftp.certCheck, settings.ftpsCertCheck)
        backend = await connectFtp({
          host: node.host,
          port,
          username,
          password,
          encryption,
          startDir,
          verifyTls: check ? tlsChecker(req.sessionId, node.host, port) : undefined,
          ...retry
        })
      }
    } catch (e) {
      const message = (e as Error).message
      return fail(declinedMessage(req.sessionId, message) ?? message)
    }
    if (!files) {
      backend.close()
      return fail(T().main.windowClosed)
    }
    files.add(req.sessionId, backend)
    const home = await files.home(req.sessionId)
    if (!home.ok) return fail(home.error)
    log.info(`files ${req.sessionId.slice(0, 8)} ready (${sftp ? 'sftp' : 'ftp'} ${node.host}:${node.port})`)
    send('ready')
    return home
  })
  const no = { ok: false as const, error: 'session closed' }
  ipcMain.handle(IPC.filesList, (_e, id: string, path: string) => files?.list(id, path) ?? no)
  ipcMain.handle(IPC.filesMkdir, (_e, id: string, path: string) => files?.mkdir(id, path) ?? no)
  ipcMain.handle(IPC.filesRename, (_e, id: string, from: string, to: string) => files?.rename(id, from, to) ?? no)
  ipcMain.handle(IPC.filesRemove, (_e, id: string, items: { path: string; dir: boolean }[]) => files?.remove(id, items) ?? no)
  ipcMain.handle(IPC.filesChmod, (_e, id: string, path: string, mode: number) => files?.chmod(id, path, mode) ?? no)
  ipcMain.handle(IPC.filesDownload, async (_e, id: string, items: { path: string; entry: RemoteEntry }[]) => {
    if (!files?.has(id)) return no
    const s = vault.getSettings()
    let dest = app.getPath('downloads')
    if (s.filesDownloadMode === 'custom' && s.filesDownloadDir && existsSync(s.filesDownloadDir)) dest = s.filesDownloadDir
    if (s.filesDownloadMode === 'ask') {
      if (!win) return no
      const r = await dialog.showOpenDialog(win, { defaultPath: dest, properties: ['openDirectory', 'createDirectory'] })
      if (r.canceled || !r.filePaths[0]) return { ok: true, value: '' }
      dest = r.filePaths[0]
    }
    files.download(id, items, dest)
    return { ok: true, value: dest }
  })
  ipcMain.handle(IPC.filesUpload, async (_e, id: string, paths: string[], dir: string, decision?: 'replace' | 'skip') => {
    if (!files?.has(id)) return no
    const mode = decision ?? vault.getSettings().filesConflict
    let list = paths
    if (mode !== 'replace') {
      try {
        const clash = await files.existing(
          id,
          paths.map((p) => basename(p)),
          dir
        )
        if (clash.length && mode === 'ask') return { ok: true, value: { conflicts: clash } }
        list = paths.filter((p) => !clash.includes(basename(p)))
      } catch (e) {
        return { ok: false, error: (e as Error).message }
      }
    }
    files.upload(id, list, dir)
    return { ok: true, value: { conflicts: [] } }
  })
  ipcMain.handle(IPC.filesPickLocal, async () => {
    if (!win) return []
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'openDirectory', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle(IPC.appPickFolder, async () => {
    if (!win) return null
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
  ipcMain.handle(IPC.appPickApp, async () => {
    if (!win) return null
    const r = await dialog.showOpenDialog(win, {
      defaultPath: IS_MAC ? '/Applications' : process.env.ProgramFiles,
      properties: ['openFile'],
      filters: [{ name: 'Applications', extensions: [IS_MAC ? 'app' : 'exe'] }]
    })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
  ipcMain.handle(IPC.filesOpenFile, (_e, id: string, path: string, entry: RemoteEntry, edit: boolean) =>
    files ? files.openRemote(id, path, entry, edit) : no
  )
  ipcMain.on(IPC.filesCancel, (_e, id: string, transferId: string) => files?.cancel(id, transferId))
  ipcMain.on(IPC.filesClose, (_e, id: string) => {
    probes.get(id)?.abort()
    trust.cancel(id)
    declined.delete(id)
    files?.close(id)
    transfers.end(id)
    void vpnCtl?.release(id)
  })
  ipcMain.on(IPC.filesShow, (_e, path: string) => {
    if (typeof path === 'string' && path) shell.showItemInFolder(path)
  })
}

/** RDP with the certificate check on: the helper waits for this answer. */
async function checkRdpCertificate(sessionId: string, host: string, port: number, pem: string): Promise<void> {
  const chain = parseChain(pem)
  let ok = false
  try {
    if (chain.length) {
      ok = chainTrusted(chain, host) || (await trust.check(sessionId, 'rdp', host, port, describeCert(chain[0]!, host)))
    }
  } catch (e) {
    log.warn('certificate check failed:', (e as Error).message) // the helper still gets an answer
  }
  if (!ok) declined.add(sessionId)
  log.info(`rdp ${sessionId.slice(0, 8)} certificate ${ok ? 'accepted' : 'declined'}`)
  rdp?.certAnswer(sessionId, ok)
}

/** SSH / SFTP with the key check on. */
function hostKeyChecker(sessionId: string, host: string, port: number) {
  return async (key: Buffer): Promise<boolean> => {
    const ok = await trust.check(sessionId, 'ssh', host, port, describeSshKey(key))
    if (!ok) declined.add(sessionId)
    return ok
  }
}

/** FTPS with the certificate check on: before the password is sent. */
function tlsChecker(sessionId: string, host: string, port: number) {
  return async (sock: TLSSocket): Promise<void> => {
    if (sock.authorized) return // a trusted authority, and the name matches
    const cert = sock.getPeerX509Certificate()
    if (!cert || !(await trust.check(sessionId, 'ftps', host, port, describeCert(cert, host)))) {
      throw new Error(T().trust.declined)
    }
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.trustGet, (_e, kind: 'tls' | 'ssh', host: string, port: number) =>
    vault.status === 'unlocked' ? trust.get(kind, String(host), Number(port)) : null
  )
  ipcMain.handle(IPC.trustForget, (_e, kind: 'tls' | 'ssh', host: string, port: number) =>
    trust.forget(kind, String(host), Number(port))
  )
  ipcMain.on(IPC.trustAnswer, (_e, sessionId: string, accept: boolean, remember: boolean) =>
    trust.answer(sessionId, !!accept, !!remember)
  )

  ipcMain.handle(IPC.appInfo, () => ({
    version: displayVersion(app.getVersion()),
    name: IS_MAC ? APP_NAME : `${APP_NAME} for Windows`,
    repoUrl: REPO_URL
  }))
  ipcMain.handle(IPC.accent, () => accentHex())
  ipcMain.handle(IPC.openExternal, (_e, url: string) => {
    // Web links only (GitHub, docs, links clicked in a terminal): never file: or app schemes.
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) return shell.openExternal(url)
  })
  ipcMain.handle(IPC.showVault, () => shell.showItemInFolder(vault.path))
  ipcMain.handle(IPC.backupsList, async () => ({ dir: vaultPaths().backupDir, items: await vault.listBackups() }))
  ipcMain.handle(IPC.backupsNow, async () => {
    await trackBackup(() => vault.backup('manual', vault.getSettings().backupKeep))
  })
  ipcMain.handle(IPC.backupsStatus, async (): Promise<BackupStatus> => {
    const last = (await vault.listBackups()).find((b) => b.kind === 'auto' || b.kind === 'manual')
    return { enabled: vault.getSettings().backupEnabled, last: last?.time ?? null, error: backupError }
  })
  ipcMain.handle(IPC.backupsRestore, async (_e, name: string) => {
    try {
      await vault.restoreBackup(name)
      sendToWindow(IPC.backupsChanged, undefined)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  })
  ipcMain.handle(IPC.backupsShow, async () => {
    const dir = vaultPaths().backupDir
    await mkdir(dir, { recursive: true })
    await shell.openPath(dir)
  })
  ipcMain.handle(IPC.copyText, (_e, text: string) => clipboard.writeText(String(text ?? '')))
  ipcMain.handle(IPC.vaultReveal, (_e, secret: Secret) => {
    try {
      return vault.decrypt(secret)
    } catch {
      return null
    }
  })
  // Copy a password: hidden from clipboard history apps, offered only to the RDP session of the
  // active tab (not to every open server), cleared after a minute.
  ipcMain.handle(IPC.vaultCopyPassword, async (_e, nodeId: string, sessionId?: string) => {
    const node = vault.getNodes().find((n) => n.id === nodeId)
    if (!node || node.kind === 'folder') return { ok: false, error: 'not a connection' }
    if (!node.password) return { ok: false, error: 'no password' }
    let pw: string
    try {
      pw = vault.decrypt(node.password)
    } catch {
      return { ok: false, error: 'decrypt failed' }
    }
    clipSync?.restrictSecret(pw, typeof sessionId === 'string' ? sessionId : null)
    await copySecret(pw, () => clipSync?.secretCleared(pw))
    return { ok: true }
  })

  ipcMain.handle(IPC.vaultOpen, async (): Promise<VaultInfo> => {
    try {
      const status = await vault.open()
      applyTheme(vault.getSettings())
      placeWindowButtons(vault.getSettings())
      if (status !== 'locked') applyLang(vault.getSettings())
      startAutoBackup()
      return { status, hasMasterPassword: vault.hasMasterPassword, path: vault.path }
    } catch (e) {
      return { status: 'locked', hasMasterPassword: false, path: vault.path, error: (e as Error).message }
    }
  })
  ipcMain.handle(IPC.vaultUnlock, async (_e, password: string) => {
    try {
      await vault.unlock(password)
      applyLang(vault.getSettings())
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof WrongPasswordError ? T().main.wrongPassword : (e as Error).message }
    }
  })
  ipcMain.handle(IPC.vaultState, () => ({ nodes: vault.getNodes(), settings: vault.getSettings() }))
  const saved = async (run: () => Promise<void>): Promise<SaveResult> => {
    try {
      await run()
      return { ok: true }
    } catch (e) {
      log.error('save failed', e)
      return { ok: false, error: backupErrorKind(e), message: (e as Error).message }
    }
  }
  ipcMain.handle(IPC.vaultSaveNodes, (_e, nodes: TreeNode[]) => saved(() => vault.save(nodes)))
  ipcMain.handle(IPC.vaultSaveSettings, (_e, settings: Settings) =>
    saved(async () => {
      applyTheme(settings)
      placeWindowButtons(settings)
      applyLang(settings)
      await vault.saveSettings(settings)
      transfers.refresh()
    })
  )
  ipcMain.handle(IPC.vaultEncrypt, (_e, plaintext: string) => vault.encrypt(plaintext))
  ipcMain.handle(IPC.vaultEnableMaster, (_e, password: string) => vault.enableMasterPassword(password))
  ipcMain.handle(IPC.vaultDisableMaster, (_e, current: string) => vault.disableMasterPassword(current))
  ipcMain.handle(IPC.vaultChangeMaster, (_e, current: string, password: string) =>
    vault.changeMasterPassword(current, password)
  )
  ipcMain.handle(IPC.updatesCheck, () => checkForUpdates(app.getVersion()))
  ipcMain.handle(IPC.rdmPick, () => pickRdm(win))
  ipcMain.handle(IPC.rdmImport, (_e, token: string, target: string | null, checked: string[] | null) =>
    importPicked(vault, token, target, checked)
  )
  ipcMain.handle(IPC.rdmExport, (_e, folderIds: string[] | null, name?: string) => exportRdmFile(vault, win, folderIds, name))
  ipcMain.handle(IPC.rdmUnlockShare, (_e, token: string, password: string) => unlockShare(token, password))
  ipcMain.handle(IPC.rdmExportShare, (_e, folderIds: string[] | null, password: string, name?: string) =>
    exportShareFile(vault, win, folderIds, password, name)
  )

  ipcMain.handle(IPC.sshOpen, async (_e, req: SshOpenRequest) => {
    if (!ssh) return { ok: false, error: T().main.windowClosed }
    const node = vault.getNodes().find((n) => n.id === req.nodeId)
    if (!node || node.kind !== 'ssh') return { ok: false, error: T().main.connectionNotFound }
    log.info(`ssh ${req.sessionId.slice(0, 8)} open ${node.host}:${node.port || 22}`)
    let fresh = false
    const vpnName = resolveVpn(vault.getNodes(), node.id)
    if (vpnName && vpnCtl) {
      const v = await vpnCtl.ensure(vpnName, req.sessionId, node.host)
      if (v.error) return { ok: false, error: v.error }
      fresh = v.fresh
    }
    if (!ssh) return { ok: false, error: T().main.windowClosed }
    const username = req.username || node.username
    if (!username) return { ok: false, error: T().main.needUser }
    let password = req.password
    if (password === undefined && node.password) {
      try {
        password = vault.decrypt(node.password)
      } catch {
        return { ok: false, error: T().main.decryptFailed }
      }
    }
    const sshPort = node.port || 22
    ssh.open({
      sessionId: req.sessionId,
      host: node.host,
      port: sshPort,
      username,
      password,
      verifyHost: checkOn(node.hostKeyCheck, vault.getSettings().sshHostKeyCheck)
        ? hostKeyChecker(req.sessionId, node.host, sshPort)
        : undefined,
      cols: req.cols,
      rows: req.rows,
      cwd: typeof req.cwd === 'string' ? req.cwd : undefined,
      retry: fresh,
      onRetry: () => vpnCtl?.retrying(req.sessionId)
    })
    return { ok: true }
  })
  registerFilesIpc()
  ipcMain.handle(IPC.netProbe, async (_e, sessionId: string, nodeId: string) => {
    const node = vault.getNodes().find((n) => n.id === nodeId)
    if (!node || node.kind === 'folder') return { ok: false, error: T().main.connectionNotFound }
    const id = sessionId.slice(0, 8)
    const abort = new AbortController()
    probes.set(sessionId, abort)
    try {
      let fresh = false
      const vpnName = resolveVpn(vault.getNodes(), node.id)
      if (vpnName && vpnCtl) {
        const v = await vpnCtl.ensure(vpnName, sessionId, node.host)
        if (v.error) {
          void vpnCtl.release(sessionId)
          return { ok: false, error: v.error }
        }
        fresh = v.fresh
      }
      if (abort.signal.aborted) return { ok: false, error: T().vpn.canceled }
      const port = serverPort(node)
      const error = await probeServer(node.host, port, {
        retry: fresh,
        onRetry: () => vpnCtl?.retrying(sessionId),
        signal: abort.signal
      })
      if (error) {
        log.warn(`probe ${id} ${node.host}:${port}: ${error}`)
        void vpnCtl?.release(sessionId)
        return { ok: false, error }
      }
      log.info(`probe ${id} ${node.host}:${port}: answers, asking for the login`)
      return { ok: true }
    } finally {
      probes.delete(sessionId)
    }
  })
  ipcMain.on(IPC.sshInput, (_e, sessionId: string, data: string) => ssh?.write(sessionId, data))
  ipcMain.on(IPC.sshResize, (_e, sessionId: string, cols: number, rows: number) => ssh?.resize(sessionId, cols, rows))
  ipcMain.on(IPC.sshClose, (_e, sessionId: string) => {
    probes.get(sessionId)?.abort()
    trust.cancel(sessionId)
    declined.delete(sessionId)
    if (ssh?.close(sessionId)) log.info(`ssh ${sessionId.slice(0, 8)} closed`)
    void vpnCtl?.release(sessionId)
  })

  ipcMain.handle(IPC.rdpOpen, async (_e, req: RdpOpenRequest) => {
    if (!rdp) return { ok: false, error: T().main.windowClosed }
    const node = vault.getNodes().find((n) => n.id === req.nodeId)
    if (!node || node.kind !== 'rdp') return { ok: false, error: T().main.connectionNotFound }
    log.info(`rdp ${req.sessionId.slice(0, 8)} open ${node.host}:${node.port || 3389}`)
    let fresh = false
    const vpnName = resolveVpn(vault.getNodes(), node.id)
    if (vpnName && vpnCtl) {
      const v = await vpnCtl.ensure(vpnName, req.sessionId, node.host)
      if (v.error) return { ok: false, error: v.error }
      fresh = v.fresh
    }
    if (!rdp) return { ok: false, error: T().main.windowClosed }
    let username = req.username || node.username
    if (!username) return { ok: false, error: T().main.needUser }
    // Domain from the connect prompt, else the saved one; DOMAIN\user in the username wins.
    let domain = req.domain ?? (node.domain || '')
    if (username.includes('\\')) {
      const i = username.indexOf('\\')
      domain = username.slice(0, i)
      username = username.slice(i + 1)
    }
    let password = req.password
    if (password === undefined && node.password) {
      try {
        password = vault.decrypt(node.password)
      } catch {
        return { ok: false, error: T().main.decryptFailed }
      }
    }
    const settings = vault.getSettings()
    const gfx = resolveGfx(vault.getNodes(), node.id, settings).value
    rdp.open({
      sessionId: req.sessionId,
      host: node.host,
      port: node.port || 3389,
      username,
      domain,
      password,
      width: req.width,
      height: req.height,
      // Windows scale comes from the view (it depends on the window and the display); the rest
      // from the connection and global settings.
      options: helperOptions(gfx, resolvePerf(node, settings), {
        desktopScale: req.desktopScale,
        deviceScale: req.deviceScale,
        display: resolveRdp(node, settings),
        retry: fresh
      })
    })
    clipSync?.start()
    return { ok: true }
  })
  ipcMain.on(IPC.rdpMouse, (_e, id: string, flags: number, x: number, y: number) => rdp?.mouse(id, flags, x, y))
  ipcMain.on(IPC.rdpKey, (_e, id: string, flags: number, code: number) => rdp?.key(id, flags, code))
  ipcMain.on(IPC.rdpUnicode, (_e, id: string, flags: number, code: number) => rdp?.unicode(id, flags, code))
  ipcMain.on(IPC.rdpSyncLocks, (_e, id: string, caps: boolean) => rdp?.syncLocks(id, !!caps))
  ipcMain.on(IPC.rdpXmouse, (_e, id: string, flags: number, x: number, y: number) => rdp?.xmouse(id, flags, x, y))
  ipcMain.on(IPC.rdpWheel, (_e, id: string, delta: number, horizontal: boolean) => rdp?.wheel(id, delta, horizontal))
  ipcMain.on(IPC.rdpResize, (_e, id: string, w: number, h: number, dsf?: number, devsf?: number) =>
    rdp?.resize(id, w, h, dsf, devsf)
  )
  // While an RDP view is focused, app menu shortcuts are ignored so ⌘-combinations reach the server.
  // Only a connected session takes them: a tab that is connecting or has ended keeps the menu's
  // shortcuts (the view says again once it is ready).
  ipcMain.on(IPC.rdpFocus, (e, sessionId: string, focused: boolean) => {
    if (typeof sessionId !== 'string') return
    if (focused && rdp?.isReady(sessionId)) setKeyOwner(e.sender, { sessionId })
    else releaseKeys(sessionId)
  })
  // Focus moved to an ordinary control (a field, a dialog, the tree).
  ipcMain.on(IPC.keysToMenu, () => releaseKeys(null))
  ipcMain.on(IPC.tabBarColor, (_e, color: unknown) => {
    tabBarColor = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : null
    if (!IS_MAC && win && !win.isDestroyed()) win.setTitleBarOverlay(overlayColors())
  })
  ipcMain.on(IPC.dialogShown, (_e, open: boolean) => {
    dialogOpen = !!open
    if (!IS_MAC && win && !win.isDestroyed()) win.setTitleBarOverlay(overlayColors())
  })
  ipcMain.on(IPC.popupMenu, (_e, x: number, y: number) => {
    if (!win || win.isDestroyed()) return
    ;(popupMenu() ?? Menu.getApplicationMenu())?.popup({ window: win, x: Math.round(x), y: Math.round(y) })
  })
  ipcMain.handle(IPC.menuEntries, () => popupMenuEntries())
  ipcMain.on(IPC.menuClick, (_e, id: unknown) => {
    if (win && !win.isDestroyed() && typeof id === 'string') clickPopupItem(id, win)
  })
  ipcMain.on(IPC.rdpClose, (_e, id: string) => {
    probes.get(id)?.abort()
    trust.cancel(id)
    declined.delete(id)
    releaseKeys(id)
    rdp?.close(id)
    clipSync?.sessionClosed(id)
    void vpnCtl?.release(id)
  })
  ipcMain.on(IPC.rdpFilesDownload, (_e, id: string) => clipSync?.download(id))
  ipcMain.on(IPC.rdpFilesDismiss, (_e, id: string) => clipSync?.dismiss(id))
  ipcMain.handle(IPC.vpnList, () => listVpns())
  ipcMain.handle(IPC.vpnDisconnect, (_e, name: string) => vpnCtl?.disconnect(name))
  ipcMain.handle(IPC.vpnRefresh, () => vpnCtl?.refresh(true))
}

process.on('uncaughtException', (e) => log.error('uncaught exception', e))
process.on('unhandledRejection', (e) => log.error('unhandled rejection', e))

app.whenReady().then(async () => {
  await log.init(app.getPath('logs')).catch(() => undefined)
  log.info(
    `Orkestro ${app.getVersion()} start, macOS ${process.getSystemVersion?.() ?? osRelease()} ${process.arch}, Electron ${process.versions.electron}`
  )
  log.info(`chromium switches: disable-features=${app.commandLine.getSwitchValue('disable-features')}`)
  vault = new VaultStore(vaultPaths())
  trust = new Trust(vault, (sessionId, request) => sendToWindow(IPC.trustAsk, { sessionId, request }))
  // Back up the vault before the first launch of a new version.
  try {
    await vault.backupIfNewVersion(app.getVersion())
  } catch (e) {
    log.error('backup before the new version failed', e)
  }

  vpnCtl = new VpnController(
    {
      step: (sessionId, step) => sendToWindow(IPC.vpnStep, { sessionId, step }),
      active: (names) => sendToWindow(IPC.vpnActive, names),
      dropped: (name, ids) => {
        for (const id of ids) endForVpn(id, name)
      }
    },
    () => vault.getSettings(),
    () => win,
    () => {
      try {
        return companyVpns(vault.getNodes())
      } catch {
        return new Set<string>() // locked
      }
    }
  )
  startVpnWatch()
  registerIpc()
  loadLang(app.getPath('userData'))
  rebuildMenu()
  createWindow()

  // Windows: the window buttons follow the light / dark theme.
  nativeTheme.on('updated', () => {
    if (!IS_MAC && win && !win.isDestroyed()) win.setTitleBarOverlay(overlayColors())
  })
  if (IS_MAC) {
    systemPreferences.subscribeNotification('AppleColorPreferencesChangedNotification', () => {
      win?.webContents.send(IPC.accentChanged, accentHex())
    })
  } else {
    systemPreferences.on('accent-color-changed', () => win?.webContents.send(IPC.accentChanged, accentHex()))
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})

// Before quitting: ask when connections are open, then disconnect the VPNs Orkestro looks after
// (started by it or used by its sessions; if enabled).
app.on('before-quit', (e) => {
  if (quitting) return
  e.preventDefault()
  void (async () => {
    if (!closeConfirmed && !(await confirmClose())) return
    closeConfirmed = true
    quitting = true
    log.info('quit')
    await vpnCtl?.quit().catch(() => undefined)
    await log.flush()
    app.quit()
  })()
})
