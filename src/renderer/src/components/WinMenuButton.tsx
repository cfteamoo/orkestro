// Orkestro Classic for Windows: the ☰ button that opens the app menu (the window has no menu row).
// Alt pressed and released alone opens it too, as Alt opens a menu row in Windows apps. The menu is
// drawn by the window like the context menus (owner's choice, 0.15); its items come from the app
// menu the main process builds, so names, shortcuts and what they do stay the same.

import { useEffect, useRef, useState } from 'react'
import { MenuIcon } from '../icons'
import { useT } from '../i18n'
import { ContextMenu, type MenuEntry } from './ContextMenu'
import type { AppMenuEntry } from '@shared/menuText'

const OPEN = 'orkestro-open-menu'

/** Open the menu under this ☰ button; `keyboard` (Alt): the first item starts highlighted. */
function openMenu(button: HTMLElement, keyboard: boolean): void {
  button.dispatchEvent(new CustomEvent(OPEN, { detail: { keyboard } }))
}

function toEntries(items: AppMenuEntry[]): MenuEntry[] {
  return items.map((it) =>
    it === 'separator'
      ? 'separator'
      : {
          label: it.label,
          shortcut: it.shortcut,
          disabled: !it.enabled,
          submenu: it.submenu ? toEntries(it.submenu) : undefined,
          onClick: it.submenu ? undefined : () => window.orkestro.app.menuClick(it.id)
        }
  )
}

export function WinMenuButton({ size, width, height }: { size: number; width: number; height: number }) {
  const L = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[]; keyboard: boolean } | null>(null)

  useEffect(() => {
    const button = ref.current
    if (!button) return
    const onOpen = (e: Event) => {
      const keyboard = !!(e as CustomEvent<{ keyboard: boolean }>).detail?.keyboard
      const r = button.getBoundingClientRect()
      void window.orkestro.app.menuEntries().then((items) => setMenu({ x: r.left, y: r.bottom + 2, items: toEntries(items), keyboard }))
    }
    button.addEventListener(OPEN, onOpen)
    return () => button.removeEventListener(OPEN, onOpen)
  }, [])

  return (
    <>
      <button
        ref={ref}
        data-win-menu=""
        data-menu-anchor=""
        title={L.menu.title}
        // A second click on ☰ closes the open menu.
        onClick={(e) => (menu ? setMenu(null) : openMenu(e.currentTarget, false))}
        className="no-drag mr-auto flex shrink-0 items-center justify-center rounded-[6px] hover:bg-[var(--hover)]"
        style={{ width, height, color: 'var(--text)' }}
      >
        <MenuIcon size={size} />
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menu.items}
          keys
          keyboard={menu.keyboard}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  )
}

/**
 * Alt alone (pressed and released with nothing else) opens the menu — except in an RDP desktop or a
 * terminal, where the key belongs to the server.
 */
export function useAltOpensMenu(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    let alone = false
    const down = (e: KeyboardEvent) => {
      alone = e.key === 'Alt' && !e.repeat ? true : false
    }
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'Alt' || !alone) return
      alone = false
      const active = document.activeElement
      if (active?.closest('canvas, .xterm')) return
      if (document.querySelector('[data-context-menu]')) return // a menu is open already
      const button = [...document.querySelectorAll<HTMLElement>('[data-win-menu]')].find((b) => b.offsetParent !== null)
      if (button) {
        e.preventDefault()
        openMenu(button, true)
      }
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
    }
  }, [enabled])
}
