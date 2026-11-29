import { useEffect } from 'react'
import { useStore } from './store'
import { ICON_PALETTE } from './icons'

/** Applies theme, density, contrast and accent to <html>. */
export function useThemeEffect(): void {
  const settings = useStore((s) => s.settings)
  const accent = useStore((s) => s.accent)

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--accent', accent)
    root.classList.toggle('density-regular', settings.density === 'regular')
    root.classList.toggle('contrast-normal', settings.contrast === 'normal')

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      root.classList.toggle('dark', dark)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme, settings.density, settings.contrast, accent])
}

export function useIconColor(): string {
  const idx = useStore((s) => s.settings.iconColor)
  const accent = useStore((s) => s.accent)
  return idx >= 0 ? (ICON_PALETTE[idx]?.color ?? accent) : accent
}
