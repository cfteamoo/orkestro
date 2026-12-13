## Orkestro Classic for Windows 0.20 — RDP without the white screen, server check before the login

- **No white screen before the remote desktop.** FreeRDP fills a new screen buffer with white, and
  the RDP helper sent that blank buffer as a picture twice: just before “connected” and when the
  server started its graphics. The helper now sends only what the server draws, and the tab keeps
  “Connecting…” until the server’s first picture. Windows’ own sign-in screens still show: the
  server draws them.
- **The RDP tab’s background is black** in both themes: around the remote picture when it doesn’t
  fill the tab, and while the window is resized (it was the theme’s colour, white in the light theme).
- **The server is checked before the username or password is asked.** When a connection has no
  saved username or password, its tab opens at once: it brings up the VPN (if the folder has one)
  and checks that the server answers. A server that can’t be reached shows its error with
  Reconnect, and nothing is asked; when it answers, the prompt asks for the username and password
  and the session starts in the same tab. Cancel closes the tab. RDP, SSH, SFTP and FTP.
- **VPN of a subfolder.** The empty choice in a folder’s VPN said “No VPN”, but a subfolder then
  used the VPN of the folder above. A subfolder now offers **Same as the folder above (…)**, with
  the VPN it will really use (the default, so nothing changes for existing folders), a real **No
  VPN** (connections inside go without VPN even when a folder above has one) and the VPN list. A top
  folder is as before. A connection’s “Same as folder (…)” follows this too.
- **Settings → Appearance → Connection list → No dragging** (off by default): connections and
  folders can’t be moved by dragging, so a slip of the mouse changes nothing. Tabs can still be
  dragged.

## Orkestro Classic for Windows 0.19 — master password, settings text

- **Turning the master password off asks for the current password.** Before, “Turn Off” only asked
  “Are you sure?”, so anyone at an unlocked computer with the app open could take the protection off.
  A wrong password changes nothing.
- In the Windows style: **section names and setting names in the cards are 14 px**, as in Windows
  Settings, and **the line after the last tab is gone**.

## Orkestro Classic for Windows 0.18 — fuller tabs, compact menus

In the Windows style (Settings → Appearance → Theme → Style):

- **Tabs take the whole height of the top row**, from the window’s top edge.
- **Menus are compact:** rows of 22 px (as in the macOS style), 12 px text and a small column at the
  left; the grey highlight, the thin › and the 8 px corners stay.

## Orkestro Classic for Windows 0.17 — more of the Windows 11 style

All of this is in the Windows style (Settings → Appearance → Theme → Style); the macOS style and the
Mac are unchanged.

- **Settings have their sections in a column at the left**, as Windows Settings; the window is wider.
- **Dialogs are grey like Windows Settings** (`#f3f3f3`; `#202020` in the dark theme), with lighter
  cards in a thin frame.
- **Tabs as in Windows 11:** the chosen tab is a light tab with rounded top corners that joins the
  content; the others have no background, with thin lines between them. The tab bar keeps the color
  chosen in Theme.
- **Menus as in the new Orkestro for Windows:** an empty column at the left, taller rows, a thin ›
  for submenus, shortcuts in dark grey, a wider menu.
- **Notification cards** (file transfers, short notes) with 8 px corners, an even background and a
  clearer shadow; their buttons go across the card, the main one first.
- **The selected connection** in the tree is a soft grey without the blue bar.

## Orkestro Classic for Windows 0.16 — Windows 11 style

- **New: Settings → Appearance → Theme → Style** (first in the card): **Windows** (the default) or
  **macOS** (the look until now).
- **Windows style:** menus with taller rows, a soft grey highlight and 8 px corners; switches in the
  accent color with “On / Off”; buttons and fields with 4 px corners, fields with a line underneath
  that turns into the accent when focused; dialogs with 8 px corners; the selected connection with a
  soft grey and an accent bar instead of solid blue; thin scroll bars that show under the pointer and
  widen over the bar itself.
- Mac unchanged.

## Orkestro Classic for Windows 0.15 — the new name and a compact ☰ menu

- **Orkestro is now Orkestro Classic** (the new Orkestro for Windows is the WinUI app). It installs to
  `%LOCALAPPDATA%\Programs\Orkestro Classic`, with **Orkestro Classic** shortcuts and its own line
  in Settings → Apps. The old **Orkestro** stays installed — remove it in Settings → Apps.
- **Its own folders:** `Documents\Orkestro Classic` (connections and backups) and
  `%APPDATA%\Orkestro Classic` (key, settings, log). **Your connections are not moved:** Orkestro
  Classic starts empty — import them (Import, or a `.orkestro-share` file). The old
  `Documents\Orkestro` folder and its backups stay where they are.
