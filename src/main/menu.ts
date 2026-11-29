import { Menu, shell, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc'
import { REPO_URL } from '@shared/ipc'
import { T } from './i18n'

/** Built again when the interface language changes. Standard items (roles) follow macOS. */
export function buildMenu(send: (cmd: MenuCommand) => void): void {
  const M = T().menu
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Orkestro',
      submenu: [
        { label: M.about, click: () => send('about') },
        { label: M.checkUpdates, click: () => send('check-updates') },
        { type: 'separator' },
        { label: M.settings, accelerator: 'Cmd+,', click: () => send('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: M.file,
      submenu: [
        { label: M.newRdp, accelerator: 'Cmd+N', click: () => send('new-rdp') },
        { label: M.newSsh, accelerator: 'Alt+Cmd+N', click: () => send('new-ssh') },
        { label: M.newFolder, accelerator: 'Shift+Cmd+N', click: () => send('new-folder') },
        { type: 'separator' },
        { label: M.importRdm, click: () => send('import-rdm') },
        { label: M.exportRdm, click: () => send('export-rdm') },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    {
      label: M.edit,
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: M.rename, click: () => send('rename') },
        { label: M.delete, click: () => send('delete') }
      ]
    },
    {
      label: M.view,
      submenu: [
        { label: M.toggleSidebar, accelerator: 'Ctrl+Cmd+S', click: () => send('toggle-sidebar') },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(process.env.ELECTRON_RENDERER_URL
          ? ([{ role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[])
          : [])
      ]
    },
    {
      label: M.tools,
      submenu: [{ label: M.sendCad, click: () => send('send-cad') }]
    },
    { role: 'windowMenu', label: M.window },
    {
      role: 'help',
      label: M.help,
      submenu: [
        { label: M.about, click: () => send('about') },
        { label: M.github, click: () => void shell.openExternal(REPO_URL) }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
