import { create } from 'zustand'
import type { TreeNode, Settings, NodeKind, FolderNode, RdpNode, SshNode } from '@shared/model'
import { DEFAULT_SETTINGS } from '@shared/model'
import type { VaultInfo, AppInfo, SshStatusEvent, RdpFileEvent, RdmPicked, UpdateInfo } from '@shared/ipc'
import { removeNode, moveNode, nextOrder, newId, descendantIds } from '@shared/tree'
import { strings } from '@shared/i18n'

export type SessionStatus = 'connecting' | 'ready' | 'closed' | 'error'

export interface Tab {
  id: string // also the session id
  kind: 'home' | 'ssh' | 'rdp'
  nodeId?: string
  title: string
  status?: SessionStatus
  statusMessage?: string
  /** Bumped on reconnect: the view remounts and reopens the same session id. */
  seq?: number
  /** Negotiated connection settings from the RDP helper (key=value lines). */
  info?: string
}

export interface PendingConnect {
  nodeId: string
  kind: 'rdp' | 'ssh'
  name: string
  /** Saved values shown in the prompt (editable for this connection only). */
  username: string
  domain: string
  needPassword: boolean
}

const api = () => window.orkestro

type Phase = 'loading' | 'locked' | 'error' | 'ready'

interface State {
  phase: Phase
  vault: VaultInfo | null
  appInfo: AppInfo | null
  nodes: TreeNode[]
  settings: Settings
  accent: string
  selectedId: string | null
  renamingId: string | null
  /** Node open in the properties dialog. */
  editingId: string | null
  /** Newly created connection: removed if the dialog is cancelled. */
  draftId: string | null
  settingsOpen: boolean
  aboutOpen: boolean
  sidebarVisible: boolean
  /** Window in full screen: no traffic lights to leave room for. */
  fullScreen: boolean
  /** Result of the quiet update check on launch (null until checked or when it is off). */
  updateInfo: UpdateInfo | null
  /** Section the settings dialog opens on. */
  settingsSection: string | null
  query: string
  notice: { title: string; lines: string[]; tone: 'ok' | 'warn' | 'error' } | null
  tabs: Tab[]
  activeTab: string
  pendingConnect: PendingConnect | null
  toast: string | null
  infoTabId: string | null
  /** VPN step shown on the connecting screen, per session. */
  vpnSteps: Record<string, { name: string; done: boolean }>
  /** VPN services currently up because Orkestro started them. */
  activeVpns: string[]
  /** Clipboard file transfer per RDP session (offer, progress, result). */
  fileTransfers: Record<string, Exclude<RdpFileEvent, { kind: 'clear' }>>

  setFileTransfer(e: RdpFileEvent): void

  init(): Promise<void>
  /** Import dialog for an .rdm file (target folder preset, null = root). */
  importFlow: { picked: RdmPicked; target: string | null } | null
  /** Export dialog: format and, from a folder's menu, the folders checked in advance. */
  exportFlow: { format: 'rdm' | 'share'; folderIds?: string[]; name?: string } | null
  importRdm(target?: string | null): Promise<void>
  runImport(target: string | null, checked: string[] | null): Promise<void>
  /** Password of a picked .orkestro-share file; returns an error text or null. */
  unlockImport(password: string): Promise<string | null>
  exportRdm(): void
  exportShare(folderId?: string): void
  runExport(folderIds: string[] | null, name?: string): Promise<void>
  runExportShare(folderIds: string[] | null, password: string, name?: string): Promise<void>
  /** Export one folder with everything in it. */
  exportFolder(folderId: string): void
  dismissNotice(): void
  showToast(text: string): void
  reconnectTab(id: string): void
  setTabInfo(id: string, text: string): void
  setInfoTab(id: string | null): void
  setVpnStep(sessionId: string, step: { name: string; done: boolean } | null): void
  copyUsername(nodeId: string): void
  copyPassword(nodeId: string): Promise<void>

  openOrFocusSsh(nodeId: string): void
  openAnotherSsh(nodeId: string): void
  openRdp(nodeId: string): void
  connectWith(username: string, password: string, domain?: string): void
  cancelConnect(): void
  setActiveTab(id: string): void
  /** Move a tab before another one (null = to the end). Home always stays first. */
  moveTab(id: string, beforeId: string | null): void
  closeTab(id: string): void
  setTabStatus(e: SshStatusEvent): void
  liveNodeIds(): Set<string>
  unlock(password: string): Promise<string | null>
  select(id: string | null): void
  setQuery(q: string): void
  setRenaming(id: string | null): void
  openEditor(id: string | null): void
  setSettingsOpen(v: boolean, section?: string): void
  setAboutOpen(v: boolean): void
  toggleSidebar(): void
  toggleHome(): void

