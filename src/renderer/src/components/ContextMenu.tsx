import { useEffect, useRef, useState } from 'react'

export interface MenuItem {
  label: string
  shortcut?: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
}
export type MenuEntry = MenuItem | 'separator'

interface Props {
  x: number
  y: number
  items: MenuEntry[]
  onClose: () => void
}

/** Контекстное меню в стиле macOS: выделение пункта — сплошной акцент с белым текстом. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const [hover, setHover] = useState<number | null>(null)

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
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', close)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', close)
      window.removeEventListener('blur', onClose)
    }
  }, [x, y, onClose])

  return (
    <div
      ref={ref}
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
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onMouseUp={() => {
              if (it.disabled) return
              onClose()
              it.onClick()
            }}
            className="flex h-[22px] items-center justify-between gap-6 rounded-[4px] px-2"
            style={{
              background: hover === i && !it.disabled ? 'var(--accent)' : undefined,
              color: hover === i && !it.disabled ? '#fff' : it.disabled ? 'var(--text-3)' : it.danger ? '#ff3b30' : 'var(--text)'
            }}
          >
            <span>{it.label}</span>
            {it.shortcut && <span style={{ opacity: 0.6 }}>{it.shortcut}</span>}
          </div>
        )
      )}
    </div>
  )
}
