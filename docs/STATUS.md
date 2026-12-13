# Status

Kept up to date for the owner and for future sessions.

## Done

- **1.0 — foundation.** macOS window, folder/connection tree, `.orkestro` vault (JSON, AES-256-GCM
  passwords, optional master password with Argon2id), settings, update check, icon.
- **1.1 — SSH.** ssh2 + xterm sessions in tabs, TCP_NODELAY, live connections, Open Another Session,
  one-time credential prompt, terminal themes. Remote Desktop Manager (.rdm) structure import/export.
- **1.2–1.5 — RDP.** Helper process on FreeRDP 3 (`native/rdp-helper`), frames on a canvas in a tab,
  mouse/keyboard input. FreeRDP bundled into the app (no Homebrew needed). Fixed: wrong context
  size (black screen), missing OpenSSL legacy module (MD4 for NTLM/NLA). Build self-test checks MD4.
- **1.6 — RDP features, VPN, UI.**
  - RDP: clipboard (text), modifier mapping (Cmd → Ctrl by default, per-connection override, keys
    released with Cmd, menu shortcuts go to the server), live resize via Display Control with 1:1
    drawing on Retina, wheel fix (9-bit encoding) and trackpad accumulation with speed setting,
    LAN + performance flags + graphics modes with inheritance, Connection info, reconnect in the
    same tab, remote cursor.
  - VPN per folder: scutil/networksetup, steps on the connecting screen, switching with
    confirmation, auto-disconnect after the last session and on quit, green dot in the tab bar.
  - UI: window state restored, lower title bar, resizable sidebar with toolbar overflow, Copy
    Username / Copy Password, Properties for connections and folders.

- **1.7 — files through the clipboard, Retina, UI fixes.**
  - RDP clipboard files both ways (`native/rdp-helper/clipfiles.c`, MS-RDPECLIP file streams):
    server → Mac downloads into a temp folder (auto up to 10 MB, otherwise Download/Dismiss card)
    and puts the files on the Mac clipboard (NSFilenamesPboardType); Finder copies → server.
    Native tests: `native/rdp-helper/test.sh` (also run in the release build).
  - High DPI (desktop/device scale factor), themed connecting screen shared by RDP and SSH,
    Duplicate, cleaner context menus, reveal/copy credentials in Properties, auto-hiding scrollbars.

- **1.8 — fix.** White window on RDP connect in 1.7 (store selector returned a new object each
  render → endless re-render). Windows scale always visible in Settings → RDP.

- **1.9 — languages, .rdm passwords, smoother RDP.** UI dictionaries (`src/shared/i18n`, English
  default + Russian), .rdm passwords with RDM's built-in key (`src/main/rdm/codec.ts`, tested on
  the owner's sample exports in `src/main/rdm/fixtures`), clipboard between RDP sessions, whole-frame
  drawing (helper FRAME mark), no right-edge strip, High DPI cursor size, tab highlight and menu,
  Close on the ended/error screen, opaque connecting screen.

- **1.10 — import/export by folder, backups, tidy dialogs.** Two-step .rdm import (pick → dialog
  with destination and checked file folders), export of the whole tree or checked folders (paths
  start at the first exported folder), merge on re-import (folders by name, connections by name +
  address → updated). Daily backups with list/restore (`VaultStore.autoBackupIfDue`,
  `restoreBackup`). Folder menu Add ▸ submenu, Tools → Send Ctrl+Alt+Del, tab chips, list look and
  toolbar size settings, one row layout for all dialogs (`RowLayoutProvider`), SSH padding color.

- **1.11 — share files, Lucide, tab reordering.** `.orkestro-share` (src/main/share.ts,
  src/shared/share.ts) through the same import path as .rdm (plain passwords + extra settings in
  import records); unified File → Import; Lucide icons (lucide-react); Edit with pencil; tab drag;
  RDP login prompt with domain; fields flush right with icons inside; per-type icon colors;
  translated menu roles + AppleLanguages; even-click double clicks.

- **1.12 — RDP display, sound and security options, live icons.** Picture scale replaces the
  Windows scale (`remoteGeometry` in src/shared/rdp.ts derives the Windows scale from it; old
  values migrated in vault/format.ts), resolution, color depth, clipboard, sound (rdpsnd) and NLA
  options globally and per connection; filled green icons for open/opening connections; menu
  order; login prompt with labels and domain last.

- **1.13 — Collapse All, calmer live icons, tidier settings.** Toolbar v3 adds `collapse`
  (migration appends buttons per version), live icon = green outline + tint, symmetric log scale
  for the picture-scale slider, settings order.
- **1.14 — Home status line, hide Home, File → Add.** `showHome` setting + View menu item; tab bar
  leaves room for the traffic lights when the sidebar is hidden (not in full screen, via
  `app:full-screen`); `backups:status` / `backups:changed` (main remembers the last backup error);
  update check result kept in the store.
- **1.15 — SFTP, FTP and FTPS.** `src/main/files` (backends on ssh2 SFTP and basic-ftp behind one
  interface; manager with a per-session transfer queue, folder-aware transfers, open/edit through a
  temp folder with fs.watch upload-back), `FilesView` tab, FTP node type (`encryption`, `startDir`),
  SSH `cwd` for Open in Terminal, VPN list sorted. In-process SFTP server test (`sftp.test.ts`).