  addFolder(): void
  addConnection(kind: Exclude<NodeKind, 'folder'>): void
  updateNode(node: TreeNode): void
  commitDraft(): void
  cancelDraft(): void
  rename(id: string, name: string): void
  /** Copy a connection with all its settings (password included), placed right after it. */
  duplicate(id: string): void
  remove(id: string): void
  move(id: string, parentId: string | null, beforeId: string | null): void
  toggleFolder(id: string, collapsed?: boolean): void
  /** Collapse every folder; a selection inside moves to its top-level folder. */
  collapseAll(): void
  updateSettings(patch: Partial<Settings>): void
}

function persist(nodes: TreeNode[]): void {
  void api().vault.saveNodes(nodes)
}

/** One-time username/password for a session (from the connect prompt). The view takes and removes them. */
type Creds = { username?: string; password?: string; domain?: string }
const pendingCreds = new Map<string, Creds>()
export function takeCreds(sessionId: string): Creds {
  const c = pendingCreds.get(sessionId) ?? {}
  pendingCreds.delete(sessionId)
  return c
}

function startSessionTab(
  set: (p: Partial<State>) => void,
  get: () => State,
  node: SshNode | RdpNode,
  creds: Creds
): void {
  const id = newId()
  pendingCreds.set(id, creds)
  const tab: Tab = { id, kind: node.kind, nodeId: node.id, title: node.name || node.host, status: 'connecting' }
  set({ tabs: [...get().tabs, tab], activeTab: id })
}

/** Where a new node goes: into the selected folder or next to the selected connection. */
function insertParent(nodes: TreeNode[], selectedId: string | null): string | null {
  const sel = nodes.find((n) => n.id === selectedId)
  if (!sel) return null
  return sel.kind === 'folder' ? sel.id : sel.parentId
}

function expandAncestors(nodes: TreeNode[], parentId: string | null): TreeNode[] {
  if (!parentId) return nodes
  return nodes.map((n) => (n.id === parentId && n.kind === 'folder' ? { ...n, collapsed: false } : n))
}