- **The ☰ menu is compact**, like the context menus (it looked like Chrome’s): the same items,
  submenus at the side, shortcuts at the right; arrow keys, Enter, → and ← move through it, and Alt
  opens it.
- `.orkestro` and `.orkestro-share` files are unchanged and open in every Orkestro app.

## Orkestro for Windows 0.14 — master password and backups

- **Turning the master password on now protects the backups too.** Every backup in the backup
  folder is re-encrypted with the password, each one checked, and only then are this computer’s
  keys deleted — with the master password on, no key is left on the disk. Before, backups made
  earlier stayed readable with the key that remained on the disk.
- **Turning it off** makes one new key and re-encrypts the backups with it.
- **New: Settings → Security → Change Password.** It asks for the current password and the new one
  twice; the file and the backups are re-encrypted with the new password.
- If a backup fails the check, nothing changes and the keys stay. Copies kept outside the backup
  folder, backups marked “another encryption key” and backups with an older, changed password stay
  as they are.
- **The “Version … is available” bar is under the tab bar now**, so Download and Later are no longer
  hidden under Windows’ minimize / maximize / close.

## Orkestro for Windows 0.13 — color rows and backups

- **A backup made with an earlier key is restored exactly as it is**, and that key becomes the current
  one again; the key in use until then is kept with the old keys, so backups made with it still
  restore. (1.32/0.12 re-encrypted such a backup instead.)
- **Settings → Appearance → Theme: both color rows look like the icon colors** — 10 circles, the
  same hues in the same order:
  - sidebar: white (default), gray, light blue, lilac, pink, light red, peach, sand, mint, your own;
  - tab bar: standard (gray), white, blue, purple, pink, red, orange, yellow, green, your own.
  A color you picked that left the list becomes your own color of the same look.
- **Settings → Appearance:** the Order card has its title, “Connection list”.

## Orkestro for Windows 0.12 — backups survive a new connections file

- **Deleting the connections file no longer breaks backups.** Before, Orkestro made a new encryption
  key when it started without the file, and every backup made earlier stopped opening. Now the new
  file uses the key this computer already has.
- **A key is never thrown away.** When it has to change (the master password on or off, a broken key
  file), the previous one is kept, and backups made with it restore: Orkestro re-encrypts them with
  the current key.
- Backups that became unreadable in earlier versions (their key was already replaced) still can’t
  be opened; they keep the “another encryption key” mark.

## Orkestro for Windows 0.11 — Theme

- **Settings → Appearance → Theme** (first in the section):
  - **Sidebar color**: gray, white, light blue, mint, lavender, sand, or your own color;
  - **Tab bar color**: standard (gray), white, blue, teal, graphite, purple, green, the Windows
    accent color, or your own color. Windows’ minimize / maximize / close take the same color; on a
    dark color the tabs’ text and those buttons turn white;
  - **Tab bar across the full width**: the tab bar’s color continues over the sidebar to the left
    edge of the window. The toolbar buttons stay where they are, at the sidebar’s right edge.
- **The sidebar is white by default** (it was gray); gray is still in the list. A light sidebar
  gets a thin line at its edge, so it doesn’t merge with the content.
- In the dark theme the sidebar stays dark, and a colored tab bar takes a darker shade.
- Settings → Appearance → Tabs: the example in the note is “Company (AB-3)”.

## Orkestro for Windows 0.10 — settings

- **Settings and other dialogs no longer go under Windows’ minimize / maximize / close** when the
  window is low (the Updates section used to be hidden there); a dialog gets shorter and scrolls.
- **Appearance → Tabs**: Tab size and Close button come first.
- **Toolbar → Buttons** lists only the buttons that are on, each with its icon, order arrows and a
  switch. A button switched off leaves the list; **+ Add button** below brings it back at the end.
- **General → Language** no longer mentions AutoFill, Dictation and Emoji (items of the Mac’s Edit
  menu).
- **New defaults** for a fresh install (settings you already saved stay as they are):
  - FTP/SFTP → Uploads, if the name is taken: **Ask** (was Replace);
  - FTP/SFTP → **Show hidden files: on** (was off);
  - FTP/SFTP → **Transfers at a time: 4** (was 1);
  - VPN → **Ask before switching: off** (was on).

## Orkestro for Windows 0.9 — grey tab bar

- **The tab bar is grey** (it was white), a shade darker than the sidebar; Windows’ minimize /
  maximize / close are the same grey, one strip with the tabs. The dark theme is unchanged.
