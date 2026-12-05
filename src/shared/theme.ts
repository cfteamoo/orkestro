// Settings → Appearance → Theme: the colours of the sidebar and of the tab bar.
// Colours apply to the light theme; the dark theme keeps its own dark panels (see resolve*).

export type SidebarColor = 'gray' | 'white' | 'blue' | 'mint' | 'lavender' | 'sand' | 'custom'
export type TabBarColor = 'standard' | 'white' | 'blue' | 'teal' | 'graphite' | 'purple' | 'green' | 'accent' | 'custom'

/** Sidebar colours; gray is the original look. */
export const SIDEBAR_COLORS: Record<Exclude<SidebarColor, 'custom'>, string> = {
  gray: '#ecedee',
  white: '#ffffff',
  blue: '#eef2f9',
  mint: '#ecf5f5',
  lavender: '#f1effa',
  sand: '#f6f1e7'
}

/** Tab bar colours besides 'standard' (the original look), 'accent' and 'custom'. */
export const TAB_BAR_COLORS: Record<'white' | 'blue' | 'teal' | 'graphite' | 'purple' | 'green', string> = {
  white: '#ffffff',
  blue: '#2f5fb3',
  teal: '#0f7b83',
  graphite: '#3a3f47',
  purple: '#5b4bb7',
  green: '#2e7d4f'
}

/** The line between a light sidebar and the content, which would merge otherwise. */
export const STRONG_DIVIDER = '#cfd0d4'

const HEX = /^#[0-9a-f]{6}$/i

export function isHex(s: string | undefined): s is string {
  return !!s && HEX.test(s)
}

/** Relative luminance (WCAG) of #rrggbb, 0 (black) … 1 (white). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/** White text reads better than black on this colour. */
export function wantsLightText(hex: string): boolean {
  return luminance(hex) < 0.179
}

/** Black at `alpha` over #rrggbb. */
export function mixBlack(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * (1 - alpha)))
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('')
}

/** The sidebar's colour, or null for the stylesheet's own (gray, the dark theme, no custom colour yet). */
export function resolveSidebar(choice: SidebarColor, custom: string, dark: boolean): string | null {
  if (dark || choice === 'gray') return null
  if (choice === 'custom') return isHex(custom) ? custom.toLowerCase() : null
  return SIDEBAR_COLORS[choice] ?? null
}

/** A light sidebar (white, the light tints, a light colour of your own) gets a visible line. */
export function strongDivider(sidebar: string | null): boolean {
  return sidebar !== null && luminance(sidebar) > 0.85
}

export interface TabBarLook {
  /** Background, or null for the stylesheet's own (the standard look). */
  bg: string | null
  /** Text and icons on it are white. */
  lightText: boolean
}

/**
 * The tab bar's colour. In the dark theme a dark colour is kept, a bit darker; white, light
 * colours and the standard one give the dark theme's own bar.
 */
export function resolveTabBar(choice: TabBarColor, custom: string, accent: string, dark: boolean): TabBarLook {
  let c: string | null =
    choice === 'standard'
      ? null
      : choice === 'custom'
        ? isHex(custom) ? custom.toLowerCase() : null
        : choice === 'accent'
          ? isHex(accent) ? accent.toLowerCase() : null
          : TAB_BAR_COLORS[choice] ?? null
  if (c && dark) c = wantsLightText(c) ? mixBlack(c, 0.3) : null
  return { bg: c, lightText: !!c && wantsLightText(c) }
}