export const useStore = create<State>((set, get) => ({
  phase: 'loading',
  vault: null,
  appInfo: null,
  nodes: [],
  settings: { ...DEFAULT_SETTINGS },
  accent: '#007aff',
  selectedId: null,
  renamingId: null,
  editingId: null,
  draftId: null,
  settingsOpen: false,
  aboutOpen: false,
  sidebarVisible: true,
  fullScreen: false,
  updateInfo: null,
  settingsSection: null,
  query: '',
  notice: null,
  tabs: [{ id: 'home', kind: 'home', title: 'Home' }],
  activeTab: 'home',
  pendingConnect: null,
  toast: null,
  infoTabId: null,
  vpnSteps: {},
  activeVpns: [],
  fileTransfers: {},
  importFlow: null,
  exportFlow: null,

  setFileTransfer(e) {
    set((s) => {
      const fileTransfers = { ...s.fileTransfers }
      if (e.kind === 'clear') delete fileTransfers[e.sessionId]
      else fileTransfers[e.sessionId] = e
      return { fileTransfers }
    })
  },

  setVpnStep(sessionId, step) {
    set((s) => {
      const vpnSteps = { ...s.vpnSteps }
      if (step) vpnSteps[sessionId] = step
      else delete vpnSteps[sessionId]
      return { vpnSteps }
    })
  },

  reconnectTab(id) {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === id ? { ...t, status: 'connecting', statusMessage: undefined, seq: (t.seq ?? 0) + 1 } : t
      ),
      activeTab: id
    }))
  },

  setTabInfo(id, text) {
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, info: text } : t)) }))
  },

  setInfoTab: (infoTabId) => set({ infoTabId }),

  dismissNotice: () => set({ notice: null }),

  showToast(text) {
    set({ toast: text })
    const shown = text
    setTimeout(() => {
      if (get().toast === shown) set({ toast: null })
    }, 1600)
  },

  copyUsername(nodeId) {
    const n = get().nodes.find((x) => x.id === nodeId)
    if (!n || n.kind === 'folder') return
    const L = strings(get().settings.language)
    if (!n.username) return get().showToast(L.toast.noUsername)
    const text = n.kind === 'rdp' && n.domain ? `${n.domain}\\${n.username}` : n.username
    void window.orkestro.app.copyText(text).then(() => get().showToast(L.toast.usernameCopied))
  },

  async copyPassword(nodeId) {
    const r = await window.orkestro.vault.copyPassword(nodeId)
    const L = strings(get().settings.language)
    get().showToast(r.ok ? L.toast.passwordCopied : r.error === 'no password' ? L.toast.noPassword : L.toast.passwordCopyFailed)
  },

  setActiveTab: (activeTab) => set({ activeTab }),

  moveTab(id, beforeId) {
    if (id === 'home' || id === beforeId) return
    const tabs = get().tabs
    const tab = tabs.find((t) => t.id === id)
    if (!tab) return
    const rest = tabs.filter((t) => t.id !== id)
    let i = beforeId ? rest.findIndex((t) => t.id === beforeId) : rest.length
    if (i < 0) i = rest.length
    i = Math.max(1, i) // after Home
    set({ tabs: [...rest.slice(0, i), tab, ...rest.slice(i)] })
  },

  liveNodeIds() {
    const ids = new Set<string>()
    for (const t of get().tabs) if (t.nodeId && t.status !== 'closed' && t.status !== 'error') ids.add(t.nodeId)
    return ids
  },

  openOrFocusSsh(nodeId) {
    // Clicking a live connection switches to its tab instead of reconnecting.
    const existing = get().tabs.find((t) => t.nodeId === nodeId && t.status !== 'closed' && t.status !== 'error')
    if (existing) return set({ activeTab: existing.id })
    get().openAnotherSsh(nodeId)
  },

  openAnotherSsh(nodeId) {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node || node.kind !== 'ssh') return
    const needPassword = !node.password
    if (!node.username || needPassword) {
      return set({
        pendingConnect: {
          nodeId,
          kind: node.kind,
          name: node.name || node.host,
          username: node.username,
          domain: '',
          needPassword
        }
      })
    }
    startSessionTab(set, get, node, {})
  },

  openRdp(nodeId) {
    const existing = get().tabs.find((t) => t.nodeId === nodeId && t.status !== 'closed' && t.status !== 'error')
    if (existing) return set({ activeTab: existing.id })
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node || node.kind !== 'rdp') return
    const needPassword = !node.password
    if (!node.username || needPassword) {
      return set({
        pendingConnect: {
          nodeId,
          kind: node.kind,
          name: node.name || node.host,
          username: node.username,
          domain: node.kind === 'rdp' ? node.domain : '',
          needPassword
        }
      })
    }
    startSessionTab(set, get, node, {})
  },

  connectWith(username, password, domain) {
    const pc = get().pendingConnect
    if (!pc) return
    const node = get().nodes.find((n) => n.id === pc.nodeId)
    set({ pendingConnect: null })
    if (!node || (node.kind !== 'ssh' && node.kind !== 'rdp')) return
    startSessionTab(set, get, node, {
      username: username || undefined,
      password: password || undefined,
      domain: node.kind === 'rdp' ? domain : undefined
    })
  },

  cancelConnect: () => set({ pendingConnect: null }),

  closeTab(id) {
    if (id === 'home') return
    const tab = get().tabs.find((t) => t.id === id)
    if (tab?.kind === 'rdp') window.orkestro.rdp.close(id)
    else window.orkestro.ssh.close(id)
    set((s) => {
      const tabs = s.tabs.filter((t) => t.id !== id)
      const activeTab = s.activeTab === id ? (tabs[tabs.length - 1]?.id ?? 'home') : s.activeTab
      return { tabs, activeTab }
    })
  },

  setTabStatus(e) {
    set((s) => ({
      tabs: s.tabs.map((t) => {
        if (t.id !== e.sessionId) return t
        // A connection error is usually followed by "closed": keep the error and its text.
        if (t.status === 'error' && e.status === 'closed') return t
        return { ...t, status: e.status, statusMessage: e.message }
      })
    }))
  },

  async importRdm(target = null) {
    const r = await api().rdm.pick()
    if (r.canceled) return
    const L = strings(get().settings.language).rdm
    if (r.protectedFile) return set({ notice: { title: L.importFailed, lines: [L.protectedFile], tone: 'error' } })
    if (!r.ok) return set({ notice: { title: L.importFailed, lines: [r.error ?? L.importFailed], tone: 'error' } })
    set({ importFlow: { picked: r, target } })
  },

  async runImport(target, checked) {
    const flow = get().importFlow
    if (!flow?.picked.token) return
    set({ importFlow: null })
    const r = await api().rdm.import(flow.picked.token, target, checked)
    const L = strings(get().settings.language).rdm
    if (!r.ok) return set({ notice: { title: L.importFailed, lines: [r.error ?? L.importFailed], tone: 'error' } })
    const st = await api().vault.state()
    set({ nodes: st.nodes })
    const lines = [
      L.counts(r.folders ?? 0, r.rdp ?? 0, r.ssh ?? 0),
      ...(r.updated ? [L.updated(r.updated)] : []),
      L.passwordsImported(r.passwordsImported ?? 0),
      ...(r.passwordsFailed ? [L.passwordsFailed(r.passwordsFailed)] : []),
      ...(r.skipped ?? []).map((x) => L.skipped(x.name, x.type))
    ]
    const warn = !!r.passwordsFailed || !!r.skipped?.length
    set({ notice: { title: L.importDone, lines, tone: warn ? 'warn' : 'ok' } })
  },

  async unlockImport(password) {
    const flow = get().importFlow
    if (!flow?.picked.token) return null
    const r = await api().rdm.unlockShare(flow.picked.token, password)
    const L = strings(get().settings.language).rdm
    if (r.wrongPassword) return L.wrongPassword
    if (!r.ok) return r.error ?? L.importFailed
    set({ importFlow: { picked: r, target: flow.target } })
    return null
  },

  exportRdm() {
    set({ exportFlow: { format: 'rdm' } })
  },

  exportShare(folderId) {
    const { nodes } = get()
    const folder = folderId ? nodes.find((n) => n.id === folderId) : undefined
    if (!folder) return set({ exportFlow: { format: 'share' } })
    const ids = [folder.id, ...[...descendantIds(nodes, folder.id)].filter((id) => nodes.find((n) => n.id === id)?.kind === 'folder')]
    set({ exportFlow: { format: 'share', folderIds: ids, name: folder.name } })
  },

  async runExportShare(folderIds, password, name) {
    set({ exportFlow: null })
    const r = await api().rdm.exportShare(folderIds, password, name)
    if (r.canceled) return
    const L = strings(get().settings.language).rdm
    if (!r.ok) return set({ notice: { title: L.exportFailed, lines: [r.error ?? L.exportFailed], tone: 'error' } })
    set({ notice: { title: L.exportDone, lines: [L.savedShare(r.passwordsWritten ?? 0)], tone: 'ok' } })
  },

  async runExport(folderIds, name) {
    set({ exportFlow: null })
    const r = await api().rdm.export(folderIds, name)
    if (r.canceled) return
    const L = strings(get().settings.language).rdm
    if (!r.ok) return set({ notice: { title: L.exportFailed, lines: [r.error ?? L.exportFailed], tone: 'error' } })
    set({ notice: { title: L.exportDone, lines: [L.saved(r.passwordsWritten ?? 0)], tone: 'ok' } })
  },

  exportFolder(folderId) {
    const { nodes } = get()
    const folder = nodes.find((n) => n.id === folderId)
    if (!folder || folder.kind !== 'folder') return
    const ids = [folderId, ...[...descendantIds(nodes, folderId)].filter((id) => nodes.find((n) => n.id === id)?.kind === 'folder')]
    void get().runExport(ids, folder.name)
  },

  async init() {
    const [vault, appInfo, accent] = await Promise.all([
      api().vault.open(),
      api().app.info(),
      api().app.accentColor()
    ])
    set({ vault, appInfo, accent })
    if (vault.error) return set({ phase: 'error' })
    if (vault.status === 'locked') return set({ phase: 'locked' })
    const st = await api().vault.state()
    set({ phase: 'ready', nodes: st.nodes, settings: st.settings })
  },

  async unlock(password) {
    const res = await api().vault.unlock(password)
    if (!res.ok) return res.error ?? strings(get().settings.language).common.error
    const st = await api().vault.state()
    set({ phase: 'ready', nodes: st.nodes, settings: st.settings })
    return null
  },

  select: (id) => set({ selectedId: id }),
  setQuery: (query) => set({ query }),
  setRenaming: (renamingId) => set({ renamingId }),
  openEditor: (editingId) => set({ editingId }),
  setSettingsOpen: (settingsOpen, section) => set({ settingsOpen, settingsSection: section ?? null }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  toggleSidebar: () => set((s) => ({ sidebarVisible: !s.sidebarVisible })),
  toggleHome: () => get().updateSettings({ showHome: !get().settings.showHome }),

  addFolder() {
    const { nodes, selectedId } = get()
    const parentId = insertParent(nodes, selectedId)
    const folder: FolderNode = {
      id: newId(),
      kind: 'folder',
      name: strings(get().settings.language).tree.newFolderName,
      parentId,
      order: nextOrder(nodes, parentId)
    }
    const next = [...expandAncestors(nodes, parentId), folder]
    set({ nodes: next, selectedId: folder.id, renamingId: folder.id })
    persist(next)
  },

  addConnection(kind) {
    const { nodes, selectedId } = get()
    const parentId = insertParent(nodes, selectedId)
    const base = { id: newId(), name: '', parentId, order: nextOrder(nodes, parentId) }
    const node: RdpNode | SshNode =
      kind === 'rdp'
        ? { ...base, kind: 'rdp', host: '', port: 3389, username: '', domain: '', password: null }
        : { ...base, kind: 'ssh', host: '', port: 22, username: '', password: null }
    // Draft: written to the file only after Save in the dialog.
    set({
      nodes: [...expandAncestors(nodes, parentId), node],
      selectedId: node.id,
      editingId: node.id,
      draftId: node.id
    })
  },

  updateNode(node) {
    const next = get().nodes.map((n) => (n.id === node.id ? node : n))
    set({ nodes: next })
    if (get().draftId !== node.id) persist(next)
  },

  commitDraft() {
    set({ draftId: null, editingId: null })
    persist(get().nodes)
  },

  cancelDraft() {
    const { draftId, nodes } = get()
    if (!draftId) return set({ editingId: null })
    set({ nodes: nodes.filter((n) => n.id !== draftId), draftId: null, editingId: null, selectedId: null })
  },

  rename(id, name) {
    const trimmed = name.trim()
    if (!trimmed) return set({ renamingId: null })
    const next = get().nodes.map((n) => (n.id === id ? { ...n, name: trimmed } : n))
    set({ nodes: next, renamingId: null })
    persist(next)
  },

  duplicate(id) {
    const { nodes } = get()
    const src = nodes.find((n) => n.id === id)
    if (!src || src.kind === 'folder') return
    const copy = {
      ...structuredClone(src),
      id: newId(),
      name: `${src.name} ${strings(get().settings.language).tree.copySuffix}`,
      order: src.order + 0.5
    } as TreeNode
    // Renumber the siblings so the copy sits right after the original in manual order.
    const siblings = [...nodes.filter((n) => n.parentId === src.parentId), copy].sort((a, b) => a.order - b.order)
    const order = new Map(siblings.map((n, i) => [n.id, i]))
    const next = [...nodes, copy].map((n) => (order.has(n.id) ? { ...n, order: order.get(n.id)! } : n))
    set({ nodes: next, selectedId: copy.id })
    persist(next)
  },

  remove(id) {
    const next = removeNode(get().nodes, id)
    set({ nodes: next, selectedId: null })
    persist(next)
  },

  move(id, parentId, beforeId) {
    const prev = get().nodes
    const next = moveNode(prev, id, parentId, beforeId)
    if (next === prev) return
    set({ nodes: expandAncestors(next, parentId) })
    persist(get().nodes)
  },

  collapseAll() {
    const { nodes, selectedId } = get()
    const next = nodes.map((n) => (n.kind === 'folder' && !n.collapsed ? { ...n, collapsed: true } : n))
    // The selection would disappear inside a collapsed folder: move it to its top-level folder.
    let sel = selectedId ? nodes.find((n) => n.id === selectedId) : undefined
    while (sel?.parentId) sel = nodes.find((n) => n.id === sel!.parentId)
    set({ nodes: next, selectedId: sel ? sel.id : selectedId })
    persist(next)
  },

  toggleFolder(id, collapsed) {
    const next = get().nodes.map((n) =>
      n.id === id && n.kind === 'folder' ? { ...n, collapsed: collapsed ?? !n.collapsed } : n
    )
    set({ nodes: next })
    persist(next)
  },

  updateSettings(patch) {
    const settings = { ...get().settings, ...patch }
    set({ settings })
    void api().vault.saveSettings(settings)
  }
}))