- **The line under the tab bar runs to the right edge of the window**; it used to stop before
  Windows’ buttons.
- **With Settings or a connection’s properties open, Windows’ buttons are darkened** together with
  the rest of the window (they used to stay light).

## Orkestro for Windows 0.8 — safe backup restore

- **A backup that can’t be opened on this computer is no longer restored.** Before, restoring a
  backup encrypted with another key (made on another computer, before Orkestro was reinstalled, or
  before the master password was turned on) replaced the connections file and then asked for a
  master password that was never set. Now Orkestro checks the backup first; if it can’t be opened,
  it says why and the current connections stay as they were.
- **The backup list shows such copies**: “another encryption key — cannot be opened on this
  computer” (Restore is off), “the file is damaged” (Restore is off), or “with a master password”
  (restoring asks for that backup’s password).

## Orkestro for Windows 0.7 — fixes, tab size and close button settings

- **Properties, Settings and menus can be clicked again** (0.6: with no tab open, the empty area took
  their clicks), the empty area is grey again, without a stray vertical line.
- **Settings → Appearance → Tabs → Tab size**: dynamic, by the title (out of the box), or fixed,
  180 px.
- **Settings → Appearance → Tabs → Close button**: at the right and always shown (out of the box), or
  at the left over the tab’s icon on hover.

## Orkestro for Windows 0.6 — compact window, tabs with ×, new defaults

- **A compact window, like Chrome**: no title bar and no menu row. One row at the top holds the menu
  button ☰, the toolbar, the tabs, the VPNs and Windows’ own minimize / maximize / close. The menu
  opens from ☰ (or Alt): the File items, then Edit, View, Tools and Help, then Settings and Exit.
  Drag the window by the empty part of the tab row; double-click there maximizes it.
- **Tabs of one width (180 px) with the × always at the right**; when they don’t fit, they all
  shrink alike.
- **Windows wording everywhere in Settings**: the Notifications card is “Windows”, “Progress on the
  taskbar button”, “High DPI” instead of Retina; the Mac-only “Text rendering” and “Option as Meta”
  are gone.
- **New out-of-the-box settings** (as in Orkestro for Mac 1.27), the **connection count** when no tab
  is open — see the macOS notes.

## Orkestro for Windows 0.5 — fast VPN, larger icon

- **Connecting through a VPN is much faster.** The VPN list and state and the route to the server
  now come straight from Windows (`orkestro-vpn.exe`, milliseconds) instead of PowerShell, which
  took seconds and made sessions wait in line — 20 s just to learn a VPN was already up. Now it is
  the VPN’s own connecting time plus a second or two. The clipboard keeps its own PowerShell, so it
  never holds the VPN up.
- **A larger, sharp icon** in the taskbar, the title bar and the Start menu: without the transparent
  margin of Mac icons, so it is as large as other Windows apps’ icons, and in every size Windows uses
  on high-resolution screens (16–256 px).

## Orkestro for Windows 0.4 — VPN without a window, sharp icon

- **The VPN connects by itself, without Windows’ sign-in window**, with the user name and
  password saved in Windows — like on the Mac. (In 0.3 Windows refused the saved sign-in to the
  command Orkestro used, error 691, and its window came up.) The window still appears when no
  sign-in is saved at all.
- **A sharp icon** in the taskbar, the title bar, Task Manager and the Start menu: the icon now has
  every size from 16 to 256 px, each scaled down from the large picture.
- **Task Manager shows “Orkestro”** instead of the old description.
- The helper programs have full names: `orkestro-rdp-helper.exe` (one per RDP tab) and
  `orkestro-vpn.exe` (for a few seconds while a VPN connects).

## Orkestro for Windows 0.3 — RDP fixed, VPN, files through the clipboard

- **RDP connects**: in 0.2 every connection stopped with “The DNS host name was not found”, even
  for an IP address — the RDP helper did not switch Windows’ network functions on. The build now
  checks the helper reaches the network before it is shipped.
- **VPN**, as on the Mac: the VPN connections made in Windows Settings (Network & internet → VPN)
  are chosen for a folder or a connection, started before connecting with the sign-in saved in
  Windows (without one, Windows’ own window asks for it), shown in the tab bar, switched between
  companies with a question, and disconnected after the last tab or on quit. When a VPN goes down,
  the tabs that use it end with Reconnect.
- **Files through the clipboard in RDP**, both ways: copy files or folders on the server (Ctrl+C in
  its Explorer) and paste them on this computer (Ctrl+V in Explorer), or the other way round — with
  the copy card and the Settings → Notifications options.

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
