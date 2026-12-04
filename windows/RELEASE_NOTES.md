## Orkestro for Windows 0.2 — RDP, installation wizard

- **RDP**: remote desktops open in tabs, as in Orkestro on the Mac — the picture, keyboard, mouse,
  scaling, sound, the certificate question, and text and images through the clipboard. FreeRDP
  3.33.1 (from MSYS2) with its libraries is inside the app. Keys go to the server as they are:
  the Windows key stays the Windows key (the Mac modifier settings are hidden here).
- **Installation wizard** instead of a one-click install, still without administrator rights:
  welcome, for whom (“Only for me” is chosen — it needs no administrator rights), the folder
  (`AppData\Local\Programs\Orkestro` by default, can be changed), the shortcuts to create
  (desktop, Start menu), progress, and “Run Orkestro” at the end. In the language of Windows
  (English or Russian).

Not yet (0.3): VPN, and files through the clipboard in RDP.

## Orkestro for Windows 0.1 — first version

The first Windows version of Orkestro, a pre-release. Windows 10 and 11, x64.

- **Installs without administrator rights**, for the current Windows user
  (`AppData\Local\Programs\Orkestro`), with shortcuts in the Start menu and on the desktop.
  The installer is not signed: Windows SmartScreen asks on the first launch — “More info →
  Run anyway”.
- **The same connection file as on the Mac**: `Documents\Orkestro\Connections.orkestro`, the
  same format and encryption. A file from a Mac opens here if it has a master password (without
  one, its key stays on that Mac).
- **SSH terminal and SFTP / FTP file tabs**, the connection tree, Home, tabs, Settings, search,
  import from Remote Desktop Manager, backups.
- **A Windows window**: the usual frame and buttons, a menu row (File, Edit, View, Tools, Help),
  Settings and Exit in the File menu.
- **Shortcuts**: the app’s own are Ctrl+Shift+… (new connection Ctrl+Shift+N, close tab
  Ctrl+Shift+W, find Ctrl+Shift+F), so Ctrl+C, Ctrl+W and the like stay with the terminal. In the
  terminal: copy Ctrl+Shift+C, paste Ctrl+Shift+V. Settings Ctrl+, full screen F11.
- Transfer progress on the taskbar button; Windows notifications when a download finishes.

Not yet:
- **RDP** — in 0.2 (an RDP connection says so when opened).
- **VPN** — in 0.3: connections open over a VPN you have started yourself.
