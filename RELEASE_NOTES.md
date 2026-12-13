## Orkestro Classic 1.37 — RDP without the white screen, server check before the login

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
- **Turning the master password off asks for the current password** (planned for 1.36, which was
  not released). Before, “Turn Off” only asked “Are you sure?”, so anyone at an unlocked computer
  with the app open could take the protection off. A wrong password changes nothing.
- Built with FreeRDP 3.34.2.

## Orkestro Classic 1.36 — not released (its build stopped on a new FreeRDP version; all of it is in 1.37)


- **Turning the master password off asks for the current password.** Before, “Turn Off” only asked
  “Are you sure?”, so anyone at an unlocked computer with the app open could take the protection off.
  A wrong password changes nothing.

## Orkestro Classic 1.35 — the new name

- **Orkestro is now Orkestro Classic** (the native apps are Orkestro X on the Mac and the new
  Orkestro for Windows). The app installs as **Orkestro Classic.app**; the old Orkestro.app stays —
  delete it yourself.
- **Its own folders:** `~/Documents/Orkestro Classic` (connections and backups),
  `~/Library/Application Support/Orkestro Classic`, `~/Library/Logs/Orkestro Classic`. **Your
  connections are not moved:** Orkestro Classic starts empty — import them (Import, or a
  `.orkestro-share` file). The old `~/Documents/Orkestro` folder and its backups stay where they are.
- The app’s id is now `com.cfteamoo.orkestro-classic`: macOS asks for the notifications permission
  again.
- `.orkestro` and `.orkestro-share` files are unchanged and open in every Orkestro app.

## Orkestro 1.34 — master password and backups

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

## Orkestro 1.33 — color rows and backups

- **A backup made with an earlier key is restored exactly as it is**, and that key becomes the current
  one again; the key in use until then is kept with the old keys, so backups made with it still
  restore. (1.32/0.12 re-encrypted such a backup instead.)
- **Settings → Appearance → Theme: both color rows look like the icon colors** — 10 circles, the
  same hues in the same order:
  - sidebar: white (default), gray, light blue, lilac, pink, light red, peach, sand, mint, your own;
  - tab bar: standard (gray), white, blue, purple, pink, red, orange, yellow, green, your own.
  A color you picked that left the list becomes your own color of the same look.
- **Settings → Appearance:** the Order card has its title, “Connection list”.
- **The standard tab bar is gray on the Mac too** (it was white); white is the second circle.

## Orkestro 1.32 — backups survive a new connections file

- **Deleting the connections file no longer breaks backups.** Before, Orkestro made a new encryption
  key when it started without the file, and every backup made earlier stopped opening. Now the new
  file uses the key this computer already has.
- **A key is never thrown away.** When it has to change (the master password on or off, a broken key
  file), the previous one is kept, and backups made with it restore: Orkestro re-encrypts them with
  the current key.
- Backups that became unreadable in earlier versions (their key was already replaced) still can’t
  be opened; they keep the “another encryption key” mark.
- Settings → Appearance → Theme → Tab bar color: no second white swatch (the standard bar is white).

## Orkestro 1.31 — Theme

- **Settings → Appearance → Theme** (first in the section):
  - **Sidebar color**: gray, white, light blue, mint, lavender, sand, or your own color;
  - **Tab bar color**: standard, white, blue, teal, graphite, purple, green, the system accent
    color, or your own color. On a dark color the tabs’ text turns white.
- **The sidebar is white by default** (it was gray); gray is still in the list. A light sidebar
  gets a thin line at its edge, so it doesn’t merge with the content.
- In the dark theme the sidebar stays dark, and a colored tab bar takes a darker shade.
- Settings → Appearance → Tabs: the example in the note is “Company (AB-3)”.

## Orkestro 1.30 — toolbar settings and new defaults

- **Settings → Toolbar → Buttons** lists only the buttons that are on, each with its icon, order
  arrows and a switch. A button switched off leaves the list; **+ Add button** below brings it back
  at the end.
