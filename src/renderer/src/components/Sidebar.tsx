import { useRef, useState } from 'react'
import type { ToolbarButton } from '@shared/model'
import { SIDEBAR_MIN, SIDEBAR_MAX } from '@shared/model'
import { useStore } from '../store'
import { Tree, confirmDelete } from './Tree'
import { ContextMenu } from './ContextMenu'
import {
  RdpIcon,
  SshIcon,
  FolderIcon,
  TrashIcon,
  SortIcon,
  GearIcon,
  InfoIcon,
  UserIcon,
  KeyIcon,
  MoreIcon
} from '../icons'

export const TOOLBAR_META: Record<ToolbarButton, { label: string; icon: (p: { size: number }) => React.ReactNode }> = {
  'new-rdp': { label: 'Новое RDP-подключение', icon: (p) => <RdpIcon {...p} /> },
  'new-ssh': { label: 'Новое SSH-подключение', icon: (p) => <SshIcon {...p} /> },
  'new-folder': { label: 'Новая папка', icon: (p) => <FolderIcon {...p} /> },
  properties: { label: 'Свойства', icon: (p) => <InfoIcon {...p} /> },
  'copy-user': { label: 'Скопировать логин', icon: (p) => <UserIcon {...p} /> },
  'copy-pass': { label: 'Скопировать пароль', icon: (p) => <KeyIcon {...p} /> },
  delete: { label: 'Удалить', icon: (p) => <TrashIcon {...p} /> },
  sort: { label: 'Сортировка: A–Z / вручную', icon: (p) => <SortIcon {...p} /> },
  settings: { label: 'Настройки', icon: (p) => <GearIcon {...p} /> }
}

/** Buttons that act on the selected connection (disabled when a folder or nothing is selected). */
const NEEDS_CONNECTION: ToolbarButton[] = ['copy-user', 'copy-pass']

export function runToolbar(btn: ToolbarButton): void {
  const s = useStore.getState()
  const sel = s.nodes.find((n) => n.id === s.selectedId)
  switch (btn) {
    case 'new-rdp':
      return s.addConnection('rdp')
    case 'new-ssh':
      return s.addConnection('ssh')
    case 'new-folder':
      return s.addFolder()
    case 'properties':
      if (sel) s.openEditor(sel.id)
      return
    case 'copy-user':
      if (sel && sel.kind !== 'folder') s.copyUsername(sel.id)
      return
    case 'copy-pass':
      if (sel && sel.kind !== 'folder') void s.copyPassword(sel.id)
      return
    case 'delete':
      if (sel && confirmDelete(sel, s.nodes)) s.remove(sel.id)
      return
    case 'sort':
      return s.updateSettings({ sort: s.settings.sort === 'az' ? 'manual' : 'az' })
    case 'settings':
      return s.setSettingsOpen(true)
  }
}

const BTN_W = 30
const LIGHTS_W = 76 // space for the traffic lights

/** Sidebar: one solid panel without lines; user-resizable; toolbar overflows into a ⋯ menu. */
export function Sidebar() {
  const toolbar = useStore((s) => s.settings.toolbar)
  const sort = useStore((s) => s.settings.sort)
  const savedWidth = useStore((s) => s.settings.sidebarWidth)
  const selectedIsConnection = useStore((s) => {
    const n = s.nodes.find((x) => x.id === s.selectedId)
    return !!n && n.kind !== 'folder'
  })
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const [more, setMore] = useState<{ x: number; y: number } | null>(null)
  const moreRef = useRef<HTMLButtonElement>(null)

  const width = dragWidth ?? savedWidth

  // How many buttons fit next to the traffic lights; the rest go to ⋯.
  const slots = Math.max(1, Math.floor((width - LIGHTS_W - 10) / BTN_W))
  const overflow = toolbar.length > slots
  const visible = overflow ? toolbar.slice(0, slots - 1) : toolbar
  const hidden = overflow ? toolbar.slice(slots - 1) : []

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = width
    let last = startW
    const onMove = (ev: MouseEvent) => {
      last = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, startW + ev.clientX - startX))
      setDragWidth(last)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      setDragWidth(null)
      useStore.getState().updateSettings({ sidebarWidth: Math.round(last) })
    }
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const hasSelection = useStore((s) => !!s.selectedId && s.nodes.some((n) => n.id === s.selectedId))
  const isDisabled = (b: ToolbarButton) =>
    (NEEDS_CONNECTION.includes(b) && !selectedIsConnection) || (b === 'properties' && !hasSelection)

  return (
    <aside className="relative flex h-full shrink-0 flex-col" style={{ width, background: 'var(--sidebar)' }}>
      <div className="drag flex h-[38px] shrink-0 items-center justify-end gap-[2px] pr-[8px]" style={{ paddingLeft: LIGHTS_W }}>
        {visible.map((btn) => {
          const meta = TOOLBAR_META[btn]
          const on = btn === 'sort' && sort === 'manual'
          const disabled = isDisabled(btn)
          return (
            <button
              key={btn}
              title={meta.label}
              disabled={disabled}
              onClick={() => runToolbar(btn)}
              className="no-drag flex h-[26px] w-[28px] items-center justify-center rounded-[6px] enabled:hover:bg-[var(--hover)]"
              style={{ color: on ? 'var(--accent)' : 'var(--text-2)', opacity: disabled ? 0.35 : 1 }}
            >
              {meta.icon({ size: 16 })}
            </button>
          )
        })}
        {overflow && (
          <button
            ref={moreRef}
            title="Ещё"
            onClick={() => {
              const r = moreRef.current!.getBoundingClientRect()
              setMore({ x: r.left, y: r.bottom + 4 })
            }}
            className="no-drag flex h-[26px] w-[28px] items-center justify-center rounded-[6px] hover:bg-[var(--hover)]"
            style={{ color: 'var(--text-2)' }}
          >
            <MoreIcon size={16} />
          </button>
        )}
      </div>
      <Tree />
      {/* Resize handle on the right edge (invisible; the panel itself stays one solid surface). */}
      <div
        onMouseDown={startResize}
        onDoubleClick={() => useStore.getState().updateSettings({ sidebarWidth: 280 })}
        className="no-drag absolute right-0 top-0 z-20 h-full w-[5px] translate-x-[2px]"
        style={{ cursor: 'col-resize' }}
        title="Потяните, чтобы изменить ширину"
      />
      {more && (
        <ContextMenu
          x={more.x}
          y={more.y}
          onClose={() => setMore(null)}
          items={hidden.map((b) => ({
            label: TOOLBAR_META[b].label,
            disabled: isDisabled(b),
            onClick: () => runToolbar(b)
          }))}
        />
      )}
    </aside>
  )
}