- **1.16 — SFTP & FTP settings.** `files*` settings and `ftpDefaultProtocol`; `encryption: 'sftp'`
  on file connections (kind 'ftp', shown as SFTP/FTP); parallel transfers (FTP client pool);
  upload name clashes (replace / ask / skip, top-level names); download folder; editor app;
  `pickDmg` for direct .dmg links in update checks.
- **1.17 — fixes, faster RDP, terminal, Electron 43.** Helper: RGBA tiles, event-driven stdin
  (no 8 ms poll), inbuf.c framing (up to 32 MB, oversized skipped; native test), SYNC and XMOUSE
  messages, console option. Main: FrameReader (no quadratic concat), quit/close confirmation,
  ⌘W = close tab, vault write queue + fsync + reported errors, VPN ensure serialized + cancel,
  15 s connect timeout, secret.ts (concealed clipboard, 60 s clear, active RDP session only),
  log.ts. Renderer: Caps Lock sync, DPR watcher, pointer capture, input by characters, terminal
  settings/search/links/WebGL, SSH bar after disconnect, friendly errors (shared/errors.ts).
  CI: FreeRDP version guard (native/rdp-helper/FREERDP_VERSION), release notes = latest section.
- **1.18 — clipboard images, Electron 45.** Electron 44+ asynchronous clipboard (W3C ClipboardItem)
  in `rdp/macclip.ts`: files as text/uri-list (NSFilenamesPboardType plist as a fallback), images as
  image/png. `rdp/pbwatch.ts`: an osascript (JXA) loop reads NSPasteboard.changeCount 4× a second, so
  the clipboard is read only after a copy; polling once a second when the watcher can't run or misses
  Orkestro's own write; another check when the window comes to the front. Images: the helper fetches
  the server's "PNG" format, else CF_DIB, only when there is no text; data requests go in a queue
  (responses carry no format id); the Mac image is offered as "PNG" (id 0xC0F2) and CF_DIB and asked
  from main per request (IMGREQ/IMGDATA, answered in order). `rdp/image.ts`: DIB → pixels (1–32 bpp,
  bit fields, V5 alpha) → PNG (own encoder, zlib off the main thread); Mac PNG → nativeImage →
  24-bit DIB over white. 30 MB limit, errors in the transfer card. When polling, two images in a row
  with the same pasteboard types can't be told apart (the second is not offered).
