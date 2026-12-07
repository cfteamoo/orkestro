import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useWinStyle } from '../theme'

export interface MenuItem {
  label: string
  shortcut?: string
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  /** Opens a submenu on hover (▸). */
  submenu?: MenuEntry[]
  /** Up to two lines, cut with "…" after that (else one line). */
  wrap?: boolean
  /** Tooltip, e.g. the full text of a cut label. */
  title?: string
}
export type MenuEntry = MenuItem | 'separator'

interface Props {
  x: number
  y: number
  items: MenuEntry[]
  onClose: () => void
  /** x is the menu's right edge (a menu under a button at the right of the window). */
  alignRight?: boolean
  /** Fixed width in px (for items that wrap). */
  width?: number
  /**
   * Arrow keys, Enter, → and ← move through the menu and its submenus (the ☰ menu on Windows).
   * With `keyboard`, the first item starts highlighted (opened with Alt).
   */
  keys?: boolean
  keyboard?: boolean
}

const selectable = (it: MenuEntry | undefined): it is MenuItem => !!it && it !== 'separator' && !it.disabled

/** macOS-style context menu: the highlighted item is solid accent with white text. */
export function ContextMenu({
  x,
  y,
  items,
  onClose,
  nested,
  alignRight,
  width,
  keys,
  keyboard,
  onBack
}: Props & { nested?: boolean; onBack?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const [hover, setHover] = useState<number | null>(() => (keyboard ? items.findIndex(selectable) : null))
  const [sub, setSub] = useState<{ index: number; x: number; y: number } | null>(null)
  // The submenu has the keys (opened with → or Enter), until ← gives them back.
  const [subKeys, setSubKeys] = useState(false)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  // Windows 11 look (Appearance → Theme → Style): taller rows, a soft grey highlight, 8 px corners.
  const win = useWinStyle()

  const openSub = (i: number, withKeys: boolean) => {
    const el = rows.current[i]
    if (!el) return
    const r = el.getBoundingClientRect()
    setSub({ index: i, x: r.right + 2, y: r.top - 5 })
    setSubKeys(withKeys)
  }

  useEffect(() => {
    if (!keys || subKeys) return
    const onKey = (e: KeyboardEvent) => {
      const step = (dir: 1 | -1) => {
        for (let n = 1, i = hover ?? (dir > 0 ? -1 : items.length); n <= items.length; n++) {
          const j = (i + dir * n + items.length * 2) % items.length
          if (selectable(items[j])) return setHover(j)
        }
      }
      const it = hover === null ? undefined : items[hover]
      if (e.key === 'ArrowDown') step(1)
      else if (e.key === 'ArrowUp') step(-1)
      else if ((e.key === 'ArrowRight' || e.key === 'Enter') && selectable(it) && it.submenu) openSub(hover!, true)
      else if (e.key === 'Enter' && selectable(it)) {
        onClose()
        it.onClick?.()
      } else if (e.key === 'ArrowLeft' && onBack) onBack()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [keys, subKeys, hover, items, onClose, onBack])

  useEffect(() => {
    const el = ref.current
    if (el) {
      const r = el.getBoundingClientRect()
      setPos({
        x: Math.max(6, Math.min(alignRight ? x - r.width : x, window.innerWidth - r.width - 6)),
        y: Math.min(y, window.innerHeight - r.height - 6)
      })
    }
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      onClose()
    }
    const down = (e: MouseEvent) => {
      // Clicks inside any menu (this one or its submenu) don't close it, nor on the button that
      // opened it (data-menu-anchor: it closes the menu itself, instead of opening it again).
      if (!(e.target as HTMLElement).closest?.('[data-context-menu], [data-menu-anchor]')) onClose()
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
  }, [x, y, onClose, nested, alignRight])

  return (
    <div
      ref={ref}
      data-context-menu
      // A click in the menu leaves the focus where it was: Copy / Paste act on that field.
      onMouseDown={(e) => e.preventDefault()}
      className={`no-drag fixed z-50 shadow-xl ${win ? 'min-w-[260px] rounded-[8px] p-[4px] text-[13px]' : 'min-w-[200px] rounded-[7px] p-[5px]'}`}
      style={{
        left: pos.x,
        top: pos.y,
        width,
        background: win ? 'var(--card)' : 'color-mix(in srgb, var(--card) 92%, transparent)',
        backdropFilter: win ? undefined : 'blur(20px)',
        border: win ? '1px solid var(--card-border)' : '0.5px solid var(--card-border)'
      }}
    >
      {items.map((it, i) =>
        it === 'separator' ? (
          <div key={i} className={win ? 'mx-[4px] my-[4px] h-px' : 'mx-2 my-[5px] h-px'} style={{ background: 'var(--separator)' }} />
        ) : (
          <div
            key={i}
            ref={(el) => {
              rows.current[i] = el
            }}
            onMouseEnter={() => {
              setHover(i)
              if (it.submenu && !it.disabled) openSub(i, false)
              else setSub(null)
            }}
            onMouseLeave={() => !it.submenu && setHover(null)}
            onMouseUp={() => {
              if (it.disabled || it.submenu) return
              onClose()
              it.onClick?.()
            }}
            title={it.title}
            // Windows style (0.17, as the WinUI Orkestro's menus): an empty column at the left, as Windows
            // keeps for an icon or a check, taller rows, the shortcut well apart.
            className={`flex items-center justify-between rounded-[4px] ${win ? 'gap-10 pl-[36px] pr-[12px]' : 'gap-6 px-2'} ${
              it.wrap ? `${win ? 'min-h-[30px]' : 'min-h-[22px]'} py-[3px] leading-[16px]` : win ? 'h-[30px]' : 'h-[22px]'
            }`}
            style={{
              background: hover === i && !it.disabled ? (win ? 'var(--win-fill)' : 'var(--accent)') : undefined,
              color:
                hover === i && !it.disabled && !win
                  ? '#fff'
                  : it.disabled
                    ? 'var(--text-3)'
                    : it.danger
                      ? '#ff3b30'
                      : 'var(--text)'
            }}
          >
            <span
              style={
                it.wrap
                  ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }
                  : undefined
              }
            >
              {it.label}
            </span>
            {it.shortcut && <span style={win ? { color: 'var(--text-2)' } : { opacity: 0.6 }}>{it.shortcut}</span>}
            {it.submenu &&
              (win ? (
                <span className="text-[15px] leading-none" style={{ color: 'var(--text-2)' }}>
                  ›
                </span>
              ) : (
                <span style={{ opacity: 0.6 }}>▸</span>
              ))}
          </div>
        )
      )}
      {sub && (() => {
        const it = items[sub.index]
        return it && it !== 'separator' && it.submenu ? (
          // Portal: the menu's backdrop-filter would otherwise position the submenu relative to it.
          createPortal(
            <ContextMenu
              nested
              x={sub.x}
              y={sub.y}
              items={it.submenu}
              onClose={onClose}
              keys={keys && subKeys}
              keyboard={subKeys}
              onBack={() => {
                setSub(null)
                setSubKeys(false)
              }}
            />,
            document.body
          )
        ) : null
      })()}
    </div>
  )
}
