import { app, BrowserWindow, ipcMain, shell, systemPreferences, nativeTheme } from 'electron'
import { join } from 'node:path'
import { IPC, REPO_URL, type VaultInfo } from '@shared/ipc'
import type { Settings, TreeNode } from '@shared/model'
import { VaultStore, WrongPasswordError } from './vault/store'
import { checkForUpdates, displayVersion } from './updates'
import { buildMenu } from './menu'
import { importRdm, exportRdmFile } from './rdm/service'

// macOS не должен спрашивать пароль связки ключей при запуске: Chromium работает с mock keychain.
app.commandLine.appendSwitch('use-mock-keychain')
// Без поиска устройств в локальной сети — иначе macOS при старте спрашивает про локальную сеть.
app.commandLine.appendSwitch('disable-features', 'MediaRouter,DialMediaRouteProvider,GlobalMediaControls')

app.setName('Orkestro')

let win: BrowserWindow | null = null
let vault: VaultStore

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
  win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 760,
    minHeight: 480,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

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