- **1.19 — server checks, steadier VPN connections, ⌘ as Ctrl, smaller app.** `main/trust.ts`: TLS (RDP, FTPS) and SSH
  host key checks, off by default (Settings + per-connection override). A CA-valid chain matching
  the host passes; otherwise the fingerprint is compared with the vault (vault schema 2: `trust`,
  an encrypted TrustEntry[]); new/changed → TrustCard in the tab; "remember" saves, otherwise
  accepted until quit. RDP: helper sets FreeRDP_ExternalCertificateManagement (check on) or
  IgnoreCertificate (off) — FreeRDP's ~/.config store is never written; VerifyX509Certificate sends
  CERT (17) and blocks on stdin for CERTOK (14); after a slow answer one retry without asking.
  FTPS: basic-ftp access() split so the certificate is checked before USER/PASS (ftps.test.ts with
  a tiny TLS FTP server). SSH/SFTP: ssh2 hostVerifier (async), readyTimeout 120 s while asking.
  SSH ⌘→Ctrl: renderer key handler + main before-input-event lets ⌘ through to the terminal except
  V, Q, comma, = − 0. Enter = main button in Modal (onEnter, capture phase). Tab right-click doesn't
  activate. Size: lucide-react/@xterm to devDependencies (app.asar 30 → 4 MB), framework locales
  other than en/ru removed in afterPack, electronLanguages en/en-US/ru. Release runner pinned to
  macos-15 (macos-26 jobs were not acquired for hours on 30.11.2026; the owner chose 15): sequoia
  bottles, so RDP needs macOS 15+ (1.18, built on macos-26, needed 26).
  VPN (`main/vpn.ts`): `ensure(name, session, host)` returns `{error, fresh}`. Before starting a VPN
  the route interface to the host is read (`route -n get`); after "connected" Orkestro polls until
  it changes (or appears), at most 5 s. `fresh` sessions retry once when the server never answered
  (the first try gives up after 8 s instead of 15, except FTP):
  SSH/SFTP through `main/net.ts` `dial()` (TCP errors ETIMEDOUT/ENETUNREACH/EHOSTUNREACH/…, not
  ECONNREFUSED), FTP around connect + greeting only, RDP in the helper (`retry=1`, only
  FREERDP_ERROR_CONNECT_FAILED / DNS_NAME_NOT_FOUND, which FreeRDP sets only in tcp.c) — nothing is
  sent before, so no password is tried twice; the tab's VPN step shows "trying again". A VPN in
  state "connecting" is waited for, not started again. Every VPN action is logged with the session.
  SshManager: an older client's events never touch a reconnected session; one error per failure.
  Menu shortcuts: main keeps one key owner (RDP view or ⌘→Ctrl terminal, by session id), released
  on blur, on hide/unmount, on session end and on any focus outside a session view (focusin in
  App) — a focused RDP tab closed with its × left setIgnoreMenuShortcuts(true) on in 1.18.
  The VPN list is cached in the store (read at start, refreshed when a dialog opens); the saved
  VPN shows while the first read is pending.
  Menu: Settings first in the app menu, About only in Help; the Help menu has no role 'help'
  and a zero-width space in its title, so macOS adds no search field (to be checked on a Mac).
  File connections are named FTP/SFTP in both languages (owner's choice).
  Notifications: one stack in App (fixed, bottom 60 px, right 12 px; clear of a 40–48 px Windows
  taskbar): toast on top, the active RDP tab's FileTransfer card below. File sets up to
  QUIET_TRANSFER_LIMIT (1 MB) get no card either way (download: a 'clear' instead of progress
  and done; upload: by the set's total), errors always show.
  Released 1 Dec 2026 after ~14 h in GitHub's macOS queue (macOS arm64 runners short; ~40 tries).
- **1.20 — small things.** The free tab-bar space after the tabs takes a dragged tab to the end
  (no-drag only while a tab is dragged, so it still moves the window; didn't work on macOS,
  replaced in 1.21). `vpnShowInTabBar` setting
  (default on) for the VPN indicator. "Password copied for 60 seconds". Workflows on
  actions/checkout@v6 and setup-node@v6 (Node 24).
- **1.21 — a VPN connected by hand counts too** (owner's report: such a VPN wasn't shown, wasn't
  disconnected after the last tab and wasn't switched with a question). `main/vpn.ts` has no
  "borrowed" VPNs any more: a VPN that is up (or connecting by itself) when a session needs it is
  taken over into `owned`, so it is stopped after the last session / on quit (same settings) and
  switched with a question. The tab bar and Home show every connected VPN from `scutil --nc list`
  (`refresh()`: every 3 s while the window is focused, every 15 s while only visible, on focus,
  and forced by the renderer at start through `vpn:refresh`); a VPN Orkestro stops leaves the bar
  at once (`hide()`), and a click disconnects any VPN. An owned VPN that went down with no session
  is dropped, so connecting it by hand later doesn't make quitting stop it. Switching (`switchTo`)
  asks all its questions first, then stops: Orkestro's VPNs (a question when sessions use them,
  none when no session is left, as before) and any other company VPN that is up
  (`companyVpns(nodes)`: folder VPNs and connections with their own VPN), always with a question
  ("It will be disconnected" when no session uses it). VPNs chosen nowhere (personal) stay.
  Tab drag no longer uses HTML5 drag and drop: macOS delivers no drops in `-webkit-app-region:
  drag` areas, and switching the free space to no-drag during the drag (1.20) didn't help (owner
  checked). Now pointer events on the tab (setPointerCapture, so moves and the release arrive
  over the drag area and outside the window; a drag starts after 4 px): the tab follows via
  translateX, `tabDrop.ts` (`dropTarget` from the tabs' boxes and the pointer x, past the last
  tab = end; `dropBefore` for moveTab) decides the place, Esc / window blur cancel, the × and
  Home don't start a drag.
  The 1.22 list went into 1.21 too (it had not been built yet; the owner asked):
  Keyboard to the chosen session: RdpView and FilesView focused themselves inside the mousedown
  that switched the tab, and the browser's default action then focused the clicked tab chip
  (→ body) or the tree. Now `focusSoon()` (renderer/focus.ts: requestAnimationFrame, skipped
  while a `[data-modal]` dialog is open) in RdpView, Terminal and FilesView, on `active` and on
  each `sessionFocus` request — `setActiveTab` raises one for every chosen session tab (tab chip,
  tree click on a live connection via focusNode, open of an already open connection), so the
  tab that is already shown takes the keyboard back too. Main's `rdpFocus` claims ⌘ shortcuts
  only for a ready session (`rdp.isReady`), so a connecting or ended tab keeps the menu.
  Tree follows the tabs: an effect in Main on activeTab / sessionFocus calls `revealNode`
  (selects the tab's node; `expandTo` in shared/tree opens collapsed folders above it and the
  change is saved; skipped while renaming).
  Scrollbars: the custom `::-webkit-scrollbar` makes Chromium use classic 8 px scrollbars that
  take layout width; `.scroll-stable` (`scrollbar-gutter: stable`) with 8 px less right padding
  on the tree and the file list (rows and header), `.scroll-stable-both` on Home's centered column.
  SSH "⌘ → Control" removed (owner: nano's ^O/^X are just Control; the mode also sent Ctrl+V with
  ⌘V): setting, per-connection override, terminal-keys.ts, the terminal key handler, ssh.cmdKeys
  IPC and main's ssh key owner / APP_KEYS. `migrate()` drops stale `sshCmdKey` and SSH `cmdKey`.
  `.github/workflows/retry-release.yml` (Linux, free): when the newest Release run's build was
  dropped with "not acquired" (no steps, that annotation), it reruns the failed jobs — on the
  Release run's completion and every 15 min as a fallback. Replaces the reruns done by hand or
  from a Claude session (which cost the owner's Claude usage).

- **1.22 — VPN menu and switching settings.** The tab-bar VPN button opens the shared ContextMenu
  under itself (new props `alignRight`, `width`; items `wrap` = up to two lines with line-clamp,
  `title`) with one item "Disconnect “X”" that disconnects at once; the old window.confirm (its
  buttons were never localized) and `tabs.vpnConfirm` are gone. Opens on mousedown with
  stopPropagation so a second press closes it. New settings `vpnSwitchOthers` and `vpnAskSwitch`
  (both default true): `VpnController.switchTo` returns at once when switching is off and skips
  `confirmSwitch` when asking is off; the second toggle is disabled while the first is off
  (`Toggle` got `disabled`).

- **1.23 — select arrows and your own icon color.** `select.mac-field` draws its own chevron
  (appearance:none, grey SVG background 10 px from the right, padding-right 30 px; the `!pr-6`
  classes are gone). Icon color index -2 = your own color: `iconCustomColor` and
  `typeCustomColors` (#rrggbb, '' = none), resolved by `paletteColor` (now in renderer/colors.ts,
  tested); the swatch row ends with a dot holding a hidden `<input type="color">` (the macOS Colors
  window in Electron — unverified on a Mac); changes are written 250 ms after the last one.

- **Checked by the owner on his Mac (4 Dec 2026): 1.19, 1.20, 1.21 and 1.22 work.** 1.23 is not
  checked yet.

- **1.24 — tabs, settings, notifications.**
  - VPN list: `scutil --nc list` cuts long names together with the closing quote; the parser takes
    the quote as optional, keeps spaces around names (they are part of the service name), and
    `fullName` also drops a half letter (U+FFFD) before matching by prefix. Tested with the
    owner's real lines.
  - SSH and SFTP keepalive 5 s × 2 (was 20 s × 3): a dropped link is noticed in ~10 s.
  - Window buttons: `shared/toolbar.ts` holds the toolbar metrics; `trafficLightPosition` y 15 for
    the 38 px row (measured 3 pt off at y 12 on the owner's screenshot), half of any extra row
    height on top; set on vault open and on every settings save (`setWindowButtonPosition`).
    Unverified on a Mac for the larger toolbar sizes.
  - Scrollbars 6 px; main.tsx drives `--sb-alpha` (hold 700 ms, fade 350 ms with
    requestAnimationFrame) because Chromium doesn't transition scrollbar styles. List paddings
    follow the 6 px track. Unverified on a Mac.
  - `--pane` (light #f5f5f7, dark = content) behind Home and the connecting screen.
  - Tabs `.tab-flat`: equal width (`flex-1 basis-0`, min 46 px), 1 px lines between, active =
    accent 10 % + 2.5 px inset underline; a 36 px window-drag strip after the tabs; VPNs in their
    own segment.
  - Settings: section row at the top (8 sections; old `toolbar`/`updates` names map to
    Appearance/General). `Row` hints are a full-width line under the row (no truncation).
  - Notifications: settings `rdpTransferCard`, `filesTransferPanel` (`TransferNotice` all / large
    / never, `showTransfer`), `rdpAutoDownloadMb` (0 = always ask), `notifyDownloads`,
    `dockProgress`. `ClipboardSync` takes the prefs and reports every step (shown or not) to
    `TransferWatch` (main/transfers.ts, tested), which drives `win.setProgressBar` and an
    Electron `Notification` when the window isn't focused (a file tab notifies once its last
    download is done). Notification and Dock unverified on a Mac.
  - Releases: built on the owner's self-hosted runner (`[self-hosted, macOS, ARM64]`; repository
    variable `MAC_RUNNER=github` goes back to macos-15); every release body starts with the line
    about the native app (added by release.yml).
  - First build on the owner's runner (`orkestro-electron`, MacBook Air, macOS 27): his Homebrew
    had FreeRDP 3.34.1, so FREERDP_VERSION moved to it. FreeRDP 3.34 refuses a whole server file
    list when a name contains `..` (3.33 dropped that entry) — the helper test accepts both. The
    Mac has no `gh`, so the .dmg goes up as an artifact and a Linux `publish` job creates the
    release. **Homebrew's libraries are built for macOS 27 there, so 1.24 needs macOS 27** (ld:
    "built for newer version 27.0"); the owner runs 27. An own FreeRDP build (below) would lower it.

- **1.25 — tab width, window buttons, settings size.** Tabs: `flex: 0 1 auto`, 46–220 px, the
  drag strip after them takes the rest (min 36 px). Window buttons: measured on the owner's 1.24
  screenshots (medium y 16, large y 18) the buttons' centre was 3 pt below the icons'; the centre
  is 7 pt below `y`, so `y = icon centre − 7` (icon centre = row height / 2, 6 pt higher with
  labels). The small toolbar was removed (`migrate` turns 'small' into 'medium'). Settings dialog
  620 × 650 (Orkestro X's size). Release builds are back on GitHub's macos-15 (Homebrew bottles
  for Sequoia, so macOS 15+); `MAC_RUNNER=self` uses the owner's Mac.

- **1.26 — VPN drop, company on tabs, no repeat downloads.**
  - `VpnController.refresh()`: an owned VPN that is down (or gone) with sessions → `dropped(name,
    sessions)`; `disconnect()` from the tab bar too; `own()` bumps `checks` so a check started
    before the VPN came up can't report it down. main `endForVpn` closes the session silently and
    sends status `closed` with `vpn: name`; the overlay / SSH bar say "VPN … is off — the
    connection was lost" with Reconnect. Check intervals unchanged (owner's choice: 3 s / 15 s /
    none when hidden).
  - `ClipboardSync`: per session the list last downloaded and the clipboard state
    (`remoteSeq:macChanges`); the same list announced again with the clipboard unchanged →
    `filesDismiss`, nothing shown (same idea as Orkestro X 0.10).
  - `shared/tabCompany.ts` (tested): company = parent folder; modes always / same (default) /
    never, width 60/90/140/whole (tab stays ≤ 220 px), plain names. Drawn at the top right of the
    tab (9.5 px, 7 px from the right, as in Orkestro X 0.40); an invisible copy widens short tabs.
    Settings → Appearance → Tabs. Unverified on a Mac.

- **Orkestro for Windows 0.1** (owner, 5 Dec 2026: x64, Windows 10 and 11, step by step — 0.1
  without RDP and VPN, 0.2 RDP, 0.3 VPN and the clipboard with files; separate pre-releases
  `win-v0.N`; unsigned; installs without admin rights; same connection file).
  - main: `IS_MAC`; Windows window = default frame + menu row (`titleBarStyle` only on macOS); menu
    without the app and Window menus, Settings / Check for Updates / Exit in File, app shortcuts
    Ctrl+Shift+… so Ctrl keys stay with the terminal, Edit roles shown but not registered;
    `VpnController` only on macOS; `rdpOpen` refuses on Windows; accent via `accent-color-changed`;
    `app.setAppUserModelId` for notifications; editor .exe for Edit in file tabs.
  - Updates: Windows looks for the newest `win-v` release (`pickWindowsRelease`, `pickExe`).
  - renderer: `platform.ts` (`IS_WIN`, `mod()`, `keyLabel()`), `.win .drag` no-drag, no room for
    traffic lights, Segoe UI / Cascadia fallbacks, terminal Ctrl+Shift+C / V, RDP opens a notice.
  - Wording: `shared/i18n/windows.ts` overlays the Mac-specific strings (⌘, Finder, .dmg, this Mac).
  - Build: `windows/VERSION`, `release-windows.yml` (windows-latest; version set to 0.N.0 in the
    build only; NSIS oneClick per-user), publish job on Linux; `release.yml` now runs only when
    `package.json` changes; `test.yml` also runs the tests on Windows.
  - Unverified on Windows: everything visual and the installer.

- **Orkestro for Windows 0.2 — RDP and the installation wizard** (owner: the wizard goes with RDP).
  - Helper on Windows: MinGW gcc against MSYS2 UCRT64 FreeRDP (3.33.1 there; the macOS build
    uses Homebrew's 3.34.1). `#ifdef _WIN32` in helper.c: binary pipes (`_setmode`), a stdin
    reader thread + event instead of `CreateFileDescriptorEvent`, OpenSSL called directly
    (`OSSL_PROVIDER_try_load`, modules from `<exe>\libs\ossl-modules`); `mkdir` without mode in
    clipfiles.c. macOS code unchanged (built and tested on Linux too).
  - `bundle_win.sh`: the helper + its MSYS2 DLLs (ntldd) next to it, legacy.dll; checks it starts
    with MSYS2 out of PATH and `--selftest` (MD4). `electron-builder` puts `dist` in resources\rdp
    (`win.extraResources`); `RdpManager` spawns `ork-rdp-helper.exe` with `windowsHide`.
  - RDP keys on Windows: identity (`cmd` = Win key); modifier settings hidden.
  - Installer: NSIS assisted (`oneClick: false`), per-user, folder can be changed, a welcome page and
    a shortcuts page (`build/installer.nsh`, our shortcuts, removed on uninstall), run at the end,
    English / Russian by the Windows language.
  - Unverified on Windows: everything (the owner checks on an x64 PC).

- **Release 403 (1.26, 5 Dec 2026).** `gh release create` with `--target <commit>` fails with HTTP 403
  "Resource not accessible by integration" when that commit's workflow files differ from the
  current ones: GITHUB_TOKEN may not change workflows, and a new tag on such a commit counts as
  one. 1.26 was built from 5c412c3, then workflows changed before it could publish. `release.yml`
  got a publish-only path (`workflow_dispatch` input `dmg_run`: take another run's .dmg artifact)
  that tags the dispatch's own commit; 1.26 was published that way.

- **Orkestro for Windows 0.3 — RDP fix, VPN, clipboard files.**
  - 0.2 RDP never connected: no `WSAStartup` in the helper (getaddrinfo fails with 8 even for an
    IP). Fixed; `bundle_win.sh` now connects to 127.0.0.1:1 and requires `CONNECT_FAILED`, not
    `DNS_NAME_NOT_FOUND`.
  - `powershell.ts`: one PowerShell (`-Sta -Command -`) kept open, a line per question with an end
    marker, UTF-8 output, non-ASCII arguments as base64 (`psString`); Windows-only test.
  - `vpnWin.ts`: Get-VpnConnection (+ -AllUserConnection) → services; `rasdial "name"` to start
    (no saved sign-in → `rasphone -d` window), `rasdial name /disconnect`, Find-NetRoute for the
    route. `VpnController` runs on Windows too with these ops.
  - `rdp/winclip.ts`: file drop list via System.Windows.Forms.Clipboard in that PowerShell
    (polled each second while RDP runs), Set-Clipboard -LiteralPath for downloaded files; text and
    images as on the Mac.
  - Unverified on Windows: VPN with the owner's L2TP connections, clipboard files.

- **Orkestro for Windows 0.4.** `native/windows-vpn/vpn.c` → `orkestro-vpn.exe dial <name>`:
  RasGetEntryDialParamsW (default, user and all-users phonebooks; the password comes back as a
  handle) + synchronous RasDialW; prints ok / no-password / error <code>; static MinGW build,
  shipped in resources\vpn. `rasdial name` failed with 691 for VPNs made in Settings. Fallback
  stays `rasphone -d`. Icon: `build/icon.ico` with 10 sizes (PIL Lanczos). Task Manager name: the
  Windows build sets the package description to "Orkestro". Helper renamed on Windows to
  `orkestro-rdp-helper.exe` (owner: no abbreviations; macOS rename asked, not answered yet).

- **Orkestro for Windows 0.5.** Owner's log (0.3–0.4): 26 s from "open" to "start VPN", 20 s to
  learn the VPN was up, 10 s route wait — every PowerShell answer took seconds and the clipboard
  poll queued in the same PowerShell. `orkestro-vpn.exe` got `list` (RasEnumEntries over all
  phonebooks, VPN entries only, RasEnumConnections + RasGetConnectStatus → JSON lines) and `route`
  (GetBestInterfaceEx → interface alias); vpnWin.ts uses it for list / status / route. PowerShell
  now only for the clipboard. Icon: icon.png cropped to the visible square (+2 %) for Windows,
  14 sizes.

- **1.27 (macOS) and Windows 0.6.** Defaults (owner, 5 Dec 2026): rdpGfx noh264, rdpHighDpi on,
  rdpPerf only font, rdpSound off, terminalTheme dark, toolbar [settings, collapse, properties,
  copy-user, copy-pass], showHome off, filesTransferPanel never. Empty main area (Home off, no tabs):
  `connectionStats` line (RDP / SSH / SFTP = ftp+sftp / FTP; no folders). macOS helper renamed
  `orkestro-rdp-helper` (build.sh, bundle step, afterPack, manager). Windows: `titleBarStyle:
  'hidden'` + `titleBarOverlay` (colours follow nativeTheme), the tab bar keeps room with
  `env(titlebar-area-*)`, ☰ `WinMenuButton` (sidebar toolbar, or the tab bar when the sidebar is
  hidden) pops `popupMenu()` (File items, Edit/View/Tools/Help, Settings/Updates/Exit); Alt alone
  opens it (not in RDP canvas / terminal); drag regions on again; tabs 180 px with a right ×;
  Settings: Windows card title, High DPI, no text rendering / Option as Meta rows.

- **1.28 / Windows 0.7.** The 1.27 empty area (Home off, no tabs) had `drag` over the whole main
  pane: Electron's drag regions take clicks even under dialogs → Properties / Settings / menus
  could not be clicked. Removed; the modal overlay and context menus are `no-drag` too. Grey
  (`--pane`), and the spacer's left line only after a tab. Windows settings `tabWidthMode`
  (dynamic default / fixed 180 px) and `tabCloseSide` (right default / left on hover), shown only on
  Windows.

## Waiting for the owner

- **1.29 / Windows 0.8.** Backup restore on Windows asked for a master password that was never set:
  old backups in `Documents/Orkestro/Backups` were encrypted with an earlier `vault.key` (the key
  lives in userData, the backups don't). `restoreBackup` now checks the backup opens with the key
  (or has a master password) before it backs up and replaces the current file; `listBackups`
  returns `access` ('key' | 'master' | 'otherKey' | 'damaged') and Settings marks such copies and
  turns their Restore off.
- **Windows 0.9.** Grey tab bar (`--win-tabbar`, light `#e1e2e6`, dark unchanged). Windows'
  buttons (`titleBarOverlay`) take its colour from `shared/winTitleBar.ts` and are 37 px tall, so
  the bar's bottom line (inside its 38 px) runs under them. `Modal` tells the main process when the
  first dialog opens and the last one closes (`app:dialog-shown`); the buttons are then darkened by
  the same 25% black as the backdrop. macOS unchanged.
- **1.30 / Windows 0.10.** Toolbar editor as in Orkestro X (`ToolbarEditor`: only buttons that
  are on, icon + arrows + switch, Add button menu with the rest). Defaults (owner): `filesConflict`
  'ask', `filesShowHidden` true, `filesParallel` 4, `vpnAskSwitch` false. Windows: `Modal` keeps
  below `WIN_BUTTONS_HEIGHT` (paddingTop, shorter maxHeight), Tabs settings start with Tab size and
  Close button, `languageHint` empty (Mac Edit menu items).
- **1.31 / Windows 0.11.** Appearance → Theme (`ThemeSettings`, first): `sidebarColor` (default
  'white', owner's choice) / `tabBarColor` (default 'standard') with own colours, Windows
  `tabBarFullWidth`. `shared/theme.ts` works the colours out (light theme only for the sidebar;
  dark tab bar colours kept 30% darker in the dark theme; white text below luminance 0.179; a
  visible line `#cfd0d4` at a light sidebar's edge). The renderer sets `--sidebar` on <html>
  (`useChromeEffect`), the bar and, in full width, the sidebar's top row get the colour and
  white-text variables (`tabBarVars`); Windows' buttons get it through `app:tab-bar-color`.
- **1.32 / Windows 0.12.** Root cause of the Windows restore failures: `createNew()` wrote a new
  `vault.key` whenever the connections file was missing, so all earlier backups stopped opening.
  Now `ensureKey()` keeps the existing key; a key that is replaced or removed (master password
  on/off) is kept in `vault.key.old` ("<date> <base64>" per line); `restoreBackup`, `open` and
  `listBackups` try those keys and re-encrypt with the current one (`rekeyFile`). Mac: no second
  white tab bar swatch.
- **1.33 / Windows 0.13.** Restore (owner's choice): a backup made with an old key is written as
  it is and `makeCurrentKey` makes that key `vault.key` (the previous one goes to `vault.key.old`
  first); `open()` does the same for a file with an old key. Theme rows: two neutrals + blue,
  purple, pink, red, orange, yellow, green + own (`migrateThemeColors` turns mint/lavender/sand and
  teal/graphite into own colours; 'accent' still resolves). Standard tab bar `#e1e2e6` on the Mac
  too. The Order card is titled “Connection list”.
- **1.34 / Windows 0.14.** Keys rule (owner): a key is never deleted, a replaced one goes to
  `vault.key.old`; the one exception is turning the master password on. `enableMasterPassword`
  re-encrypts every backup that the current or old keys open (`prepareBackups`: temp file, read
  back, every secret checked; `commitBackups`: rename), then the file, then deletes `vault.key` and
  `vault.key.old`. `disableMasterPassword`: one new key, backups the password opens move to it.
  New `changeMasterPassword(current, new)` (WrongPasswordError on a wrong current one), Settings →
  Security → Change Password. Windows: the update bar is rendered under the tab bar (`Main below`).
- **1.35 / Windows 0.15 — Orkestro Classic.** The owner renamed the Electron app (the new Orkestro
  for Windows is WinUI, cfteamoo/orkestro-w): `shared/app.ts` APP_NAME, `app.setName`, explicit
  userData / logs paths, Documents folder, temp folders, appId and AppUserModelId
  `com.cfteamoo.orkestro-classic`, helpers `orkestro-classic-rdp-helper` / `orkestro-classic-vpn.exe`,
  log `orkestro-classic.log`, installer shortcuts and artifact names, release titles, UI strings
  (except the shared file format words). No data migration (owner re-imports). Windows ☰ menu is
  drawn by the window (`ContextMenu` with keys; items from `popupMenuEntries`, run by
  `clickPopupItem`, roles included).
- **Windows 0.16 — Style.** `uiStyle` 'windows' (default) | 'macos', Windows only (Appearance → Theme,
  first row). `useWinStyle()`; `<html>.win-style` (useChromeEffect) drives CSS for fields, buttons,
  dialogs and scroll bars (styles.css end); `Toggle`, `ContextMenu` and the tree's selection draw the
  Windows 11 look themselves. The Mac never gets .win-style.
- **Windows 0.17 — Windows style, part 2** (all under `.win-style` / `useWinStyle`): settings with a
  left section column (780 px wide, no bar on the chosen section); dialogs `--group-bg #f3f3f3`,
  cards `#fbfbfb` + 1 px frame (`[data-card]`); tabs as Windows tabs (`.tab-flat` CSS: chosen tab in
  `--content` over the bar's line, `--tab-text*` restores colours on dark bars); menus like the WinUI
  app (left column 36 px, rows 30 px, ›); notification cards (`noticeCardStyle`), buttons across;
  tree selection without the bar.
- **Windows 0.18.** Windows-style tabs without the 6 px top margin (full row height); Windows-style
  menus compact: rows 22 px, 12 px text, left column 22 px (the owner wanted them denser, not like
  WinUI's taller ones). The owner declined 12 px text everywhere.
- **1.36 / Windows 0.19.** `disableMasterPassword(current)` checks the current password
  (WrongPasswordError), Security shows a Current password field instead of a confirm. Windows style:
  `[data-card] [data-row-label]` and the section column 14 px; `.tabs-rest` without its left line.
  Later (owner postponed): Windows-style menu text back to 13 px (0.18 made it 12).
- **1.37 / Windows 0.20** (1.36 was never released: Homebrew had FreeRDP 3.34.2, the build's version
  check stopped it; `FREERDP_VERSION` is now 3.34.2). `helper.c` no longer sends FreeRDP's blank
  (white-filled, `gdi_CreateCompatibleBitmap`) screen buffer: `ork_post_connect` sends only SIZE,
  `ork_desktop_resize` SIZE only for a new size (FreeRDP also calls it when GFX starts) — as Orkestro
  X 0.79. `RdpView` keeps `SessionOverlay` (`holdConnecting`) until the first frame (5 s at most
  after ready); its background is black. Missing username/password: `openWithPrompt` opens the tab
  with `waiting: 'probe'` (Main shows only `SessionOverlay`), `net:probe` brings up the VPN for that
  session id and makes a TCP handshake (`probeServer`, retry after a fresh VPN), then the prompt
  (`PendingConnect.tabId`, `waiting: 'login'`); `connectWith` starts the session in that tab,
  `cancelConnect` closes it; Reconnect on a waiting tab checks again. Folder `vpnMode: 'none'` stops
  inheritance (`folderVpn`); `FolderDialog` offers "Same as the folder above (…)" / No VPN
  (`VPN_OFF`) on subfolders. `treeDragLocked` (Settings → Connection list) makes tree rows not
  draggable.
- **SSH and SFTP login with a key (later; the owner has no key-only servers now)**: decided —
  only an explicit choice per connection (Password / Key), no automatic trying of the Mac's
  keys (rejected keys count as failed logins on some servers); the key stays a file in `~/.ssh`
  and the connection keeps its path (file picker), not a copy in the vault; an optional
  passphrase is stored encrypted like passwords and asked once if missing; on connect the key,
  then the saved password if any; clear errors (file missing, wrong passphrase, key rejected).
  A key on a folder (inherited like VPN) only helps when companies issue different keys —
  probably not needed. ssh2 already supports keys; ~250–400 lines with tests.
- **.rdm files exported with a password** (Devolutions Crypto container): detected and explained,
  not imported. Exports without a password work with passwords.
- **Testing 1.19 on real servers**: server checks (RDP, FTPS, SSH/SFTP), ⌘ as Ctrl, clipboard
  images and files, the clipboard watcher, High DPI, H.264/RemoteFX, cursor, resize and VPN (route
  wait, the second try, `route -n get` output on macOS 27) could only be compiled and unit-tested
  here, not run against a server or on a Mac. The VPN log lines should show whether the SSH drops
  seen in 1.18 (EADDRNOTAVAIL / ENETUNREACH) come from the VPN reconnecting.
- **RDP local devices (later)**: smart card / e-signature token redirection (default off, global and per
  connection); COM ports only if FreeRDP on macOS supports them.
- **Local terminal** (node-pty, native; builds on macOS).
- **Auto-reconnect** (review item 12): after Mac sleep, Wi-Fi change or a VPN blip, reconnect RDP
  (FreeRDP can return to the same Windows session) and SSH automatically. Worked out with the owner:
  wait for the network, bring the folder's VPN back once for all its sessions, backoff 2/5/10/20/30 s
  up to ~10 min, not after logoff / admin disconnect / another user / wrong password. Open
  questions: keep a one-time password in memory for the tab, reconnect after a long sleep or not,
  setting on by default (global + per connection).
- **Own FreeRDP + minimal FFmpeg build** — together with the Windows version. Homebrew's libraries
  are built for the runner's macOS (15 now, so the helper may not start on 13–14; the runner is
  pinned so this doesn't move by itself) and bring ~20 MB of FFmpeg encoders and X11 that RDP
  doesn't use (helper 44 MB → ~15 MB). The owner doesn't need macOS 13–14.
- **File tab, later**: drag files out to Finder; Open SFTP from an SSH tab in the terminal's current
  folder (opens in home now); FTP checked only through the library — not yet against a real server.
- **Quick connect from the Home search (later)**: an address with no matches offers RDP (Enter) and
  SSH (Option-Enter); `user@host` or `:22` puts SSH first, `:3389` RDP. Opens a session tab without a
  tree entry, with a "Save as connection" button that opens the new-connection dialog prefilled.
  Mockup approved by the owner.
- **Company activity on Home (later)**: a table of top-level folders (companies) with server count,
  connections today and over the last 7 days, sorted by activity; a row click reveals the folder.
  Daily counts per connection stored inside the encrypted vault (kept 7 days, part of backups, never
  exported). Counted: successful connects, including Open Another Session; not auto-reconnects or
  failed attempts. Sort order still to be decided.
- **Windows-style menu text 13 px (later; the owner postponed it, 7 Dec)**: 0.18 made the compact menus
  12 px; the owner wanted the text left as it was. Rows stay 22 px.
- **RDP memory (later; the owner will come back to it)**: on Windows at 3200×2000 with High DPI
  one RDP tab's `orkestro-rdp-helper.exe` takes ~330 MB (Orkestro in all ~440 MB). Likely the
  progressive codec's per-tile state (no H.264) plus the GFX cache. Ideas: `FreeRDP_GfxSmallCache`
  (≤1024 cache slots, ~16 MB instead of ~85 MB; a bit more traffic) and a log line with the
  helper's memory a minute after connecting. First check: High DPI off should give ~¼.
- **Windows version (later)**: for the owner's Windows laptop and maybe colleagues. Stages: (1) tree,
  vault, backups, SSH, import/export, in-window menu, Windows title bar; (2) RDP helper on FreeRDP for
  Windows (pipes instead of fds, CF_HDROP clipboard files); (3) VPN via rasdial / PowerShell. NSIS
  installer from GitHub Actions; code signing certificate to avoid SmartScreen warnings for colleagues.
  Open question: same connections on both laptops (shared vault file vs export/import).
