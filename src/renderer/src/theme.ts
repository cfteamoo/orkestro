import { useEffect } from 'react'
import { useStore } from './store'
import { paletteColor } from './colors'
import type { NodeKind } from '@shared/model'

const WEIGHT = { regular: 400, medium: 500, semibold: 600 } as const
const SPACING = { normal: '0', tight: '-0.01em', tighter: '-0.02em' } as const

/** Applies theme, connection list look (text, rows, icons), contrast and accent to <html>. */
export function useThemeEffect(): void {
  const settings = useStore((s) => s.settings)
  const accent = useStore((s) => s.accent)

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--accent', accent)
    root.style.setProperty('--row-h', `${settings.listRowHeight}px`)
    root.style.setProperty('--icon', `${settings.listIconSize}px`)
    root.style.setProperty('--list-font-size', `${settings.listFontSize}px`)
    root.style.setProperty('--list-weight', String(WEIGHT[settings.listFontWeight]))
    root.style.setProperty('--list-spacing', SPACING[settings.listLetterSpacing])
    root.classList.toggle('list-thin', settings.listTextRendering === 'thin')
    root.classList.toggle('contrast-normal', settings.contrast === 'normal')

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      root.classList.toggle('dark', dark)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings, accent])
}

/** Icon color for a node kind: one chosen color, or one per kind (Settings → Appearance). */
export function useIconColor(): (kind: NodeKind) => string {
  const idx = useStore((s) => s.settings.iconColor)
  const mode = useStore((s) => s.settings.iconColorMode)
  const types = useStore((s) => s.settings.typeColors)
  const custom = useStore((s) => s.settings.iconCustomColor)
  const typeCustom = useStore((s) => s.settings.typeCustomColors)
  const accent = useStore((s) => s.accent)
  return (kind) =>
    mode === 'type'
      ? paletteColor(types?.[kind] ?? -1, accent, typeCustom?.[kind])
      : paletteColor(idx, accent, custom)
}
