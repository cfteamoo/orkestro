import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface MenuItem {
  label: string
  shortcut?: string
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  /** Opens a submenu on hover (▸). */
  submenu?: MenuEntry[]
}
export type MenuEntry = MenuItem | 'separator'

interface Props {
  x: number
  y: number
  items: MenuEntry[]
  onClose: () => void
}

/** macOS-style context menu: the highlighted item is solid accent with white text. */
export function ContextMenu({ x, y, items, onClose, nested }: Props & { nested?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const [hover, setHover] = useState<number | null>(null)
  const [sub, setSub] = useState<{ index: number; x: number; y: number } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (el) {
      const r = el.getBoundingClientRect()
      setPos({
        x: Math.min(x, window.innerWidth - r.width - 6),
        y: Math.min(y, window.innerHeight - r.height - 6)
      })
    }
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      onClose()
    }
    const down = (e: MouseEvent) => {
      // Clicks inside any menu (this one or its submenu) don't close it.
      if (!(e.target as HTMLElement).closest?.('[data-context-menu]')) onClose()
    }
    if (nested) return // the top menu handles closing
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', close)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', close)
      window.removeEventListener('blur', onClose)
    }
  }, [x, y, onClose, nested])

  return (
    <div
      ref={ref}
      data-context-menu
      className="fixed z-50 min-w-[200px] rounded-[7px] p-[5px] shadow-xl"
      style={{
        left: pos.x,
        top: pos.y,
        background: 'color-mix(in srgb, var(--card) 92%, transparent)',
        backdropFilter: 'blur(20px)',
        border: '0.5px solid var(--card-border)'
      }}
    >
      {items.map((it, i) =>
        it === 'separator' ? (
          <div key={i} className="mx-2 my-[5px] h-px" style={{ background: 'var(--separator)' }} />
        ) : (
          <div
            key={i}
            onMouseEnter={(e) => {
              setHover(i)
              if (it.submenu && !it.disabled) {
                const r = e.currentTarget.getBoundingClientRect()
                setSub({ index: i, x: r.right + 2, y: r.top - 5 })
              } else setSub(null)
            }}
            onMouseLeave={() => !it.submenu && setHover(null)}
            onMouseUp={() => {
              if (it.disabled || it.submenu) return
              onClose()
              it.onClick?.()
            }}
            className="flex h-[22px] items-center justify-between gap-6 rounded-[4px] px-2"
            style={{
              background: hover === i && !it.disabled ? 'var(--accent)' : undefined,
              color: hover === i && !it.disabled ? '#fff' : it.disabled ? 'var(--text-3)' : it.danger ? '#ff3b30' : 'var(--text)'
            }}
          >
            <span>{it.label}</span>
            {it.shortcut && <span style={{ opacity: 0.6 }}>{it.shortcut}</span>}
            {it.submenu && <span style={{ opacity: 0.6 }}>▸</span>}
          </div>
        )
      )}
      {sub && (() => {
        const it = items[sub.index]
        return it && it !== 'separator' && it.submenu ? (
          // Portal: the menu's backdrop-filter would otherwise position the submenu relative to it.
          createPortal(<ContextMenu nested x={sub.x} y={sub.y} items={it.submenu} onClose={onClose} />, document.body)
        ) : null
      })()}
    </div>
  )
}