- **New defaults** for a fresh install (settings you already saved stay as they are):
  - FTP/SFTP → Uploads, if the name is taken: **Ask** (was Replace);
  - FTP/SFTP → **Show hidden files: on** (was off);
  - FTP/SFTP → **Transfers at a time: 4** (was 1);
  - VPN → **Ask before switching: off** (was on).

## Orkestro 1.29 — safe backup restore

- **A backup that can’t be opened on this Mac is no longer restored.** Before, restoring a backup
  encrypted with another key (made on another Mac, before Orkestro was reinstalled, or before the
  master password was turned on) replaced the connections file and then asked for a master password
  that was never set. Now Orkestro checks the backup first; if it can’t be opened, it says why and
  the current connections stay as they were.
- **The backup list shows such copies**: “another encryption key — cannot be opened on this Mac”
  (Restore is off), “the file is damaged” (Restore is off), or “with a master password” (restoring
  asks for that backup’s password).

## Orkestro 1.28 — fixes

- **Properties, Settings and menus can be clicked again.** In 1.27, with the Home tab off and no tab
  open, the empty window area could drag the window — and took the clicks meant for the dialogs
  and menus opened above it.
- That area is grey again, like Home, and has no stray vertical line at the left of the tab bar.

## Orkestro 1.27 — new defaults, connection count

- **New out-of-the-box settings** (for a new installation; settings you already have stay as they
  are):
  - RDP: graphics without H.264, High DPI (Retina) on, of the performance options only font
    smoothing on, sound off;
  - SSH: the terminal is always dark;
  - toolbar: Settings, Collapse all folders, Edit, Copy user name, Copy password;
  - Home tab off;
  - the file tabs’ Transfers panel: don’t show.
- **With Home off and no tabs open**, the window shows how many connections there are, by type, in
  one line: “Connections: 48 · RDP 30 · SSH 10 · SFTP 5 · FTP 3” (no folders; SFTP and FTP
  separately).
- The RDP helper is called `orkestro-rdp-helper` (it shows in Activity Monitor).

## Orkestro 1.26 — sessions end with their VPN, company on tabs

- **When a VPN goes down, the sessions that go through it end at once** (RDP, SSH and file tabs)
  and say “VPN “…” is off — the connection was lost”, with Reconnect. Before, RDP could wait
  minutes for the connection to time out. The VPN is checked as before: every 3 s while
  Orkestro is in front, every 15 s in the background. Disconnecting a VPN from the tab bar ends
  its sessions the same way.
- **The company on a tab**: the folder the connection lies in, small at the top right of the tab.
  Out of the box only where it tells tabs apart — another open tab has the same name and comes
  from another folder. Settings → Appearance → Tabs: always / only when names repeat / never,
  how long the company name may be, and without brackets (“Company (admin)” → “Company”).
- **A server’s files are not downloaded twice**: Windows announces its clipboard again when you
  come back to its tab; the same files, still on the Mac clipboard, are no longer downloaded and
  announced again.
- No line before the VPN indicator in the tab bar.

## Orkestro 1.25 — tabs as wide as their titles, settings window size

- **Tabs are as wide as their titles** (up to 220 px) instead of filling the whole bar; the free
  space stays on the right. When they don't fit, they shrink and the titles end with “…”.
- **The red/yellow/green window buttons are centred on the toolbar icons**: the same horizontal
  line goes through the middle of both (they sat 3 pt lower in 1.24), for the medium and large
  toolbar, with labels too.
- **The small toolbar size is gone**: Medium and Large remain; a small toolbar becomes Medium.
- **The Settings window is narrower and taller** (620 × 650, like Orkestro X), easier to read.
- Runs on macOS 15 and later again (1.24 needed macOS 27).

## Orkestro 1.24 — new tabs, macOS-style settings, notifications

