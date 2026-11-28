// Remembers the main window's size, position, maximized and full-screen state between launches.

import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

export interface WindowState {
  bounds?: Rectangle
  maximized?: boolean
  fullScreen?: boolean
}

const DEFAULT_SIZE = { width: 1200, height: 760 }

function statePath(): string {
  return join(app.getPath('userData'), 'window-state.json')
}

export function loadWindowState(): WindowState {
  try {
    return JSON.parse(readFileSync(statePath(), 'utf8')) as WindowState
  } catch {
    return {}
  }
}

/** Bounds are used only if they are still (mostly) visible on a connected display. */
export function visibleBounds(state: WindowState): Rectangle | undefined {
  const b = state.bounds
  if (!b || b.width < 400 || b.height < 300) return undefined
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
    const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
    return ix >= 200 && iy >= 100
  })
  return onScreen ? b : undefined
}

export function initialSize(state: WindowState): { width: number; height: number; x?: number; y?: number } {
  const b = visibleBounds(state)
  return b ? { width: b.width, height: b.height, x: b.x, y: b.y } : DEFAULT_SIZE
}

/** Restore maximized/full-screen after creation and keep the state file up to date. */
export function trackWindowState(win: BrowserWindow, state: WindowState): void {
  if (state.fullScreen) win.setFullScreen(true)
  else if (state.maximized) win.maximize()

  let timer: NodeJS.Timeout | null = null
  const save = () => {
    if (win.isDestroyed()) return
    const next: WindowState = {
      // Normal bounds: the size to return to when leaving maximized/full screen.
      bounds: win.getNormalBounds(),
      maximized: win.isMaximized(),
      fullScreen: win.isFullScreen()
    }
    try {
      mkdirSync(dirname(statePath()), { recursive: true })
      writeFileSync(statePath(), JSON.stringify(next))
    } catch {
      /* not critical */
    }
  }
  const saveSoon = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 400)
  }
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'] as const) {
    win.on(ev as 'resize', saveSoon)
  }
  win.on('close', () => {
    if (timer) clearTimeout(timer)
    save()
  })
}
