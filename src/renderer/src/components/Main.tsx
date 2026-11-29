import { useMemo, useRef, useEffect, useState } from 'react'
import { useStore } from '../store'
import { searchNodes, ancestry } from '@shared/tree'
import { HomeIcon, SearchIcon, NodeIcon, CloseIcon, SshIcon, RdpIcon } from '../icons'
import { useIconColor } from '../theme'
import { TerminalView } from './Terminal'
import { RdpView } from './RdpView'
import { ContextMenu, type MenuEntry } from './ContextMenu'
import type { Tab } from '../store'
import { useT } from '../i18n'

/** Workspace: tab bar + content. Home is always there; SSH and RDP sessions get their own tabs. */
export function Main() {
  const tabs = useStore((s) => s.tabs)
  const activeTab = useStore((s) => s.activeTab)
  const activeVpns = useStore((s) => s.activeVpns)
  const { setActiveTab, closeTab } = useStore.getState()
  const L = useT()
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tab: Tab } | null>(null)
  // Tab drag: which tab is dragged, and where it would land (before this tab / at the end).
  const dragTab = useRef<string | null>(null)
  const [dropAt, setDropAt] = useState<{ id: string | null; side: 'before' | 'after' } | null>(null)
  const finishDrag = () => {
    dragTab.current = null
    setDropAt(null)
  }

  // Copy username / password first, then Reconnect and Connection Info, then Close.
  const tabMenuItems = (t: Tab): MenuEntry[] => {
    const st = useStore.getState()
    const node = st.nodes.find((n) => n.id === t.nodeId)
    const conn = node && node.kind !== 'folder' ? node : null
    return [
      { label: L.tabs.copyUsername, disabled: !conn?.username, onClick: () => conn && st.copyUsername(conn.id) },
      { label: L.tabs.copyPassword, disabled: !conn?.password, onClick: () => conn && void st.copyPassword(conn.id) },
      'separator',
      { label: L.tabs.reconnect, onClick: () => st.reconnectTab(t.id) },
      ...(t.kind === 'rdp' ? ([{ label: L.tabs.info, onClick: () => st.setInfoTab(t.id) }] as MenuEntry[]) : []),
      'separator',
      { label: L.tabs.close, onClick: () => closeTab(t.id) }
    ]
  }

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col" style={{ background: 'var(--content)' }}>
      <div
        className="drag flex h-[38px] shrink-0 items-center gap-1 px-2"
        style={{ borderBottom: '1px solid var(--separator)' }}
      >
        {tabs.map((t) => {
          const act = t.id === activeTab
          const err = t.status === 'error' ? t.statusMessage || L.tabs.connectionError : undefined
          return (
            <div
              key={t.id}
              title={err ?? t.title}
              draggable={t.kind !== 'home'}
              onDragStart={(e) => {
                dragTab.current = t.id
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', t.title)
              }}
              onDragEnd={finishDrag}
              onDragOver={(e) => {
                if (!dragTab.current) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                const side = t.kind === 'home' || e.clientX > r.left + r.width / 2 ? 'after' : 'before'
                setDropAt({ id: t.id, side })
              }}
              onDrop={(e) => {
                e.preventDefault()
                const id = dragTab.current
                if (id && dropAt) {
                  const i = tabs.findIndex((x) => x.id === dropAt.id)
                  const before = dropAt.side === 'before' ? dropAt.id : (tabs[i + 1]?.id ?? null)
                  if (before !== id) useStore.getState().moveTab(id, before)
                }
                finishDrag()
              }}
              onMouseDown={() => setActiveTab(t.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                if (t.kind !== 'home') setTabMenu({ x: e.clientX, y: e.clientY, tab: t })
              }}
              // Every tab is a chip (see .tab-chip in styles.css); the active one is accent-tinted.
              className={`tab-chip no-drag group relative flex h-[26px] max-w-[200px] items-center gap-[6px] rounded-[6px] px-[9px] text-[12px]${act ? ' active' : ''}`}
              style={{ opacity: t.status === 'closed' ? 0.5 : 1 }}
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
              {dropAt?.id === t.id && (
                <span
                  className="pointer-events-none absolute top-[3px] bottom-[3px] w-[2px] rounded"
                  style={{ background: 'var(--accent)', [dropAt.side === 'before' ? 'left' : 'right']: -3 }}
                />
              )}
            </div>
          )
        })}
        <div className="flex-1" />
        {activeVpns.map((name) => (
          <button
            key={name}
            title={L.tabs.vpnTitle(name)}
            onClick={() => {
              if (window.confirm(L.tabs.vpnConfirm(name))) void window.orkestro.vpn.disconnect(name)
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
  const L = useT()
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
            placeholder={L.home.search}
            className="mac-field w-full !h-[30px] !pl-[30px] !text-[14px]"
          />
        </div>

        {query.trim() ? (
          <div className="mt-4">
            {results.length === 0 && (
              <div className="py-6 text-center" style={{ color: 'var(--text-2)' }}>
                {L.home.nothingFound}
              </div>
            )}
            {results.map((n) => {
              const path = ancestry(nodes, n.id).slice(0, -1).map((a) => a.name).join(' › ')
              const sub = [n.kind !== 'folder' ? n.host : null, path].filter(Boolean).join(' — ')
              return (
                <div
                  key={n.id}
                  onClick={(e) => {
                    select(n.id)
                    // Every second click in a row opens (quick repeated double clicks aren't lost).
                    if (e.detail >= 2 && e.detail % 2 === 0) openResult(n.id)
                  }}
                  className="flex items-center gap-3 rounded-[6px] px-3 py-[6px] hover:bg-[var(--hover)]"
                >
                  <NodeIcon kind={n.kind} size={18} color={iconColor(n.kind)} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{n.name || L.common.unnamed}</div>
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
            {total === 0 ? L.home.noConnections : L.home.total(total)}
          </div>
        )}
      </div>
    </div>
  )
}