Tabs and windows
- **Flat tabs of equal width** across the whole bar, with thin lines between them. The active tab
  is tinted with the accent color, its icon and title are in the accent color, and it has an
  accent underline. With many tabs they shrink and the titles end with “…”; the × appears when the
  pointer is over a tab. The connected VPNs sit in a segment of their own at the right.
- **Home and the connecting screen are light grey** (like the tab bar) instead of white. The dark
  theme is unchanged.
- **The red/yellow/green window buttons line up with the sidebar toolbar icons** (they sat 3 pt
  higher) and follow the toolbar size and labels.
- **Thinner scrollbars** (6 px) that fade out smoothly after scrolling.

Settings
- **Settings look like macOS app settings**: a row of sections with icons at the top — General,
  Appearance, RDP, SSH, FTP/SFTP, VPN, Notifications, Security. Updates are now in General, the
  toolbar in Appearance.
- **Hints are never cut**: each hint is a line of its own under its setting, across the whole
  card — in Settings and in connection and folder properties.
- **New section: Notifications.**
  - *RDP → File copy card*: for any files (as out of the box now), from 1 MB, or don’t show.
    Errors and sets waiting for Download always show.
  - *RDP → Download right away*: sets up to 1, 10 (as before), 50 or 100 MB, or always ask.
  - *FTP/SFTP → Transfers panel*: for any files (as before), from 1 MB, or don’t show.
  - *A macOS notification when a download finishes* while Orkestro is in the background (on).
  - *Progress on the Dock icon* while files are copied (on).

Fixes
- **VPNs with long names are in the list again.** macOS cuts long names (closing quote and all),
  so such VPNs were missing; names with spaces at the start or end work too.
- **An SSH or SFTP session notices a dropped connection in about 10 seconds** (it took about a
  minute), for example when the VPN goes down.
- **FreeRDP 3.34.1** (was 3.33.1) for RDP.

## Orkestro 1.23 — select arrows and your own icon color

- **Select fields draw their arrow 10 px from the right edge** (before it sat at the very edge),
  in every settings and properties dialog.
- **Your own icon color**: after the color dots in Settings → Connection list → Icons there is one
  more, “Your own color…”. A click opens the macOS Colors window (wheel, pipette, sliders, hex);
  the icons take the color at once and the dot shows it. Works per type too (folders, RDP, SSH,
  FTP/SFTP).

## Orkestro 1.22 — VPN menu and switching settings

- **The VPN button in the tab bar opens a menu right under it** instead of a dialog in the middle
  of the window: “Disconnect “name”” — choosing it disconnects the VPN at once. A long name wraps
  to two lines and is cut with “…” after that; the full name is in the tooltip. Esc or a click
  elsewhere closes the menu; pressing the button again closes it too.
- **Settings → VPN → “Disconnect another company’s VPN”** (on by default, as before). Off:
  Orkestro only connects the VPN the server needs and leaves the other one up — if macOS drops it
  by itself, so be it.
- **Settings → VPN → “Ask before switching”** (on by default, as before). Off: Orkestro switches
  without asking. Only matters while the setting above is on.

## Orkestro 1.21 — a VPN connected by hand counts too; the keyboard goes to the chosen server

VPN
- **The VPN indicator shows every connected VPN**, whoever connected it, and so does the VPN line
  on Home. A VPN connected or disconnected by hand (in the menu bar or System Settings) appears
  or goes within a few seconds. A click on the indicator disconnects any of them, after asking.
- **A VPN connected by hand is looked after like one Orkestro brought up** as soon as a session
  goes through it: it is disconnected after the last session and when Orkestro quits (Settings →
  VPN, both on by default as before), and switching away from it asks first.
- **Opening a server of another company asks before switching** also when the other company's
  VPN was connected by hand and no tab uses it. The old VPN is fully down before the new one
  starts. A VPN that no folder or connection uses (a personal one) is left alone.
- If a VPN connected by hand is also needed by a browser, it now goes down with the last
  session: turn off “Disconnect after the last session” to keep it.

