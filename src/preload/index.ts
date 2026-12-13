import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type OrkestroApi, type MenuCommand } from '@shared/ipc'

function on<T>(channel: string, cb: (v: T) => void): () => void {
  const handler = (_e: unknown, v: T) => cb(v)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: OrkestroApi = {
  app: {
    info: () => ipcRenderer.invoke(IPC.appInfo),
    accentColor: () => ipcRenderer.invoke(IPC.accent),
    openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
    showVaultInFinder: () => ipcRenderer.invoke(IPC.showVault),
    copyText: (text) => ipcRenderer.invoke(IPC.copyText, text),
    onMenu: (cb) => on<MenuCommand>(IPC.menu, cb),
    onAccentChange: (cb) => on<string>(IPC.accentChanged, cb),
    onFullScreen: (cb) => on<boolean>(IPC.fullScreen, cb),
    pickApp: () => ipcRenderer.invoke(IPC.appPickApp),
    pickFolder: () => ipcRenderer.invoke(IPC.appPickFolder),
    keysToMenu: () => ipcRenderer.send(IPC.keysToMenu),
    popupMenu: (x, y) => ipcRenderer.send(IPC.popupMenu, x, y),
    menuEntries: () => ipcRenderer.invoke(IPC.menuEntries),
    menuClick: (id) => ipcRenderer.send(IPC.menuClick, id),
    dialogShown: (open) => ipcRenderer.send(IPC.dialogShown, open),
    tabBarColor: (color) => ipcRenderer.send(IPC.tabBarColor, color)
  },
  vault: {
    open: () => ipcRenderer.invoke(IPC.vaultOpen),
    unlock: (pw) => ipcRenderer.invoke(IPC.vaultUnlock, pw),
    state: () => ipcRenderer.invoke(IPC.vaultState),
    saveNodes: (nodes) => ipcRenderer.invoke(IPC.vaultSaveNodes, nodes),
    saveSettings: (s) => ipcRenderer.invoke(IPC.vaultSaveSettings, s),
    encrypt: (pt) => ipcRenderer.invoke(IPC.vaultEncrypt, pt),
    copyPassword: (nodeId, sessionId) => ipcRenderer.invoke(IPC.vaultCopyPassword, nodeId, sessionId),
    reveal: (secret) => ipcRenderer.invoke(IPC.vaultReveal, secret),
    enableMasterPassword: (pw) => ipcRenderer.invoke(IPC.vaultEnableMaster, pw),
    disableMasterPassword: (current) => ipcRenderer.invoke(IPC.vaultDisableMaster, current),
    changeMasterPassword: (current, pw) => ipcRenderer.invoke(IPC.vaultChangeMaster, current, pw)
  },
  updates: {
    check: () => ipcRenderer.invoke(IPC.updatesCheck)
  },
  rdm: {
    pick: () => ipcRenderer.invoke(IPC.rdmPick),
    import: (token, target, checked) => ipcRenderer.invoke(IPC.rdmImport, token, target, checked),
    export: (folderIds, name) => ipcRenderer.invoke(IPC.rdmExport, folderIds, name),
    unlockShare: (token, password) => ipcRenderer.invoke(IPC.rdmUnlockShare, token, password),
    exportShare: (folderIds, password, name) => ipcRenderer.invoke(IPC.rdmExportShare, folderIds, password, name)
  },
  ssh: {
    open: (req) => ipcRenderer.invoke(IPC.sshOpen, req),
    input: (sessionId, data) => ipcRenderer.send(IPC.sshInput, sessionId, data),
    resize: (sessionId, cols, rows) => ipcRenderer.send(IPC.sshResize, sessionId, cols, rows),
    close: (sessionId) => ipcRenderer.send(IPC.sshClose, sessionId),
    onData: (cb) => on(IPC.sshData, cb),
    onStatus: (cb) => on(IPC.sshStatus, cb)
  },
  net: {
    probe: (sessionId, nodeId) => ipcRenderer.invoke(IPC.netProbe, sessionId, nodeId)
  },
  trust: {
    get: (kind, host, port) => ipcRenderer.invoke(IPC.trustGet, kind, host, port),
    forget: (kind, host, port) => ipcRenderer.invoke(IPC.trustForget, kind, host, port),
    answer: (sessionId, accept, remember) => ipcRenderer.send(IPC.trustAnswer, sessionId, accept, remember),
    onAsk: (cb) => on(IPC.trustAsk, cb)
  },
  files: {
    open: (req) => ipcRenderer.invoke(IPC.filesOpen, req),
    list: (id, path) => ipcRenderer.invoke(IPC.filesList, id, path),
    mkdir: (id, path) => ipcRenderer.invoke(IPC.filesMkdir, id, path),
    rename: (id, from, to) => ipcRenderer.invoke(IPC.filesRename, id, from, to),
    remove: (id, items) => ipcRenderer.invoke(IPC.filesRemove, id, items),
    chmod: (id, path, mode) => ipcRenderer.invoke(IPC.filesChmod, id, path, mode),
    download: (id, items) => ipcRenderer.invoke(IPC.filesDownload, id, items),
    upload: (id, paths, dir, decision) => ipcRenderer.invoke(IPC.filesUpload, id, paths, dir, decision),
    pickLocal: () => ipcRenderer.invoke(IPC.filesPickLocal),
    openFile: (id, path, entry, edit) => ipcRenderer.invoke(IPC.filesOpenFile, id, path, entry, edit),
    cancel: (id, transferId) => ipcRenderer.send(IPC.filesCancel, id, transferId),
    close: (id) => ipcRenderer.send(IPC.filesClose, id),
    showInFinder: (path) => ipcRenderer.send(IPC.filesShow, path),
    pathForFile: (file) => webUtils.getPathForFile(file),
    onTransfer: (cb) => on(IPC.filesTransfer, cb),
    onStatus: (cb) => on(IPC.filesStatus, cb)
  },
  vpn: {
    list: () => ipcRenderer.invoke(IPC.vpnList),
    disconnect: (name) => ipcRenderer.invoke(IPC.vpnDisconnect, name),
    refresh: () => ipcRenderer.invoke(IPC.vpnRefresh),
    onStep: (cb) => on(IPC.vpnStep, cb),
    onActive: (cb) => on(IPC.vpnActive, cb)
  },
  backups: {
    list: () => ipcRenderer.invoke(IPC.backupsList),
    now: () => ipcRenderer.invoke(IPC.backupsNow),
    restore: (name) => ipcRenderer.invoke(IPC.backupsRestore, name),
    showInFinder: () => ipcRenderer.invoke(IPC.backupsShow),
    status: () => ipcRenderer.invoke(IPC.backupsStatus),
    onChanged: (cb) => on<void>(IPC.backupsChanged, cb)
  },
  rdp: {
    open: (req) => ipcRenderer.invoke(IPC.rdpOpen, req),
    mouse: (sessionId, flags, x, y) => ipcRenderer.send(IPC.rdpMouse, sessionId, flags, x, y),
    key: (sessionId, flags, code) => ipcRenderer.send(IPC.rdpKey, sessionId, flags, code),
    unicode: (sessionId, flags, code) => ipcRenderer.send(IPC.rdpUnicode, sessionId, flags, code),
    syncLocks: (sessionId, caps) => ipcRenderer.send(IPC.rdpSyncLocks, sessionId, caps),
    xmouse: (sessionId, flags, x, y) => ipcRenderer.send(IPC.rdpXmouse, sessionId, flags, x, y),
    wheel: (sessionId, delta, horizontal) => ipcRenderer.send(IPC.rdpWheel, sessionId, delta, horizontal),
    resize: (sessionId, width, height, desktopScale, deviceScale) =>
      ipcRenderer.send(IPC.rdpResize, sessionId, width, height, desktopScale, deviceScale),
    focus: (sessionId, focused) => ipcRenderer.send(IPC.rdpFocus, sessionId, focused),
    close: (sessionId) => ipcRenderer.send(IPC.rdpClose, sessionId),
    onFrame: (cb) => on(IPC.rdpFrame, cb),
    onStatus: (cb) => on(IPC.rdpStatus, cb),
    onInfo: (cb) => on(IPC.rdpInfo, cb),
    onCursor: (cb) => on(IPC.rdpCursor, cb),
    filesDownload: (sessionId) => ipcRenderer.send(IPC.rdpFilesDownload, sessionId),
    filesDismiss: (sessionId) => ipcRenderer.send(IPC.rdpFilesDismiss, sessionId),
    onFiles: (cb) => on(IPC.rdpFiles, cb)
  }
}

contextBridge.exposeInMainWorld('orkestro', api)
