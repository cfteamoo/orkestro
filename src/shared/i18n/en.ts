// English UI strings (default language). ru.ts must have the same shape (checked by TypeScript).

export const en = {
  common: {
    ok: 'OK',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',
    done: 'Done',
    copy: 'Copy',
    copied: 'Copied',
    on: 'On',
    off: 'Off',
    unnamed: 'Untitled',
    loading: 'Loading…',
    error: 'Error',
    default: (v: string) => `Default (${v})`,
    resetToDefault: 'Reset to default',
    download: 'Download',
    later: 'Later'
  },

  /** Plural form for a count: one / few / many (English uses one and many). */
  plural: (n: number, one: string, _few: string, many: string) => (n === 1 ? one : many),
  bytes: { b: 'B', units: ['KB', 'MB', 'GB', 'TB'], decimal: '.' },

  menu: {
    about: 'About Orkestro',
    checkUpdates: 'Check for Updates…',
    settings: 'Settings…',
    file: 'File',
    newRdp: 'New RDP Connection',
    newSsh: 'New SSH Connection',
    newFolder: 'New Folder',
    importRdm: 'Import from Remote Desktop Manager…',
    exportRdm: 'Export to Remote Desktop Manager…',
    edit: 'Edit',
    rename: 'Rename',
    delete: 'Delete',
    view: 'View',
    toggleSidebar: 'Toggle Sidebar',
    github: 'Orkestro on GitHub'
  },

  tree: {
    open: 'Open',
    openAnother: 'Open Another Session',
    properties: 'Properties…',
    copyUsername: 'Copy Username',
    copyPassword: 'Copy Password',
    rename: 'Rename',
    duplicate: 'Duplicate',
    delete: 'Delete',
    empty: ['Nothing here yet.', '⌘N — new RDP connection,', '⇧⌘N — new folder.'],
    connected: 'Connected',
    copySuffix: 'copy',
    confirmDeleteFolder: (name: string) => `Delete folder “${name}”?`,
    confirmDeleteConnection: (name: string) => `Delete connection “${name}”?`,
    deleteInside: (n: number) => `\n\nIt contains ${n} more ${n === 1 ? 'item' : 'items'} — they will be deleted too.`
  },

  toolbar: {
    'new-rdp': 'New RDP Connection',
    'new-ssh': 'New SSH Connection',
    'new-folder': 'New Folder',
    properties: 'Properties',
    'copy-user': 'Copy Username',
    'copy-pass': 'Copy Password',
    delete: 'Delete',
    sort: 'Sort: A–Z / manual',
    settings: 'Settings',
    more: 'More',
    resize: 'Drag to change the width'
  },

  toast: {
    noUsername: 'No username set',
    usernameCopied: 'Username copied',
    passwordCopied: 'Password copied',
    noPassword: 'No password saved',
    passwordCopyFailed: 'Could not copy the password',
    empty: (what: string) => `${what}: empty`,
    copiedWhat: (what: string) => `${what} copied`
  },

  tabs: {
    copyUsername: 'Copy Username',
    copyPassword: 'Copy Password',
    reconnect: 'Reconnect',
    info: 'Connection Info',
    close: 'Close Tab',
    connectionError: 'Connection error',
    vpnTitle: (name: string) => `VPN “${name}” connected by Orkestro — click to disconnect`,
    vpnConfirm: (name: string) => `Disconnect VPN “${name}”?`
  },

  home: {
    search: 'Search by name, address or username',
    nothingFound: 'Nothing found',
    noConnections: 'No connections yet. ⌘N — create one.',
    total: (n: number) => `${n} ${n === 1 ? 'connection' : 'connections'}`
  },

  session: {
    connectingTo: (host: string) => `Connecting to ${host}…`,
    theServer: 'the server',
    vpnStep: (name: string) => `VPN “${name}”`,
    serverStep: (host: string) => `Server ${host}`,
    seconds: (n: number) => `${n} s`,
    failed: 'Could not connect',
    ended: 'Session ended',
    reconnect: 'Reconnect',
    copyText: 'Copy Text',
    close: 'Close'
  },

  prompt: {
    note: 'Used to sign in only; not saved.',
    username: 'Username',
    password: 'Password',
    connect: 'Connect'
  },

  app: {
    openFailed: 'Could not open the connections file',
    updateAvailable: (v: string) => `Version ${v} is available`,
    openDownloadPage: 'Open the download page?',
    masterPassword: 'Master password',
    unlock: 'Open',
    version: (v: string) => `Version ${v}`
  },

  rdm: {
    importFailed: 'Import failed',
    importDone: 'Import complete',
    counts: (f: number, r: number, s: number) => `Folders: ${f}, RDP: ${r}, SSH: ${s}.`,
    passwordsImported: (n: number) => `Passwords imported: ${n}.`,
    passwordsFailed: (n: number) => `Passwords that could not be read: ${n}.`,
    skipped: (name: string, type: string) => `Skipped “${name}”: type ${type} is not supported yet`,
    exportFailed: 'Export failed',
    exportDone: 'Export complete',
    saved: (n: number) => `File saved. Passwords written: ${n}.`,
    protectedFile:
      'This .rdm file was exported from Remote Desktop Manager with a password, and Orkestro cannot open such files. In RDM, export again without a password: passwords are still transferred.',
  },

  settings: {
    title: 'Settings',
    sections: {
      general: 'General',
      appearance: 'Appearance',
      list: 'Connection List',
      rdp: 'RDP',
      terminal: 'Terminal',
      vpn: 'VPN',
      toolbar: 'Toolbar',
      security: 'Security',
      updates: 'Updates'
    },
    language: 'Language',
    languageHint: 'Interface language.',
    theme: 'Theme',
    themes: { system: 'System', light: 'Light', dark: 'Dark' },
    icons: 'Icons',
    iconsHint: 'Color and weight of the icons in the connection list.',
    color: 'Color',
    systemColor: 'System',
    weight: 'Weight',
    order: 'Order',
    orderHint: 'Manual — by dragging.',
    sortAz: 'A–Z (folders, RDP, SSH)',
    sortManual: 'Manual',
    density: 'Spacing',
    compact: 'Compact',
    regular: 'Regular',
    contrast: 'Text contrast',
    high: 'High',
    normal: 'Normal',
    graphics: 'Graphics',
    graphicsHint:
      'For servers with stripes and “frozen” areas (e.g. Windows Server 2012 R2) — “No H.264” or “Classic”. Folders and connections can override it.',
    graphicsMode: 'Graphics mode',
    gfx: { auto: 'Auto (GFX + H.264)', noh264: 'No H.264 (GFX + RemoteFX)', classic: 'Classic (no GFX)' },
    retinaHint:
      'High DPI: the server gets the full Retina resolution and a Windows scale — thin, sharp text like Mac apps. More network traffic (4× the pixels). Off: sharp picture, but larger.',
    windowsScale: 'Windows scale',
    windowsScaleOff: 'Works when High DPI is on',
    windowsScaleHint: 'For High DPI mode',
    performance: 'Performance',
    performanceHint: 'Connection type LAN — otherwise Windows ignores these flags. A connection can set its own.',
    perf: {
      font: 'Font smoothing',
      comp: 'Desktop composition',
      themes: 'Visual styles',
      wallpaper: 'Desktop background',
      menuanim: 'Menu animations',
      fulldrag: 'Show window contents while dragging'
    },
    modifiers: 'Modifier keys',
    modifiersHint: 'What is sent to the server. By default ⌘ works as Ctrl (⌘C, ⌘V…). A connection can override it.',
    modNone: 'Nothing',
    scrolling: 'Trackpad scrolling',
    scrollingHint: 'Trackpad movement adds up to whole wheel “clicks”, without acceleration. A mouse wheel gives one step per click.',
    speed: 'Speed',
    speeds: { slow: 'Slow', normal: 'Normal', fast: 'Fast' },
    vpnHint: 'VPN is set on a folder (folder Properties). Here: what to do with a VPN that Orkestro brought up.',
    vpnAfterLast: 'Disconnect after the last session',
    vpnOnQuit: 'Disconnect when Orkestro quits',
    terminalHint: 'SSH terminal colors. A connection can choose its own in its properties.',
    termThemes: { app: 'Same as the app', dark: 'Always dark', light: 'Always light' },
    toolbarHint: 'Which buttons to show above the list, and in what order.',
    masterHint:
      'Passwords in the file are always encrypted. Without a master password the key is kept on this Mac; with it, the file can be opened on another Mac if you know the password.',
    enabled: 'On',
    turnOff: 'Turn Off',
    turnOn: 'Turn On',
    password: 'Password',
    again: 'Again',
    tooShort: 'Password is too short',
    mismatch: 'Passwords do not match',
    masterOn: 'Master password is on. It will be asked at the next launch.',
    masterOffConfirm: 'Turn off the master password? The file will open without a password on this Mac.',
    masterOff: 'Master password is off.',
    vaultFile: 'Connections file',
    location: 'Location',
    showInFinder: 'Show in Finder',
    updatesHint: 'New versions are published on GitHub Releases. To install: download the .dmg and drag Orkestro to Applications.',
    checkOnLaunch: 'Check at launch',
    checkNow: 'Check now',
    check: 'Check',
    checkFailed: 'Could not check',
    upToDate: 'You have the latest version'
  },

  conn: {
    newRdp: 'New RDP Connection',
    newSsh: 'New SSH Connection',
    tabs: { general: 'General', login: 'Login', display: 'Display', keyboard: 'Keyboard', vpn: 'VPN' },
    name: 'Name',
    namePlaceholder: 'From the address',
    address: 'Address',
    addressHint: 'Computer name or IP',
    copyAddress: 'Copy Address',
    addressWhat: 'Address',
    port: 'Port',
    termTheme: 'Terminal theme',
    loginHint: 'If the username or password is not set, Orkestro asks for it when connecting.',
    user: 'Username',
    userPlaceholderRdp: 'DOMAIN\\user or user',
    copyUser: 'Copy Username',
    userWhat: 'Username',
    domain: 'Domain',
    domainHint: 'Can be left empty: write DOMAIN\\user',
    password: 'Password',
    pwWillDelete: 'Will be removed when saved',
    pwSaved: 'Saved (encrypted)',
    pwNotSaved: 'Not saved',
    showPw: 'Show Password',
    hidePw: 'Hide Password',
    copyPw: 'Copy Password',
    pwWhat: 'Password',
    keyboardHint: 'What is sent to the server when Mac modifier keys are pressed.',
    vpnHint:
      'Before connecting, Orkestro brings up this VPN and waits for it. VPN is set on the folder; here you can go without it or choose another.',
    vpnFolder: (name: string | null) => `Same as folder (${name ?? 'none'})`,
    vpnNone: 'No VPN',
    vpnCustom: 'Another VPN',
    vpnService: 'VPN service',
    noVpns: 'No VPN in System Settings',
    choose: 'Choose…',
    notFound: (name: string) => `${name} (not found)`
  },

  folder: {
    rdpHint: 'For connections in this folder and in subfolders, unless they set their own.',
    vpnHint: 'Connections in this folder first bring up this VPN and wait for it. A connection can go without VPN or choose another.'
  },

  info: {
    title: (name: string) => `Connection info — ${name}`,
    server: 'Server',
    serverScreen: 'Server screen',
    window: 'Window (CSS px)',
    scale: 'Scale',
    pixelExact: '1:1 (pixel for pixel)',
    fitted: (p: number) => `${p}% (fitted)`,
    highDpiOn: (s: number) => `on, Windows scale ${s}%`,
    sentScale: 'Server scale (sent)',
    graphicsMode: 'Graphics mode',
    fromDefault: ' — default',
    fromFolder: ' — from folder',
    pipeline: 'Graphics pipeline',
    h264: 'H.264 offered',
    connType: 'Connection type',
    retried: ' (retried with auto-detect)',
    perfFlags: 'Performance flags (sent)',
    composition: 'Composition',
    dragContents: 'Window contents while dragging',
    colorDepth: 'Color depth',
    bits: (n: string) => `${n} bit`,
    yes: 'on',
    no: 'off'
  },

  files: {
    copiedOnServer: (label: string) => `Copied on the server: ${label}`,
    bigSet: (size: string, limit: string) => `${size} — more than ${limit}, download?`,
    notNeeded: 'Not Needed',
    downloading: (label: string) => `Downloading from the server: ${label}`,
    uploading: (label: string) => `Sending to the server: ${label}`,
    progress: (done: string, total: string) => `${done} of ${total}`,
    perSecond: (s: string) => `${s}/s`,
    downloaded: (label: string) => `Downloaded: ${label}`,
    pasteInFinder: 'Files are on the clipboard — paste in Finder (⌘V)',
    sent: (label: string) => `Sent to the server: ${label}`,
    failed: 'File transfer failed',
    items: (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`,
    filesCount: (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`,
    errors: {
      'server-changed': 'The server clipboard changed — download stopped',
      'list-unreadable': 'Could not read the file list from the server',
      'request-failed': 'Could not request the file from the server',
      'create-failed': 'Could not create the file in the temporary folder',
      'server-refused': 'The server did not send the file',
      'write-failed': 'Could not write the file (out of disk space?)',
      'temp-folder': 'Could not create a temporary folder',
      'not-downloaded': 'The files were not downloaded',
      'clipboard-failed': 'Could not put the files on the clipboard'
    } as Record<string, string>
  },

  vpn: {
    notFound: (name: string) => `VPN “${name}” was not found in System Settings`,
    switch: 'Switch',
    switchQuestion: (name: string) => `Switch VPN to “${name}”?`,
    switchDetail: (other: string, n: number) =>
      `“${other}” is connected now. Sessions opened through it (${n}) will lose their connection.`,
    switchCanceled: 'Connection canceled: VPN was not switched',
    timeout: (name: string, s: number) => `VPN “${name}” did not connect within ${s} s`
  },

  main: {
    windowClosed: 'the window is closed',
    connectionNotFound: 'connection not found',
    needUser: 'a username is needed',
    decryptFailed: 'could not decrypt the password',
    wrongPassword: 'Wrong password',
    helperStartFailed: (m: string) => `Could not start the RDP module: ${m}`,
    helperExited: (code: string) => `The RDP module exited (code ${code})`,
    importTitle: 'Import from Remote Desktop Manager',
    exportTitle: 'Export to Remote Desktop Manager'
  },

  vault: {
    wrongMaster: 'wrong master password',
    noKey:
      'the encryption key for this file was not found. If the file was moved from another Mac, turn on the master password on the old Mac and move the file again.',
    masterNotOn: 'the master password is not on',
    notOpen: 'the vault is not open',
    locked: 'the vault is locked',
    damagedJson: 'the file is damaged: not readable as JSON',
    damagedObject: 'the file is damaged: not an object',
    notOrkestro: 'this is not an Orkestro file',
    noSchema: 'no schema version',
    newerSchema: (n: number) => `the file was made by a newer Orkestro (schema ${n}); update the app`
  },

  updates: {
    noReleases: 'No releases found (the repository is private or has no releases yet).',
    githubStatus: (s: number) => `GitHub answered ${s}`,
    noConnection: (m: string) => `No connection to GitHub: ${m}`
  }
}
