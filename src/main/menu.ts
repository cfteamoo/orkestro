import { Menu, shell, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc'
import { REPO_URL } from '@shared/ipc'

export function buildMenu(send: (cmd: MenuCommand) => void): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Orkestro',
      submenu: [
        { label: 'About Orkestro', click: () => send('about') },
        { label: 'Check for Updates…', click: () => send('check-updates') },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: () => send('settings') },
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
      label: 'File',
      submenu: [
        { label: 'New RDP Connection', accelerator: 'Cmd+N', click: () => send('new-rdp') },
        { label: 'New SSH Connection', accelerator: 'Alt+Cmd+N', click: () => send('new-ssh') },
        { label: 'New Folder', accelerator: 'Shift+Cmd+N', click: () => send('new-folder') },
        { type: 'separator' },
        { label: 'Import from Remote Desktop Manager…', click: () => send('import-rdm') },
        { label: 'Export to Remote Desktop Manager…', click: () => send('export-rdm') },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Rename', click: () => send('rename') },
        { label: 'Delete', click: () => send('delete') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Sidebar', accelerator: 'Ctrl+Cmd+S', click: () => send('toggle-sidebar') },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(process.env.ELECTRON_RENDERER_URL
          ? ([{ role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[])
          : [])
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'About Orkestro', click: () => send('about') },
        { label: 'Orkestro on GitHub', click: () => void shell.openExternal(REPO_URL) }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