Tabs and the tree
- **A chosen server takes the keyboard at once**: click its tab, or the connected server in the
  tree, and type or paste (⌘V / Ctrl+V) right away — no extra click into the remote desktop, the
  terminal or the file list. Before, the server showed but the keys went nowhere.
- **The tree follows the tabs**: the server of the current tab is selected in the tree, and the
  folders above it open if they were collapsed.
- **Moving a tab to the end works now**: release it anywhere on the free space after the tabs
  (the change in 1.20 didn't work on macOS). The dragged tab follows the pointer, a marker shows
  where it will land, Esc cancels. The free space still moves the window as before.
- **Lists keep their width when a scrollbar appears** — the connection tree, the FTP/SFTP file
  list and Home: the selection no longer gets narrower and the columns don't move.

SSH
- **“Command (⌘) in the terminal: Control” is gone.** ⌘ is for the app again everywhere (⌘C / ⌘V
  copy and paste); keys like ^O and ^X in nano are the Control key (⌃). The choice is removed
  from Settings and from connection properties; terminals that had it work the usual way. (In
  that mode ⌘V also sent Ctrl+V to the server, which nano takes as “next page”.)

## Orkestro 1.20 — small things

- A tab can be dropped on the free space after the tabs to move it to the end (before, only the
  right half of the last tab took it).
- Settings → VPN: “Show in the tab bar” hides the VPN indicator (the green dot and VPN name at the
  right of the tab bar). On by default, as before.
- Copying a password now says “Password copied for 60 seconds”; it is still cleared from the
  clipboard after a minute if it is still there.
- The GitHub build steps run on the current Node.js 24 actions.

## Orkestro 1.19 — server checks, steadier VPN connections, ⌘ as Ctrl in SSH

Server checks (off by default; Settings, with an override in each connection)
- **RDP and FTPS certificates**: remembered on first connect, a warning when one changes. A
  certificate from a trusted authority that matches the address passes without asking.
  For FTPS the password is sent only after the check.
- **SSH and SFTP server keys** in the same way (SHA256 fingerprint, as OpenSSH shows it).
- The question appears in the connection's tab; “Remember” keeps the answer in the encrypted
  connections file (properties show “Remembered …” with Forget). The file format is new:
  versions before 1.19 can't open it.

VPN
- **First connection after the VPN comes up**: Orkestro waits until the route to the server goes
  through the VPN (a few seconds at most) before connecting. If the server still doesn't answer,
  RDP, SSH, SFTP and FTP try once more by themselves; the tab says so. A server that answers
  with an error (wrong password) is never tried twice.
- A VPN that is already reconnecting by itself is waited for, not started again (that dropped
  the sessions using it).
- Every VPN action goes to the log: started, stopped, switched, for which session and why.
- The folder and connection properties show the chosen VPN at once.

SSH
- **⌘ as Ctrl** (Settings → SSH → Keyboard, or per connection): ⌘C copies selected text,
  otherwise sends Ctrl+C; ⌘V pastes; ⌘Q, ⌘, and the text size stay with the app.
- A broken connection is reported once (the log had every error twice).

Fixes
- **⌘C, ⌘V and the other menu shortcuts could stop working** in the whole app until a restart,
  after an RDP tab was closed while it had the keyboard. They now always come back.

Notifications
- All of them in the bottom-right corner, above the Windows taskbar of an RDP session (they used
  to cover its clock); short messages such as “Password copied” look like the file card and sit
  above it.
- Files up to 1 MB copied on a server, or pasted onto one, go without a card; larger ones show
  their progress as before, and an error always shows.

Other
- Enter saves connection and folder properties and closes Settings.
- A right click on a tab opens its menu without switching to it.
- The Orkestro menu starts with Settings (About is in the Help menu); the Help menu has no
  search field.
- File connections are called FTP/SFTP everywhere (in Russian «FTP/SFTP-подключение», like the
  RDP and SSH ones); the settings section is FTP/SFTP.
- The app is about 30 MB smaller: library copies already built into the app are no longer
  packed twice, and Chromium keeps only English and Russian.
- RDP also works on macOS 15: the app is now built on macOS 15 on purpose (earlier versions
  were built on macOS 26, and their RDP part needed macOS 26).

## Orkestro 1.18 — images in the RDP clipboard, Electron 45

RDP clipboard
- **Images both ways**: a screenshot or picture copied on the Mac pastes on the server, and an
  image copied on the server pastes on the Mac. Up to 30 MB. When a copy holds both text and a
  picture (cells copied in Excel), the text is passed on.
- The Mac clipboard is read only after something is copied, not every second.
- Files copied in Finder are read and put on the clipboard the way Finder does it (file URLs).
- Quick copies on the server no longer mix up text and images: each reply is matched to its request.

Other
- Electron 45 (Chromium 156, Node 24) with its new clipboard interface.

## Orkestro 1.17 — fixes, faster RDP, terminal, Electron 43

Fixes
- **⌘W closes the tab**, not the whole app; closing the window is ⇧⌘W. Quitting or closing the
  window with open connections asks first.
- **Caps Lock** in RDP always matches the Mac (macOS reports the key oddly; the lock state is sent).
- **Large clipboard text** (over 1 MB) no longer breaks an RDP session; up to 32 MB is passed on.
- Moving the window between the MacBook screen and a monitor rebuilds the RDP picture.
- A mouse button released outside the RDP picture no longer stays held on the server.
- Saving: rapid changes are written in order, flushed to disk; a failed save is reported.
- Several servers of one company opened at once share one VPN; a tab closed while its VPN is
  coming up no longer keeps the VPN connected.

Faster RDP, less battery
- Full-screen frames are no longer copied over and over while they arrive (no stall on connect
  or window resize).
- Pixels come from FreeRDP ready to draw; the RDP helper sleeps until there is work.

RDP
- **Connect to the console (/admin)** in the connection properties.
- **Keyboard input by characters** (Mac layout) or by keys, globally and per connection.
- The key between left Shift and Z on ISO keyboards, F13–F19, the keypad =, mouse back/forward.

SSH
- Terminal settings: text size (also ⌘+ / ⌘− / ⌘0), scrollback (10 000 lines), Option as Meta.
- ⌘F search in the terminal, ⌘-click opens links, faster drawing of large outputs.
- A server that doesn't answer gives up after 15 s (also SFTP and FTP).
- After a disconnect the terminal text stays; Reconnect continues in the same terminal.

Other
- **Copy Password**: offered only to the RDP session of the active tab, hidden from clipboard
  history apps, cleared after 60 s.
- Plain error messages (wrong password, server not responding…) with the details below.
- **Help → Show Log**: ~/Library/Logs/Orkestro (no passwords).
- Electron 43. Builds check the FreeRDP version; releases show only their own notes.

## Orkestro 1.16 — SFTP & FTP settings, SFTP-only connections, one-click update

- **Settings → SFTP & FTP**: where downloads go (Downloads, ask every time, another folder), what
  happens when an uploaded name is taken (replace, ask, skip), double click on a file (edit text and
  download the rest, always edit, always download), the app used by Edit, hidden files shown by
  default, transfers at a time (1–4), protocol of new connections. Defaults keep 1.15's behaviour.
- **SFTP-only servers**: the file connection type is now "SFTP/FTP" with a Protocol field (SFTP,
  FTPS explicit, FTPS implicit, FTP); double click opens the file tab, no terminal.
- **Update** buttons download the new .dmg directly instead of opening the release page.
- Tree menus: no shortcut labels in New… / Add ▸ (the shortcuts still work, shown in File → Add).
- Folder menu: Import…; Export ▸ Remote Desktop Manager… / Orkestro….

## Orkestro 1.15 — SFTP, FTP and FTPS

- **SFTP** on every SSH connection: right-click → Open SFTP (or from the SSH tab's menu). Uses the
  connection's address, login, password and VPN. A file tab with path bar, sorting, hidden files,
  drag and drop from Finder, folder uploads and downloads, rename, permissions, delete, and
  Open in Terminal (a new SSH tab in that folder).
- **Edit** a remote file in the default text editor: every save goes back to the server. Double
  click opens text files this way; archives, images and other binary files are downloaded.
- **FTP / FTPS connections** (new type): explicit TLS, implicit TLS or plain FTP, start folder,
  anonymous login when the username is empty. Same file tab as SFTP.
- **Transfers** panel with progress, speed, cancel and Show in Finder; downloads go to Downloads.
- FTP is everywhere the other types are: A–Z order (folders, RDP, SSH, FTP), File → Add, folder
  menus, type colors, an optional toolbar button, .orkestro-share files. Not exported to .rdm.
- **VPN lists** are sorted A–Z.

## Orkestro 1.14 — Home status line, hide Home, File → Add

- **Home** shows counts by type (connections, RDP, SSH, folders) and a status line at the bottom:
  last backup (a warning that opens backup settings if it failed), version or available update, and
  VPN state when some connection uses a VPN.
- **View → Toggle Home Screen** (⌃⌘H) hides the Home tab; the choice is remembered.
- Tabs no longer slide under the window buttons when the sidebar is hidden.
- **File → Add ▸** Folder, RDP Connection, SSH Connection (same shortcuts as before).
- "Export to Remote Desktop Manager" is now "Export for Remote Desktop Manager".
- Folder properties: VPN comes before RDP.
- The Home tab title follows the interface language.

## Orkestro 1.13 — Collapse All, calmer live icons, tidier settings

- **Collapse All Folders** button in the toolbar (folder with a minus): folds every folder,
  subfolders included. Added once to existing toolbars; can be hidden or moved in Settings.
- **Open connections** now show a green outline with a light green tint instead of a solid fill,
  so the icon keeps its shape.
- **Picture scale** slider: 100 % sits in the middle (50 % ← 100 % → 200 %), the labels line up.
- Settings: **Toolbar** is second, **Terminal** is now **SSH**; in RDP, Clipboard and sound and
  Security come last.

## Orkestro 1.12 — RDP display, sound and security options, live icons

### RDP
- **Picture scale** (50–200 % slider): how big things look on the server. With High DPI it sets the
  Windows scale by itself (100 % looks like before), so the separate "Windows scale" is gone; your
  previous value is carried over.
- **Resolution**: match the window (default) or a fixed size (1280×720 … 2560×1440), fitted into
  the window.
- **Color depth** 32 / 24 / 16 / 15 bit, **shared clipboard** on/off, **sound** played on this Mac
  (default), left on the server or off, **NLA** on/off for old servers. All of them globally
  (Settings → RDP) and per connection.
- Connection Info shows clipboard, sound and NLA; its Russian name is «Сведения о подключении».

### Connection list
- An open connection's icon is filled green (RDP: the whole monitor; SSH: the square with a white
  >_), from the moment you start connecting — including the login prompt. The green dot is gone.
- Right-click: **Edit…** comes first; on empty space **New Folder** comes first; **Connect Again
  (New Session)** for SSH is available only while a session is open.

### Login prompt
- Fields with labels: Username, Password, Domain (domain last).

## Orkestro 1.11 — share with another Orkestro, Lucide icons, tab reordering

### Share with another Orkestro
- **File → Export for Orkestro…** (and a folder's **Export ▸ For Another Orkestro…**): the whole
  tree or checked folders in an `.orkestro-share` file protected with a password (Argon2id +
  AES-256-GCM). Everything goes over: passwords, folder VPN, graphics, High DPI, keys, terminal theme.
- **File → Import…** (⇧⌘I) reads both `.rdm` and `.orkestro-share`; for the latter it asks the file
  password, then the usual Where / What dialog. No duplicates: folders merge, matching connections
  are updated.
- Folder menu: **Import…** and **Export ▸** (.rdm / For Another Orkestro).

### Interface
- **Lucide icons** everywhere; the weight setting still applies.
- **Edit…** with a pencil instead of Properties (menus, toolbar).
- **Tabs can be reordered** by dragging; Home stays first.
- **Login prompt** for RDP has a Domain field; saved username and domain are filled in.
- **Fields** in every dialog line up at the right edge; copy / show-password buttons sit inside
  the fields.
- **Icon color by type**: choose the color for folders, RDP and SSH yourself.
- Settings: Language and Theme are in General; the connection list look is in Appearance.
- The whole menu bar follows the interface language (standard items too); AutoFill, Dictation and
  Emoji switch after a restart.
- Quick repeated double clicks on folders and connections always work.

## Orkestro 1.10 — import/export by folder, backups, tidy dialogs

### Remote Desktop Manager (.rdm)
- **File → Import** opens a dialog: where to import (top level or any folder) and what (everything
  in the file or checked folders).
- **File → Export**: the whole tree or checked folders.
- **Right-click a folder**: Export to .rdm (that folder with everything in it), Import from .rdm
  (into that folder).
- **No duplicates on re-import**: folders with the same name are reused; a connection with the same
  name and address in the same folder is updated (username, domain, password, port). The summary
  shows how many were added and updated.

### Backups
- **Settings → Security → Backup**: a copy of the connections file once a day, the last 7 kept
  (also weekly or at every launch; 7 / 14 / 30 kept). List of backups with Restore — the current
  file is saved first. Back Up Now, Show in Finder. Copies made before an update are kept apart.

### Interface
- Folder menu: **Add ▸** Folder / RDP Connection / SSH Connection.
- Connection menu: **Connect** instead of Open.
- **Tools → Send Ctrl+Alt+Del** to the active RDP session.
- **Tabs**: inactive tabs are grey chips (darker on hover); the active one stays accent-tinted.
- **Connection list settings**: text size, weight, letter spacing, contrast, text rendering, row
  height, icon size, weight and color (one color or by type). Defaults keep the current look.
- **Toolbar**: small / medium / large, optional labels under the icons.
- **Dialogs**: one aligned column of fields everywhere, room for the copy/show icons in every row,
  full-width menus, shorter hints.
- SSH: no white frame around the terminal — the padding has the terminal's color.
- The Window and Help menus follow the interface language.

## Orkestro 1.9 — languages, .rdm passwords, smoother RDP

### Interface
- **Language: English or Russian** (Settings → General → Language). English by default. The menu,
  dialogs, notices and error messages follow the setting; it switches at once.
- **Active tab** is clearly highlighted (accent tint with a line at the bottom).
- **Tab menu** (right-click): Copy Username, Copy Password, Reconnect, Connection Info, Close Tab.
- **Close** button next to Reconnect when a session ended or failed (RDP and SSH).
- The connecting screen is opaque: no grey patches from the session underneath.

### Remote Desktop Manager
- **.rdm import with passwords** (files exported from RDM without a password — RDM's own
  built-in key). **Export to .rdm with passwords** in the same format, readable by RDM on Windows.
  The domain is written to its own field.
- A file exported from RDM *with* a password is recognised and explained instead of being imported
  without passwords.

### RDP
- **Clipboard between servers**: text and files copied on one server can be pasted on another
  open session (never sent back to the server they came from).
- **Whole frames**: the picture is drawn frame by frame, without visible seams while the server
  repaints.
- No empty 1-pixel strip at the right edge (the remote size is rounded up and anchored top-left).
- **High DPI cursor** has its normal size (shown as a Retina image).

## Orkestro 1.8 — fix for RDP white screen

- **Fixed**: opening an RDP connection turned the whole window white (1.7). The High DPI
  setting was re-read as a new value on every render, which made the view re-render forever.
- Settings → RDP → Retina: **Windows scale** is always shown; while High DPI is off it is dimmed
  with a hint. Default stays 200 %.

## Orkestro 1.7 — files through the clipboard, Retina, UI fixes

### RDP
- **Files through the clipboard, both ways.**
  - Server → Mac: copy files or folders on the server and paste them in Finder (⌘V). Up to
    10 MB they download by themselves; for larger sets a card asks Download / Not needed.
    Progress with speed, Cancel, folders keep their structure.
  - Mac → server: copy files or folders in Finder and paste them on the server; Windows shows
    its own copy progress, Orkestro shows how much was sent.
  - No echo: what came from the server is not sent back to it.
- **High DPI (Retina)**: the server draws at the Mac's full resolution with Windows scaling
  100 / 150 / 200 %. Global setting plus per-connection override. Off by default.
- The connecting screen follows the app theme instead of black; SSH uses the same screen
  (steps, elapsed time, errors with Reconnect).

### Connections
- **Duplicate** (⌘D) in the server's right-click menu; the menu no longer offers New Folder /
  RDP / SSH on a server.
- Properties: show and copy the password, copy the user name and the address. A saved password
  is removed by clearing the field and saving (no separate Delete button).

### Interface
- Scrollbars appear only while scrolling.

## Orkestro 1.6 — RDP features, VPN per folder, UI improvements

### RDP
- **Clipboard**: copy and paste text between the Mac and the server in both directions.
- **Modifier keys**: ⇧ ⌃ ⌥ ⌘ can send Shift / Ctrl / Alt / Win / nothing. By default ⌘ works as
  Ctrl (⌘C, ⌘V, ⌘A…). Global setting plus per-connection override. Keys pressed together with ⌘
  are released with it. While the session has focus, shortcuts like ⌘N / ⌘W go to the server
  instead of the Orkestro menu.
- **Fits the window**: the remote desktop resizes with the tab on the fly. When the size matches,
  it is drawn pixel for pixel — crisp on Retina.
- **Mouse wheel and trackpad**: fixed wheel steps (scrolling down used to be ~13% larger than up);
  trackpad movement is summed into whole wheel steps without acceleration; a mouse wheel gives one
  step per click; scrolling speed slow / normal / fast; horizontal scrolling.
- **Performance and graphics**: connection type LAN (with bandwidth auto-detect, one retry with
  auto-detect if the server rejects the connection). Font smoothing, desktop composition, visual
  styles, wallpaper, menu animations and full window drag — Default / On / Off globally and per
  connection. Graphics mode Auto (H.264) / No H.264 (RemoteFX) / Classic, inherited connection →
  folder → global.
- **Connection info** (right-click a tab): server and window size, scale, graphics mode, DPI and
  the performance flags actually sent, with a Copy button.
- **Reconnect** in the same tab; the server's **cursor** shapes are shown.

### VPN per folder
- A folder can bring up a VPN service from System Settings before its connections connect. A
  connection can follow its folder, go without VPN or use another VPN.
- The connecting screen shows the steps: VPN → server.
- Switching to another company's VPN asks first if open sessions would lose their connection.
- A VPN that Orkestro started is disconnected after the last session closes and on quit (both can
  be turned off in Settings → VPN). A green dot in the tab bar shows it; click it to disconnect.

### Interface
- The window remembers its size, position and full-screen state.
- Lower title bar and tab bar.
- The sidebar can be resized (drag its right edge; double-click to reset). Toolbar buttons that
  don't fit go into a "⋯" menu.
- **Copy Username / Copy Password** in the context menu and toolbar, plus a **Properties** button.
  The password goes straight to the clipboard without passing through the UI.
- Folder properties: name, graphics mode and VPN.

### Notes
- Clipboard, H.264, cursor, resize and VPN were built and unit-tested but could not be tried
  against a real server before release — please report anything odd (Connection info → Copy helps).

**Install:** open the .dmg and drag Orkestro to Applications. First launch: System Settings →
Privacy & Security → "Open Anyway".
