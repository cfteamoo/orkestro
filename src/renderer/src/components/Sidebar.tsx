import type { ToolbarButton } from '@shared/model'
import { useStore } from '../store'
import { Tree, confirmDelete } from './Tree'
import { RdpIcon, SshIcon, FolderIcon, TrashIcon, SortIcon, GearIcon } from '../icons'

export const TOOLBAR_META: Record<ToolbarButton, { label: string; icon: (p: { size: number }) => React.ReactNode }> = {
  'new-rdp': { label: 'Новое RDP-подключение', icon: (p) => <RdpIcon {...p} /> },
  'new-ssh': { label: 'Новое SSH-подключение', icon: (p) => <SshIcon {...p} /> },
  'new-folder': { label: 'Новая папка', icon: (p) => <FolderIcon {...p} /> },
  delete: { label: 'Удалить', icon: (p) => <TrashIcon {...p} /> },
  sort: { label: 'Сортировка: A–Z / вручную', icon: (p) => <SortIcon {...p} /> },
  settings: { label: 'Настройки', icon: (p) => <GearIcon {...p} /> }
}

function runToolbar(btn: ToolbarButton): void {
  const s = useStore.getState()
  switch (btn) {
    case 'new-rdp':
      return s.addConnection('rdp')
    case 'new-ssh':
      return s.addConnection('ssh')
    case 'new-folder':
      return s.addFolder()
    case 'delete': {
      const node = s.nodes.find((n) => n.id === s.selectedId)
      if (node && confirmDelete(node, s.nodes)) s.remove(node.id)
      return
    }
    case 'sort':
      return s.updateSettings({ sort: s.settings.sort === 'az' ? 'manual' : 'az' })
    case 'settings':
      return s.setSettingsOpen(true)
  }
}

/** Сайдбар — одна сплошная панель без линий. Сверху место под светофор и панель инструментов. */
export function Sidebar() {
  const toolbar = useStore((s) => s.settings.toolbar)
  const sort = useStore((s) => s.settings.sort)

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col" style={{ background: 'var(--sidebar)' }}>
      <div className="drag flex h-[52px] shrink-0 items-center justify-end gap-[2px] pl-[80px] pr-[10px]">
        {toolbar.map((btn) => {
          const meta = TOOLBAR_META[btn]
          const on = btn === 'sort' && sort === 'manual'
          return (
            <button
              key={btn}
              title={meta.label}
              onClick={() => runToolbar(btn)}
              className="no-drag flex h-[28px] w-[30px] items-center justify-center rounded-[6px] hover:bg-[var(--hover)]"
              style={{ color: on ? 'var(--accent)' : 'var(--text-2)' }}
            >
              {meta.icon({ size: 17 })}
            </button>
          )
        })}
      </div>
      <Tree />
    </aside>
  )
}
