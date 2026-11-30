import { Menu, shell, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc'
import { REPO_URL } from '@shared/ipc'
import { T } from './i18n'
import { log } from './log'

/**
 * Built again when the interface language changes. Standard items keep their roles (behavior and
 * shortcuts) but get labels from the dictionary — Electron's own role labels are English only.
 */
export function buildMenu(send: (cmd: MenuCommand) => void): void {
  const M = T().menu
  const Tr = T().tree
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Orkestro',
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
    },
    {
      label: M.file,
      submenu: [
        {
          label: Tr.add,
          submenu: [
            { label: Tr.addFolder, accelerator: 'Shift+Cmd+N', click: () => send('new-folder') },
            { type: 'separator' },
            { label: Tr.addRdp, accelerator: 'Cmd+N', click: () => send('new-rdp') },
            { label: Tr.addSsh, accelerator: 'Alt+Cmd+N', click: () => send('new-ssh') },
            { label: Tr.addFtp, click: () => send('new-ftp') }
          ]
        },
        { type: 'separator' },
        { label: M.importAny, accelerator: 'Shift+Cmd+I', click: () => send('import-rdm') },
        { label: M.exportRdm, click: () => send('export-rdm') },
        { label: M.exportShare, click: () => send('export-share') },
        { type: 'separator' },
        // ⌘W closes the tab, like in Safari or Terminal; the window (and every session) is ⇧⌘W.
        { label: M.closeTab, accelerator: 'Cmd+W', click: () => send('close-tab') },
        { role: 'close', label: M.closeWindow, accelerator: 'Shift+Cmd+W' }
      ]
    },
    {
      label: M.edit,
      submenu: [
        { role: 'undo', label: M.undo },
        { role: 'redo', label: M.redo },
        { type: 'separator' },
        { role: 'cut', label: M.cut },
        { role: 'copy', label: M.copy },
        { role: 'paste', label: M.paste },
        { role: 'selectAll', label: M.selectAll },
        { type: 'separator' },
        { label: M.find, accelerator: 'Cmd+F', click: () => send('find') },
        { type: 'separator' },
        { label: M.rename, click: () => send('rename') },
        { label: M.delete, click: () => send('delete') }
      ]
    },
    {
      label: M.view,
      submenu: [
        { label: M.toggleSidebar, accelerator: 'Ctrl+Cmd+S', click: () => send('toggle-sidebar') },
        { label: M.toggleHome, accelerator: 'Ctrl+Cmd+H', click: () => send('toggle-home') },
        { type: 'separator' },
        // Terminal text size.
        { label: M.fontBigger, accelerator: 'Cmd+=', click: () => send('font-bigger') },
        { label: M.fontBigger, accelerator: 'Cmd+Plus', visible: false, click: () => send('font-bigger') },
        { label: M.fontSmaller, accelerator: 'Cmd+-', click: () => send('font-smaller') },
        { label: M.fontReset, accelerator: 'Cmd+0', click: () => send('font-reset') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: M.fullScreen },
        ...(process.env.ELECTRON_RENDERER_URL
          ? ([{ role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[])
          : [])
      ]
    },
    {
      label: M.tools,
      submenu: [{ label: M.sendCad, click: () => send('send-cad') }]
    },
    {
      role: 'windowMenu',
      label: M.window,
      submenu: [
        { role: 'minimize', label: M.minimize },
        { role: 'zoom', label: M.zoom },
        { type: 'separator' },
        { role: 'front', label: M.front }
      ]
    },
    {
      // No search field: macOS adds one to the menu marked as Help (role 'help') or titled
      // "Help"; the invisible zero-width space keeps the title from matching.
      label: `${M.help}\u200B`,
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
}
