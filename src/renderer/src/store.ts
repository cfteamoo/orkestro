import { create } from 'zustand'
import type { TreeNode, Settings, NodeKind, FolderNode, RdpNode, SshNode } from '@shared/model'
import { DEFAULT_SETTINGS } from '@shared/model'
import type { VaultInfo, AppInfo } from '@shared/ipc'
import { removeNode, moveNode, nextOrder, newId } from '@shared/tree'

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
  /** Подключение, открытое в диалоге свойств. */
  editingId: string | null
  /** Только что созданное подключение: при отмене диалога удаляется. */
  draftId: string | null
  settingsOpen: boolean
  aboutOpen: boolean
  sidebarVisible: boolean
  query: string
  notice: { title: string; lines: string[]; tone: 'ok' | 'warn' | 'error' } | null

  init(): Promise<void>
  importRdm(): Promise<void>
  exportRdm(): Promise<void>
  dismissNotice(): void
  unlock(password: string): Promise<string | null>
  select(id: string | null): void
  setQuery(q: string): void
  setRenaming(id: string | null): void
  openEditor(id: string | null): void
  setSettingsOpen(v: boolean): void
  setAboutOpen(v: boolean): void
  toggleSidebar(): void

  addFolder(): void
  addConnection(kind: Exclude<NodeKind, 'folder'>): void
  updateNode(node: TreeNode): void
  commitDraft(): void
  cancelDraft(): void
  rename(id: string, name: string): void
  remove(id: string): void
  move(id: string, parentId: string | null, beforeId: string | null): void
  toggleFolder(id: string, collapsed?: boolean): void
  updateSettings(patch: Partial<Settings>): void
}

function persist(nodes: TreeNode[]): void {
  void api().vault.saveNodes(nodes)
}

/** Куда класть новый узел: в выбранную папку или рядом с выбранным подключением. */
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
  query: '',
  notice: null,

  dismissNotice: () => set({ notice: null }),

  async importRdm() {
    const r = await api().rdm.import()
    if (r.canceled) return
    if (!r.ok) return set({ notice: { title: 'Импорт не удался', lines: [r.error ?? 'Ошибка'], tone: 'error' } })
    const st = await api().vault.state()
    set({ nodes: st.nodes })
    const lines = [
      `Папок: ${r.folders}, RDP: ${r.rdp}, SSH: ${r.ssh}.`,
      ...(r.passwordsUnavailable
        ? [
            'Пароли не перенесены: для этого нужен экспорт из RDM с парольной фразой (мастер-ключом). Структура и адреса на месте.'
          ]
        : [`Паролей перенесено: ${r.passwordsImported}${r.passwordsFailed ? `, не удалось: ${r.passwordsFailed}` : ''}.`]),
      ...(r.warnings ?? [])
    ]
    set({ notice: { title: 'Импорт завершён', lines, tone: r.passwordsUnavailable || r.passwordsFailed ? 'warn' : 'ok' } })
  },

  async exportRdm() {
    const r = await api().rdm.export()
    if (r.canceled) return
    if (!r.ok) return set({ notice: { title: 'Экспорт не удался', lines: [r.error ?? 'Ошибка'], tone: 'error' } })
    const lines = [
      `Файл сохранён.`,
      ...(r.passwordsOmitted
        ? [`Пароли (${r.passwordsOmitted}) в файл не записаны: для этого нужен экспорт с парольной фразой. Структура и адреса записаны.`]
        : [])
    ]
    set({ notice: { title: 'Экспорт завершён', lines, tone: r.passwordsOmitted ? 'warn' : 'ok' } })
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
    if (!res.ok) return res.error ?? 'Ошибка'
    const st = await api().vault.state()
    set({ phase: 'ready', nodes: st.nodes, settings: st.settings })
    return null
  },

  select: (id) => set({ selectedId: id }),
  setQuery: (query) => set({ query }),
  setRenaming: (renamingId) => set({ renamingId }),
  openEditor: (editingId) => set({ editingId }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  toggleSidebar: () => set((s) => ({ sidebarVisible: !s.sidebarVisible })),

  addFolder() {
    const { nodes, selectedId } = get()
    const parentId = insertParent(nodes, selectedId)
    const folder: FolderNode = {
      id: newId(),
      kind: 'folder',
      name: 'New Folder',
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
    // Черновик: в файл попадёт только после «Сохранить» в диалоге.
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
