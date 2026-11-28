import { app, BrowserWindow, ipcMain, shell, systemPreferences, nativeTheme, clipboard } from 'electron'
import { join } from 'node:path'
import { IPC, REPO_URL, type VaultInfo } from '@shared/ipc'
import type { Settings, TreeNode } from '@shared/model'
import { VaultStore, WrongPasswordError } from './vault/store'
import { checkForUpdates, displayVersion } from './updates'
import { buildMenu } from './menu'
import { loadWindowState, initialSize, trackWindowState } from './windowState'
import { importRdm, exportRdmFile } from './rdm/service'
import { makeSshManager, type SshManager } from './ssh/manager'
import { RdpManager } from './rdp/manager'
import type { SshOpenRequest, RdpOpenRequest } from '@shared/ipc'

// macOS не должен спрашивать пароль связки ключей при запуске: Chromium работает с mock keychain.
app.commandLine.appendSwitch('use-mock-keychain')
// Без поиска устройств в локальной сети — иначе macOS при старте спрашивает про локальную сеть.
app.commandLine.appendSwitch('disable-features', 'MediaRouter,DialMediaRouteProvider,GlobalMediaControls')

app.setName('Orkestro')

let win: BrowserWindow | null = null
let vault: VaultStore
let ssh: SshManager | null = null
let rdp: RdpManager | null = null

function vaultPaths() {
  const docs = join(app.getPath('documents'), 'Orkestro')
  const support = app.getPath('userData') // ~/Library/Application Support/Orkestro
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
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 12 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  ssh = makeSshManager(win.webContents, { data: IPC.sshData, status: IPC.sshStatus })

  const wc = win.webContents
  const emit = (channel: string, payload: unknown) => {
    if (!wc.isDestroyed()) wc.send(channel, payload)
  }
  rdp = new RdpManager({
    size: (sessionId, w, h) => emit(IPC.rdpFrame, { sessionId, kind: 'size', w, h }),
    tile: (sessionId, x, y, w, h, bgra) => emit(IPC.rdpFrame, { sessionId, kind: 'tile', x, y, w, h, data: bgra }),
    status: (sessionId, status, message) => emit(IPC.rdpStatus, { sessionId, status, message })
  })

  trackWindowState(win, winState)
  win.once('ready-to-show', () => win?.show())

  // Внешние ссылки — в браузере, не внутри окна.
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
    ssh?.closeAll()
    rdp?.closeAll()
    ssh = null
    rdp = null
    win = null
  })
}

