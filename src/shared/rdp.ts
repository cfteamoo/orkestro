// RDP option resolution and input helpers shared by main and renderer. Pure functions.

import type { TreeNode, Settings, GfxMode, PerfKey, ModKey, ModTarget, RdpNode, ScrollSpeed, RdpScale } from './model'
import { PERF_KEYS, MOD_KEYS } from './model'
import { resolveInherited } from './tree'

/** Graphics mode: connection → folders up the tree → global. */
export function resolveGfx(nodes: TreeNode[], nodeId: string, settings: Settings) {
  return resolveInherited<GfxMode>(
    nodes,
    nodeId,
    (n) => (n.kind === 'rdp' || n.kind === 'folder' ? n.gfx : undefined),
    settings.rdpGfx
  )
}

/** Performance flags: per-connection override or global value. */
export function resolvePerf(node: RdpNode, settings: Settings): Record<PerfKey, boolean> {
  const out = {} as Record<PerfKey, boolean>
  for (const k of PERF_KEYS) {
    const o = node.perf?.[k]
    out[k] = o === 'on' ? true : o === 'off' ? false : settings.rdpPerf[k]
  }
  return out
}

export function resolveMods(node: RdpNode | undefined, settings: Settings): Record<ModKey, ModTarget> {
  const out = {} as Record<ModKey, ModTarget>
  for (const k of MOD_KEYS) out[k] = node?.mods?.[k] ?? settings.rdpMods[k]
  return out
}

// ---- High DPI ----

export interface HighDpi {
  on: boolean
  /** Windows desktop scale, % (100 when High DPI is off). */
  desktopScale: number
  /** Device scale factor sent alongside (the protocol allows 100, 140 or 180). */
  deviceScale: number
}

/** Device scale factor matching a desktop scale (MS-RDPBCGR allows 100, 140, 180). */
export function deviceScaleFor(desktopScale: number): number {
  if (desktopScale >= 180) return 180
  if (desktopScale >= 140) return 140
  return 100
}

export function resolveHighDpi(node: RdpNode | undefined, settings: Settings): HighDpi {
  const on = node?.highDpi === 'on' ? true : node?.highDpi === 'off' ? false : settings.rdpHighDpi
  const scale: RdpScale = node?.scale ?? settings.rdpScale
  return on ? { on, desktopScale: scale, deviceScale: deviceScaleFor(scale) } : { on, desktopScale: 100, deviceScale: 100 }
}

/**
 * Remote desktop size for a view of cssW×cssH CSS pixels. Normal mode: one remote pixel per CSS
 * pixel (2×2 device pixels on Retina). High DPI: one remote pixel per device pixel.
 * Windows needs an even width. Both sizes are rounded up, never down, so the picture always
 * covers the view (at most 1 extra pixel is cut off at the right/bottom edge — no empty strip).
 */
export function remoteSizeFor(cssW: number, cssH: number, dpr: number, hidpi: boolean): { w: number; h: number } {
  const k = hidpi ? dpr : 1
  const w = Math.ceil(cssW * k - 0.001)
  return { w: w + (w & 1), h: Math.ceil(cssH * k - 0.001) }
}

/** Options string for the helper (ORK_RDP_OPTS). */
export function helperOptions(gfx: GfxMode, perf: Record<PerfKey, boolean>, hidpi?: HighDpi): string {
  const parts = [`gfx=${gfx}`, ...PERF_KEYS.map((k) => `${k}=${perf[k] ? 1 : 0}`)]
  if (hidpi?.on) parts.push(`dsf=${hidpi.desktopScale}`, `devsf=${hidpi.deviceScale}`)
  return parts.join(';')
}

// ---- modifiers ----

/** Which Mac modifier a KeyboardEvent.code belongs to, and on which side. */
export function macModifier(code: string): { key: ModKey; right: boolean } | null {
  switch (code) {
    case 'ShiftLeft': return { key: 'shift', right: false }
    case 'ShiftRight': return { key: 'shift', right: true }
    case 'ControlLeft': return { key: 'ctrl', right: false }
    case 'ControlRight': return { key: 'ctrl', right: true }
    case 'AltLeft': return { key: 'alt', right: false }
    case 'AltRight': return { key: 'alt', right: true }
    case 'MetaLeft': return { key: 'cmd', right: false }
    case 'MetaRight': return { key: 'cmd', right: true }
    default: return null
  }
}

/** Scancode (set 1) and extended flag for a remote modifier; null = send nothing. */
export function modifierScancode(target: ModTarget, right: boolean): { code: number; ext: boolean } | null {
  switch (target) {
    case 'shift': return { code: right ? 0x36 : 0x2a, ext: false }
    case 'ctrl': return { code: 0x1d, ext: right }
    case 'alt': return { code: 0x38, ext: right }
    case 'win': return { code: right ? 0x5c : 0x5b, ext: true }
    case 'none': return null
  }
}

// ---- wheel / trackpad ----

export const NOTCH = 120

/** Pixels of trackpad movement per wheel notch (linear, no acceleration). */
export const SCROLL_PX: Record<ScrollSpeed, number> = { slow: 60, normal: 30, fast: 15 }

/**
 * Turns browser wheel events into whole RDP wheel notches.
 * A mouse wheel gives exactly one notch per click; a trackpad's small deltas are summed
 * into notches without acceleration, keeping the remainder for the next event.
 */
export class WheelAccumulator {
  private acc = 0
  constructor(private pxPerNotch: number) {}

  setSpeed(px: number): void {
    this.pxPerNotch = px
  }

  /** delta: browser delta (positive = down/right). Returns notches (positive = down/right). */
  feed(delta: number, discreteWheel: boolean): number {
    if (discreteWheel) {
      this.acc = 0
      return delta === 0 ? 0 : Math.sign(delta)
    }
    // Direction change: start over so a reversal reacts immediately.
    if (this.acc !== 0 && Math.sign(delta) !== Math.sign(this.acc)) this.acc = 0
    this.acc += delta
    const notches = Math.trunc(this.acc / this.pxPerNotch)
    this.acc -= notches * this.pxPerNotch
    return notches
  }
}

/** Heuristic: is this wheel event from a notched mouse wheel (not a trackpad)? */
export function isDiscreteWheel(deltaMode: number, wheelDelta: number | undefined, delta: number): boolean {
  if (deltaMode === 1 || deltaMode === 2) return true // lines / pages
  return wheelDelta !== undefined && wheelDelta !== 0 && Math.abs(wheelDelta) % NOTCH === 0 && Math.abs(delta) >= 4
}
