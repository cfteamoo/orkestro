import { useMemo, useRef, useEffect } from 'react'
import { useStore } from '../store'
import { searchNodes, ancestry } from '@shared/tree'
import { HomeIcon, SearchIcon, NodeIcon, CloseIcon } from '../icons'
import { useIconColor } from '../theme'

interface Tab {
  id: string
  title: string
  icon: React.ReactNode
  closable: boolean
  error?: string
}

/** Вкладки: без точки статуса, крестик поверх иконки слева при наведении. */
function TabBar({ tabs, active }: { tabs: Tab[]; active: string }) {
  return (
    <div
      className="drag flex h-[52px] shrink-0 items-end gap-1 px-3 pb-[6px]"
      style={{ borderBottom: '1px solid var(--separator)' }}
    >
      {tabs.map((t) => (
        <div
          key={t.id}
          title={t.error ?? t.title}
          className="no-drag group flex h-[28px] max-w-[220px] items-center gap-[6px] rounded-[6px] px-[10px]"
          style={{ background: t.id === active ? 'var(--hover)' : undefined }}
        >
          <span className="relative flex h-4 w-4 items-center justify-center">
            <span className={t.closable ? 'group-hover:invisible' : ''}>{t.icon}</span>
            {t.closable && (
              <button className="absolute inset-0 hidden items-center justify-center rounded-[3px] group-hover:flex">
                <CloseIcon size={12} weight="bold" />
              </button>
            )}
          </span>
          <span className="truncate">{t.title}</span>
        </div>
      ))}
    </div>
  )
}

export function Main() {
  const nodes = useStore((s) => s.nodes)
  const query = useStore((s) => s.query)
  const { setQuery, select, openEditor } = useStore.getState()
  const iconColor = useIconColor()
  const results = useMemo(() => searchNodes(nodes, query), [nodes, query])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === 'f') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const total = nodes.filter((n) => n.kind !== 'folder').length

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col" style={{ background: 'var(--content)' }}>
      <TabBar
        tabs={[{ id: 'home', title: 'Home', icon: <HomeIcon size={15} />, closable: false }]}
        active="home"
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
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
                if (e.key === 'Enter' && results[0]) select(results[0].id)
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
                const path = ancestry(nodes, n.id)
                  .slice(0, -1)
                  .map((a) => a.name)
                  .join(' › ')
                const sub = [n.kind !== 'folder' ? n.host : null, path].filter(Boolean).join(' — ')
                return (
                  <div
                    key={n.id}
                    onClick={() => select(n.id)}
                    onDoubleClick={() => n.kind !== 'folder' && openEditor(n.id)}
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
    </main>
  )
}