function registerIpc(): void {
  ipcMain.handle(IPC.appInfo, () => ({
    version: displayVersion(app.getVersion()),
    name: 'Orkestro',
    repoUrl: REPO_URL
  }))
  ipcMain.handle(IPC.accent, () => accentHex())
  ipcMain.handle(IPC.openExternal, (_e, url: string) => {
    // Только https-ссылки (GitHub, документация).
    if (typeof url === 'string' && url.startsWith('https://')) return shell.openExternal(url)
  })
  ipcMain.handle(IPC.showVault, () => shell.showItemInFolder(vault.path))
  ipcMain.handle(IPC.copyText, (_e, text: string) => clipboard.writeText(String(text ?? '')))
  ipcMain.handle(IPC.vaultCopyPassword, (_e, nodeId: string) => {
    const node = vault.getNodes().find((n) => n.id === nodeId)
    if (!node || node.kind === 'folder') return { ok: false, error: 'not a connection' }
    if (!node.password) return { ok: false, error: 'no password' }
    try {
      clipboard.writeText(vault.decrypt(node.password))
      return { ok: true }
    } catch {
      return { ok: false, error: 'decrypt failed' }
    }
  })

  ipcMain.handle(IPC.vaultOpen, async (): Promise<VaultInfo> => {
    try {
      const status = await vault.open()
      applyTheme(vault.getSettings())
      return { status, hasMasterPassword: vault.hasMasterPassword, path: vault.path }
    } catch (e) {
      return { status: 'locked', hasMasterPassword: false, path: vault.path, error: (e as Error).message }
    }
  })
  ipcMain.handle(IPC.vaultUnlock, async (_e, password: string) => {
    try {
      await vault.unlock(password)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof WrongPasswordError ? 'Неверный пароль' : (e as Error).message }
    }
  })
  ipcMain.handle(IPC.vaultState, () => ({ nodes: vault.getNodes(), settings: vault.getSettings() }))
  ipcMain.handle(IPC.vaultSaveNodes, (_e, nodes: TreeNode[]) => vault.save(nodes))
  ipcMain.handle(IPC.vaultSaveSettings, async (_e, settings: Settings) => {
    await vault.saveSettings(settings)
    applyTheme(settings)
  })
  ipcMain.handle(IPC.vaultEncrypt, (_e, plaintext: string) => vault.encrypt(plaintext))
  ipcMain.handle(IPC.vaultEnableMaster, (_e, password: string) => vault.enableMasterPassword(password))
  ipcMain.handle(IPC.vaultDisableMaster, () => vault.disableMasterPassword())
  ipcMain.handle(IPC.updatesCheck, () => checkForUpdates(app.getVersion()))
  ipcMain.handle(IPC.rdmImport, () => importRdm(vault, win))
  ipcMain.handle(IPC.rdmExport, () => exportRdmFile(vault, win))

  ipcMain.handle(IPC.sshOpen, (_e, req: SshOpenRequest) => {
    if (!ssh) return { ok: false, error: 'окно закрыто' }
    const node = vault.getNodes().find((n) => n.id === req.nodeId)
    if (!node || node.kind !== 'ssh') return { ok: false, error: 'подключение не найдено' }
    const username = req.username || node.username
    if (!username) return { ok: false, error: 'нужен пользователь' }
    let password = req.password
    if (password === undefined && node.password) {
      try {
        password = vault.decrypt(node.password)
      } catch {
        return { ok: false, error: 'не удалось расшифровать пароль' }
      }
    }
    ssh.open({
      sessionId: req.sessionId,
      host: node.host,
      port: node.port || 22,
      username,
      password,
      cols: req.cols,
      rows: req.rows
    })
    return { ok: true }
  })
  ipcMain.on(IPC.sshInput, (_e, sessionId: string, data: string) => ssh?.write(sessionId, data))
  ipcMain.on(IPC.sshResize, (_e, sessionId: string, cols: number, rows: number) => ssh?.resize(sessionId, cols, rows))
  ipcMain.on(IPC.sshClose, (_e, sessionId: string) => ssh?.close(sessionId))

  ipcMain.handle(IPC.rdpOpen, (_e, req: RdpOpenRequest) => {
    if (!rdp) return { ok: false, error: 'окно закрыто' }
    const node = vault.getNodes().find((n) => n.id === req.nodeId)
    if (!node || node.kind !== 'rdp') return { ok: false, error: 'подключение не найдено' }
    let username = req.username || node.username
    if (!username) return { ok: false, error: 'нужен пользователь' }
    // DOMAIN\user: если поле «Домен» пустое — делим на домен и пользователя.
    let domain = node.domain || ''
    if (!domain && username.includes('\\')) {
      const i = username.indexOf('\\')
      domain = username.slice(0, i)
      username = username.slice(i + 1)
    }
    let password = req.password
    if (password === undefined && node.password) {
      try {
        password = vault.decrypt(node.password)
      } catch {
        return { ok: false, error: 'не удалось расшифровать пароль' }
      }
    }
    rdp.open({
      sessionId: req.sessionId,
      host: node.host,
      port: node.port || 3389,
      username,
      domain,
      password,
      width: req.width,
      height: req.height
    })
    return { ok: true }
  })
  ipcMain.on(IPC.rdpMouse, (_e, id: string, flags: number, x: number, y: number) => rdp?.mouse(id, flags, x, y))
  ipcMain.on(IPC.rdpKey, (_e, id: string, flags: number, code: number) => rdp?.key(id, flags, code))
  ipcMain.on(IPC.rdpUnicode, (_e, id: string, flags: number, code: number) => rdp?.unicode(id, flags, code))
  ipcMain.on(IPC.rdpWheel, (_e, id: string, delta: number) => rdp?.wheel(id, delta))
  ipcMain.on(IPC.rdpClose, (_e, id: string) => rdp?.close(id))
}

app.whenReady().then(async () => {
  vault = new VaultStore(vaultPaths())
  // Копия хранилища перед первым запуском новой версии.
  try {
    await vault.backupIfNewVersion(app.getVersion())
  } catch (e) {
    console.error('backup failed', e)
  }

  registerIpc()
  buildMenu((cmd) => win?.webContents.send(IPC.menu, cmd))
  createWindow()

  systemPreferences.subscribeNotification('AppleColorPreferencesChangedNotification', () => {
    win?.webContents.send(IPC.accentChanged, accentHex())
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})
