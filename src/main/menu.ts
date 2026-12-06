import { Menu, shell, type BrowserWindow, type MenuItem, type MenuItemConstructorOptions } from 'electron'
import { formatAccelerator, type AppMenuEntry } from '@shared/menuText'
import type { MenuCommand } from '@shared/ipc'
import { REPO_URL } from '@shared/ipc'
import { T } from './i18n'
import { log } from './log'

const IS_MAC = process.platform === 'darwin'

/**
 * A shortcut: the macOS one, or the Windows one. On Windows the app's own shortcuts are
 * Ctrl+Shift+… (like Windows Terminal), so Ctrl+W, Ctrl+F, Ctrl+N… stay with the SSH terminal.
 */
function key(mac: string, win?: string): string | undefined {
  return IS_MAC ? mac : win
}

/**
 * Built again when the interface language changes. Standard items keep their roles (behavior and
 * shortcuts) but get labels from the dictionary — Electron's own role labels are English only.
 */
export function buildMenu(send: (cmd: MenuCommand) => void): void {
  const M = T().menu
  const Tr = T().tree
  // Windows: Ctrl+C / Ctrl+V / Ctrl+A… are shown in the Edit menu but not taken by it: text fields
  // handle them themselves, and in the SSH terminal Ctrl+C must reach the server.
  const editKey = IS_MAC ? {} : { registerAccelerator: false }
  const template: MenuItemConstructorOptions[] = [
    ...((IS_MAC ? [{
      label: 'Orkestro Classic',
      // About is in the Help menu.
      submenu: [
        { label: M.settings, accelerator: 'Cmd+,', click: () => send('settings') },
        { label: M.checkUpdates, click: () => send('check-updates') },
        { type: 'separator' },
        { role: 'services', label: M.services },
        { type: 'separator' },
        { role: 'hide', label: M.hide },
        { role: 'hideOthers', label: M.hideOthers },
        { role: 'unhide', label: M.showAll },
        { type: 'separator' },
        { role: 'quit', label: M.quit }
      ]
    }] : []) as MenuItemConstructorOptions[]),
    {
      label: M.file,
      submenu: [
        {
          label: Tr.add,
          submenu: [
            { label: Tr.addFolder, accelerator: key('Shift+Cmd+N'), click: () => send('new-folder') },
            { type: 'separator' },
            { label: Tr.addRdp, accelerator: key('Cmd+N', 'Ctrl+Shift+N'), click: () => send('new-rdp') },
            { label: Tr.addSsh, accelerator: key('Alt+Cmd+N', 'Ctrl+Alt+Shift+N'), click: () => send('new-ssh') },
            { label: Tr.addFtp, click: () => send('new-ftp') }
          ]
        },
        { type: 'separator' },
        { label: M.importAny, accelerator: key('Shift+Cmd+I'), click: () => send('import-rdm') },
        { label: M.exportRdm, click: () => send('export-rdm') },
        { label: M.exportShare, click: () => send('export-share') },
        { type: 'separator' },
        // ⌘W closes the tab, like in Safari or Terminal; the window (and every session) is ⇧⌘W.
        { label: M.closeTab, accelerator: key('Cmd+W', 'Ctrl+Shift+W'), click: () => send('close-tab') },
        ...((IS_MAC
          ? [{ role: 'close', label: M.closeWindow, accelerator: 'Shift+Cmd+W' }]
          : [
              // Windows: Settings and Check for Updates live here, and Exit ends the File menu.
              { type: 'separator' },
              { label: M.settings, accelerator: 'Ctrl+,', click: () => send('settings') },
              { label: M.checkUpdates, click: () => send('check-updates') },
              { type: 'separator' },
              { role: 'quit', label: M.exit, accelerator: 'Alt+F4' }
            ]) as MenuItemConstructorOptions[])
      ]
    },
    {
      label: M.edit,
      submenu: [
        { role: 'undo', label: M.undo, ...editKey },
        { role: 'redo', label: M.redo, ...editKey },
        { type: 'separator' },
        { role: 'cut', label: M.cut, ...editKey },
        { role: 'copy', label: M.copy, ...editKey },
        { role: 'paste', label: M.paste, ...editKey },
        { role: 'selectAll', label: M.selectAll, ...editKey },
        { type: 'separator' },
        { label: M.find, accelerator: key('Cmd+F', 'Ctrl+Shift+F'), click: () => send('find') },
        { type: 'separator' },
        { label: M.rename, click: () => send('rename') },
        { label: M.delete, click: () => send('delete') }
      ]
    },
    {
      label: M.view,
      submenu: [
        { label: M.toggleSidebar, accelerator: key('Ctrl+Cmd+S', 'Ctrl+Shift+S'), click: () => send('toggle-sidebar') },
        { label: M.toggleHome, accelerator: key('Ctrl+Cmd+H', 'Ctrl+Shift+H'), click: () => send('toggle-home') },
        { type: 'separator' },
        // Terminal text size.
        { label: M.fontBigger, accelerator: 'CmdOrCtrl+=', click: () => send('font-bigger') },
        { label: M.fontBigger, accelerator: 'CmdOrCtrl+Plus', visible: false, click: () => send('font-bigger') },
        { label: M.fontSmaller, accelerator: 'CmdOrCtrl+-', click: () => send('font-smaller') },
        { label: M.fontReset, accelerator: 'CmdOrCtrl+0', click: () => send('font-reset') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: M.fullScreen, accelerator: key('Ctrl+Cmd+F', 'F11') },
        ...(process.env.ELECTRON_RENDERER_URL
          ? ([{ role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[])
          : [])
      ]
    },
    {
      label: M.tools,
      submenu: [{ label: M.sendCad, click: () => send('send-cad') }]
    },
    // The Window menu is a macOS one: Windows has the window's own buttons.
    ...((IS_MAC
      ? [
          {
            role: 'windowMenu',
            label: M.window,
            submenu: [
              { role: 'minimize', label: M.minimize },
              { role: 'zoom', label: M.zoom },
              { type: 'separator' },
              { role: 'front', label: M.front }
            ]
          }
        ]
      : []) as MenuItemConstructorOptions[]),
    {
      // No search field: macOS adds one to the menu marked as Help (role 'help') or titled
      // "Help"; the invisible zero-width space keeps the title from matching.
      label: IS_MAC ? `${M.help}\u200B` : M.help,
      submenu: [
        { label: M.about, click: () => send('about') },
        { label: M.github, click: () => void shell.openExternal(REPO_URL) },
        { type: 'separator' },
        {
          label: M.showLog,
          click: () => {
            if (log.path) shell.showItemInFolder(log.path)
          }
        }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  if (!IS_MAC) popup = Menu.buildFromTemplate(windowsPopup(template, M))
}

let popup: Menu | null = null

/** Orkestro Classic for Windows: the menu of the ☰ button (the window has no menu row). */
export function popupMenu(): Menu | null {
  return popup
}

/**
 * The ☰ menu as the window draws it (like the context menus, not Electron's own menu, which on
 * Windows looks like Chrome's). Hidden items are left out; ids are paths in the menu.
 */
export function popupMenuEntries(menu: Menu | null = popup): AppMenuEntry[] {
  const walk = (items: MenuItem[], prefix: string): AppMenuEntry[] => {
    const out: AppMenuEntry[] = []
    items.forEach((it, i) => {
      if (!it.visible) return
      if (it.type === 'separator') {
        if (out.length && out[out.length - 1] !== 'separator') out.push('separator')
        return
      }
      const id = prefix ? `${prefix}.${i}` : String(i)
      out.push({
        id,
        label: it.label,
        shortcut: formatAccelerator(it.accelerator),
        enabled: it.enabled,
        submenu: it.submenu ? walk(it.submenu.items, id) : undefined
      })
    })
    while (out[out.length - 1] === 'separator') out.pop()
    return out
  }
  return menu ? walk(menu.items, '') : []
}

/** Run the ☰ menu item at this path, as a click on it would (roles included: copy, paste, quit…). */
export function clickPopupItem(id: string, win: BrowserWindow, menu: Menu | null = popup): void {
  let items = menu?.items
  let item: MenuItem | undefined
  for (const part of id.split('.')) {
    item = items?.[Number(part)]
    items = item?.submenu?.items
  }
  if (!item || !item.enabled || item.submenu) return
  item.click(undefined, win, win.webContents)
}

/**
 * The ☰ menu: the File items first, then Edit / View / Tools / Help as submenus, then Settings,
 * Check for Updates and Exit — the File menu's last items, moved to the end.
 */
function windowsPopup(template: MenuItemConstructorOptions[], M: ReturnType<typeof T>['menu']): MenuItemConstructorOptions[] {
  const [file, ...rest] = template
  const fileItems = (file?.submenu ?? []) as MenuItemConstructorOptions[]
  const cut = fileItems.findIndex((i) => i.label === M.settings)
  const main = cut > 0 ? fileItems.slice(0, cut - 1) : fileItems // without the separator before Settings
  const tail = cut > 0 ? fileItems.slice(cut) : []
  return [...main, { type: 'separator' }, ...rest, { type: 'separator' }, ...tail]
}
