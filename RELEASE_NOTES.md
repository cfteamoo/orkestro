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
