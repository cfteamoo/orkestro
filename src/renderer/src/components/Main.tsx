import { useMemo, useRef, useEffect, useState } from 'react'
import { useStore } from '../store'
import { searchNodes, ancestry } from '@shared/tree'
import { HomeIcon, SearchIcon, NodeIcon, CloseIcon, SshIcon, RdpIcon } from '../icons'
import { useIconColor } from '../theme'
import { TerminalView } from './Terminal'
import { RdpView } from './RdpView'
import { ContextMenu, type MenuEntry } from './ContextMenu'
import type { Tab } from '../store'

/** Рабочая область: панель вкладок + содержимое. Home всегда есть; SSH-сессии — отдельные вкладки. */
export function Main() {
  const tabs = useStore((s) => s.tabs)
  const activeTab = useStore((s) => s.activeTab)
  const activeVpns = useStore((s) => s.activeVpns)
  const { setActiveTab, closeTab } = useStore.getState()
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tab: Tab } | null>(null)

  const tabMenuItems = (t: Tab): MenuEntry[] => [
    ...(t.kind === 'rdp'
      ? ([
          { label: 'Connection Info', onClick: () => useStore.getState().setInfoTab(t.id) },
          { label: 'Reconnect', onClick: () => useStore.getState().reconnectTab(t.id) },
          'separator'
        ] as MenuEntry[])
      : []),
    { label: 'Close Tab', onClick: () => closeTab(t.id) }
  ]

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col" style={{ background: 'var(--content)' }}>
      <div
        className="drag flex h-[38px] shrink-0 items-center gap-1 px-2"
        style={{ borderBottom: '1px solid var(--separator)' }}
      >
        {tabs.map((t) => {
          const act = t.id === activeTab
          const err = t.status === 'error' ? t.statusMessage || 'Ошибка подключения' : undefined
          return (
            <div
              key={t.id}
              title={err ?? t.title}
              onMouseDown={() => setActiveTab(t.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                if (t.kind !== 'home') setTabMenu({ x: e.clientX, y: e.clientY, tab: t })
              }}
              className="no-drag group flex h-[26px] max-w-[200px] items-center gap-[6px] rounded-[6px] px-[9px] text-[12px]"
              style={{ background: act ? 'var(--hover)' : undefined, opacity: t.status === 'closed' ? 0.5 : 1 }}
            >
              <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                <span className={t.kind === 'home' ? '' : 'group-hover:invisible'}>
                  {t.kind === 'home' ? <HomeIcon size={15} /> : t.kind === 'rdp' ? <RdpIcon size={15} /> : <SshIcon size={15} />}
                </span>
                {t.kind !== 'home' && (
                  <button
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      closeTab(t.id)
                    }}
                    className="absolute inset-0 hidden items-center justify-center rounded-[3px] group-hover:flex hover:bg-[var(--hover)]"
                  >
                    <CloseIcon size={12} weight="bold" />
                  </button>
                )}
              </span>
              <span className="truncate">{t.title}</span>
            </div>
          )
        })}
        <div className="flex-1" />
        {activeVpns.map((name) => (
          <button
            key={name}
            title={`VPN «${name}» подключён Orkestro — нажмите, чтобы отключить`}
            onClick={() => {
              if (window.confirm(`Отключить VPN «${name}»?`)) void window.orkestro.vpn.disconnect(name)
            }}
            className="no-drag flex h-[24px] items-center gap-[6px] rounded-[6px] px-2 text-[11px] hover:bg-[var(--hover)]"
            style={{ color: 'var(--text-2)' }}
          >
            <span className="h-[7px] w-[7px] rounded-full" style={{ background: 'var(--live)' }} />
            <span className="max-w-[140px] truncate">{name}</span>
          </button>
        ))}
      </div>

      {tabMenu && (
        <ContextMenu x={tabMenu.x} y={tabMenu.y} items={tabMenuItems(tabMenu.tab)} onClose={() => setTabMenu(null)} />
      )}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0" style={{ display: activeTab === 'home' ? 'block' : 'none' }}>
          <HomeView />
        </div>
        {tabs
          .filter((t) => t.kind !== 'home')
          .map((t) => (
            <div key={t.id} className="absolute inset-0" style={{ display: t.id === activeTab ? 'block' : 'none' }}>
              {t.kind === 'ssh' ? (
                <TerminalView tab={t} active={t.id === activeTab} />
              ) : (
                <RdpView tab={t} active={t.id === activeTab} />
              )}
            </div>
          ))}
      </div>
    </main>
  )
}

function HomeView() {
  const nodes = useStore((s) => s.nodes)
  const query = useStore((s) => s.query)
  const { setQuery, select, openEditor, openOrFocusSsh, openRdp } = useStore.getState()
  const iconColor = useIconColor()
  const results = useMemo(() => searchNodes(nodes, query), [nodes, query])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === 'f' && useStore.getState().activeTab === 'home') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const total = nodes.filter((n) => n.kind !== 'folder').length

  const openResult = (id: string) => {
    const n = nodes.find((x) => x.id === id)
    if (!n) return
    if (n.kind === 'ssh') openOrFocusSsh(n.id)
    else if (n.kind === 'rdp') openRdp(n.id)
    else select(n.id)
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[640px] px-6 pt-10">
        <div className="relative">
          <span className="absolute left-[9px] top-1/2 -translate-y-1/2" style={{ color: 'var(--text-2)' }}>
            <SearchIcon size={15} />
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
              if (e.key === 'Enter' && results[0]) openResult(results[0].id)
            }}
            placeholder="Поиск по имени, адресу или логину"
            className="mac-field w-full !h-[30px] !pl-[30px] !text-[14px]"
          />
        </div>

        {query.trim() ? (
          <div className="mt-4">
            {results.length === 0 && (
              <div className="py-6 text-center" style={{ color: 'var(--text-2)' }}>
                Ничего не найдено
              </div>
            )}
            {results.map((n) => {
              const path = ancestry(nodes, n.id).slice(0, -1).map((a) => a.name).join(' › ')
              const sub = [n.kind !== 'folder' ? n.host : null, path].filter(Boolean).join(' — ')
              return (
                <div
                  key={n.id}
                  onClick={() => select(n.id)}
                  onDoubleClick={() => openResult(n.id)}
                  className="flex items-center gap-3 rounded-[6px] px-3 py-[6px] hover:bg-[var(--hover)]"
                >
                  <NodeIcon kind={n.kind} size={18} color={iconColor} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{n.name || 'Без имени'}</div>
                    <div className="truncate text-[11px]" style={{ color: 'var(--text-2)' }}>
                      {sub}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="mt-10 text-center" style={{ color: 'var(--text-2)' }}>
            {total === 0 ? 'Подключений пока нет. ⌘N — создать.' : `Подключений: ${total}`}
          </div>
        )}
      </div>
    </div>
  )
}
