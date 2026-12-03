// Sidebar toolbar metrics, shared by the sidebar and the main process (which lines the macOS
// window buttons up with the toolbar row).
import type { ToolbarSize } from './model'

/** Toolbar sizes (Settings → Toolbar): icon, button width/height; labels add room below. */
const TB_SIZE: Record<ToolbarSize, { icon: number; w: number; h: number }> = {
  small: { icon: 16, w: 28, h: 26 },
  medium: { icon: 18, w: 32, h: 30 },
  large: { icon: 20, w: 36, h: 34 }
}

export function toolbarMetrics(size: ToolbarSize, labels: boolean): { icon: number; w: number; h: number } {
  const m = TB_SIZE[size]
  return labels ? { ...m, w: m.w + 26, h: m.h + 14 } : m
}

/** Height of the toolbar row at the top of the sidebar (the tab bar is as high). */
export function toolbarRowHeight(size: ToolbarSize, labels: boolean): number {
  return Math.max(38, toolbarMetrics(size, labels).h + 10)
}

/**
 * Where the red/yellow/green buttons go so their centres line up with the toolbar icons.
 * Measured on the owner's screenshot (small toolbar, 38 px row): y 12 left the icons 3 pt lower
 * than the buttons, so 15 there; a taller row moves them down by half the difference.
 */
export function trafficLightPosition(size: ToolbarSize, labels: boolean): { x: number; y: number } {
  return { x: 14, y: 15 + Math.round((toolbarRowHeight(size, labels) - 38) / 2) }
}
