import { useEffect, useRef, useState } from 'react'
import type { Tab } from '../store'
import { takeCreds, useStore } from '../store'
import {
  scanFor,
  KBD_FLAGS_RELEASE,
  KBD_FLAGS_EXTENDED,
  PTR_MOVE,
  PTR_DOWN,
  PTR_BUTTON1,
  PTR_BUTTON2,
  PTR_BUTTON3
} from './rdp-keymap'
import { macModifier, modifierScancode, resolveMods, WheelAccumulator, isDiscreteWheel, SCROLL_PX, NOTCH } from '@shared/rdp'

const BUTTON: Record<number, number> = { 0: PTR_BUTTON1, 1: PTR_BUTTON3, 2: PTR_BUTTON2 }

/** Live view metrics, read by the Connection info dialog. */
export interface RdpMetrics {
  remoteW: number
  remoteH: number
  viewW: number
  viewH: number
  dpr: number
  pixelExact: boolean
}
export const rdpMetrics = new Map<string, RdpMetrics>()

const RESIZE_DEBOUNCE_MS = 300

export function RdpView({ tab, active }: { tab: Tab; active: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [remote, setRemote] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ w: 0, h: 0 })
  const remoteRef = useRef({ w: 0, h: 0 })
  const cursors = useRef(new Map<number, string>())
  // Keys pressed while ⌘ is held: macOS sends no key-up for them, so they are released with ⌘.
  const heldWithCmd = useRef(new Set<string>())
  const pressed = useRef(new Map<string, { code: number; flags: number }>())
  const wheelV = useRef(new WheelAccumulator(30))
  const wheelH = useRef(new WheelAccumulator(30))

  const scrollSpeed = useStore((s) => s.settings.scrollSpeed)
  useEffect(() => {
    wheelV.current.setSpeed(SCROLL_PX[scrollSpeed])
    wheelH.current.setSpeed(SCROLL_PX[scrollSpeed])
  }, [scrollSpeed])

  // Open the session and receive frames and cursor updates.
  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    const box = wrapRef.current!.getBoundingClientRect()
    const w = Math.max(640, Math.floor(box.width)) & ~1
    const h = Math.max(480, Math.floor(box.height))

    const offFrame = window.orkestro.rdp.onFrame((e) => {
      if (e.sessionId !== tab.id) return
      if (e.kind === 'size') {
        canvas.width = e.w
        canvas.height = e.h
        remoteRef.current = { w: e.w, h: e.h }
        setRemote({ w: e.w, h: e.h })
      } else {
        // BGRA → RGBA, opaque.
        const src = e.data
        const img = ctx.createImageData(e.w, e.h)
        const dst = img.data
        for (let i = 0; i < src.length; i += 4) {
          dst[i] = src[i + 2]!
          dst[i + 1] = src[i + 1]!
          dst[i + 2] = src[i]!
          dst[i + 3] = 255
        }
        ctx.putImageData(img, e.x, e.y)
      }
    })

    // Remote cursor. Images are converted synchronously (toDataURL), so a "set" can never be
    // overtaken by an older, slower image: the cursor cannot get stuck on a stale "busy" shape.
    const offCursor = window.orkestro.rdp.onCursor((e) => {
      if (e.sessionId !== tab.id) return
      if (e.kind === 'cursor-new') {
        const c = document.createElement('canvas')
        c.width = e.w
        c.height = e.h
        const cx = c.getContext('2d')!
        const img = cx.createImageData(e.w, e.h)
        const s = e.bgra
        for (let i = 0; i < s.length; i += 4) {
          img.data[i] = s[i + 2]!
          img.data[i + 1] = s[i + 1]!
          img.data[i + 2] = s[i]!
          img.data[i + 3] = s[i + 3]!
        }
        cx.putImageData(img, 0, 0)
        cursors.current.set(e.id, `url(${c.toDataURL()}) ${e.hotX} ${e.hotY}, default`)
      } else if (e.kind === 'cursor-set') {
        canvas.style.cursor = cursors.current.get(e.id) ?? 'default'
      } else if (e.kind === 'cursor-hide') {
        canvas.style.cursor = 'none'
      } else {
        canvas.style.cursor = 'default'
      }
    })

    const creds = takeCreds(tab.id)
    void window.orkestro.rdp.open({ sessionId: tab.id, nodeId: tab.nodeId!, width: w, height: h, ...creds }).then((r) => {
      if (!r.ok) useStore.getState().setTabStatus({ sessionId: tab.id, status: 'error', message: r.error })
    })

    return () => {
      offFrame()
      offCursor()
      rdpMetrics.delete(tab.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.seq])

  // Follow the tab size: ask the server to resize the remote desktop (debounced).
  useEffect(() => {
    const wrap = wrapRef.current!
    let timer: ReturnType<typeof setTimeout> | null = null
    const ro = new ResizeObserver(() => {
      if (wrap.offsetParent === null) return // hidden tab: don't measure
      const r = wrap.getBoundingClientRect()
      const vw = Math.floor(r.width)
      const vh = Math.floor(r.height)
      setView({ w: vw, h: vh })
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => window.orkestro.rdp.resize(tab.id, vw & ~1, vh), RESIZE_DEBOUNCE_MS)
    })
    ro.observe(wrap)
    return () => {
      ro.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [tab.id, tab.seq])

  // When the remote size matches the tab (±2 px), draw it 1:1: one remote pixel per CSS pixel,
  // i.e. exactly 2×2 device pixels on Retina, without smoothing. Otherwise fit and smooth.
  const pixelExact = remote.w > 0 && Math.abs(remote.w - view.w) <= 2 && Math.abs(remote.h - view.h) <= 2
  useEffect(() => {
    rdpMetrics.set(tab.id, {
      remoteW: remote.w,
      remoteH: remote.h,
      viewW: view.w,
      viewH: view.h,
      dpr: window.devicePixelRatio,
      pixelExact
    })
  }, [tab.id, remote, view, pixelExact])

  function remoteXY(e: React.MouseEvent): { x: number; y: number } {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    const { w, h } = remoteRef.current
    if (!w || !h || r.width === 0) return { x: 0, y: 0 }
    const x = Math.round(((e.clientX - r.left) / r.width) * w)
    const y = Math.round(((e.clientY - r.top) / r.height) * h)
    return { x: Math.max(0, Math.min(w - 1, x)), y: Math.max(0, Math.min(h - 1, y)) }
  }

  const onMove = (e: React.MouseEvent) => {
    const { x, y } = remoteXY(e)
    window.orkestro.rdp.mouse(tab.id, PTR_MOVE, x, y)
  }
  const onDown = (e: React.MouseEvent) => {
    canvasRef.current?.focus()
    const { x, y } = remoteXY(e)
    window.orkestro.rdp.mouse(tab.id, PTR_DOWN | (BUTTON[e.button] ?? PTR_BUTTON1), x, y)
  }
  const onUp = (e: React.MouseEvent) => {
    const { x, y } = remoteXY(e)
    window.orkestro.rdp.mouse(tab.id, BUTTON[e.button] ?? PTR_BUTTON1, x, y)
  }
  const onWheel = (e: React.WheelEvent) => {
    const ne = e.nativeEvent as WheelEvent & { wheelDeltaY?: number; wheelDeltaX?: number }
    if (e.deltaY !== 0) {
      const n = wheelV.current.feed(e.deltaY, isDiscreteWheel(e.deltaMode, ne.wheelDeltaY, e.deltaY))
      // RDP: positive = away from the user (up); browser deltaY is positive downwards.
      if (n) window.orkestro.rdp.wheel(tab.id, -n * NOTCH, false)
    }
    if (e.deltaX !== 0) {
      const n = wheelH.current.feed(e.deltaX, isDiscreteWheel(e.deltaMode, ne.wheelDeltaX, e.deltaX))
      if (n) window.orkestro.rdp.wheel(tab.id, n * NOTCH, true)
    }
  }

  const sendScan = (codeKey: string, code: number, ext: boolean, release: boolean) => {
    let flags = ext ? KBD_FLAGS_EXTENDED : 0
    if (release) {
      flags |= KBD_FLAGS_RELEASE
      pressed.current.delete(codeKey)
    } else {
      pressed.current.set(codeKey, { code, flags })
    }
    window.orkestro.rdp.key(tab.id, flags, code)
  }

  const releaseAll = () => {
    for (const [, k] of pressed.current) window.orkestro.rdp.key(tab.id, k.flags | KBD_FLAGS_RELEASE, k.code)
    pressed.current.clear()
    heldWithCmd.current.clear()
  }

  const onKey = (e: React.KeyboardEvent, release: boolean) => {
    e.preventDefault()
    const st = useStore.getState()
    const node = st.nodes.find((n) => n.id === tab.nodeId)
    const mods = resolveMods(node?.kind === 'rdp' ? node : undefined, st.settings)

    const mod = macModifier(e.code)
    if (mod) {
      const sc = modifierScancode(mods[mod.key], mod.right)
      if (sc) sendScan(e.code, sc.code, sc.ext, release)
      if (mod.key === 'cmd' && release) {
        // macOS doesn't send key-up for keys pressed together with ⌘: release them now.
        for (const k of heldWithCmd.current) {
          const p = pressed.current.get(k)
          if (p) sendScan(k, p.code, (p.flags & KBD_FLAGS_EXTENDED) !== 0, true)
        }
        heldWithCmd.current.clear()
      }
      return
    }

    const s = scanFor(e.code)
    if (s) {
      if (!release && e.metaKey) heldWithCmd.current.add(e.code)
      if (release) heldWithCmd.current.delete(e.code)
      sendScan(e.code, s.code, !!s.ext, release)
    } else if (!release && e.key.length === 1) {
      window.orkestro.rdp.unicode(tab.id, 0, e.key.charCodeAt(0))
    }
  }

  useEffect(() => {
    if (active) canvasRef.current?.focus()
  }, [active])

  // Losing focus (switching apps or tabs): release everything so no key stays stuck.
  useEffect(() => {
    const onBlur = () => releaseAll()
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const canvasStyle: React.CSSProperties = pixelExact
    ? { width: remote.w, height: remote.h, imageRendering: 'pixelated' }
    : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', imageRendering: 'auto' }

  return (
    <div ref={wrapRef} className="relative flex h-full w-full items-center justify-center overflow-hidden" style={{ background: '#111' }}>
      <RdpOverlay tab={tab} />
      <canvas
        ref={canvasRef}
        tabIndex={0}
        onMouseMove={onMove}
        onMouseDown={onDown}
        onMouseUp={onUp}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => onKey(e, false)}
        onKeyUp={(e) => onKey(e, true)}
        onFocus={() => window.orkestro.rdp.focus(true)}
        onBlur={() => {
          window.orkestro.rdp.focus(false)
          releaseAll()
        }}
        className="outline-none"
        style={canvasStyle}
      />
    </div>
  )
}

/** Connection state over the picture: connecting (with seconds), error with log, closed. */
function RdpOverlay({ tab }: { tab: Tab }) {
  const [elapsed, setElapsed] = useState(0)
  const host = useStore((s) => {
    const n = s.nodes.find((x) => x.id === tab.nodeId)
    return n && n.kind !== 'folder' ? n.host : ''
  })
  const vpnStep = useStore((s) => s.vpnSteps[tab.id])

  useEffect(() => {
    if (tab.status !== 'connecting') return
    const start = Date.now()
    setElapsed(0)
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500)
    return () => clearInterval(t)
  }, [tab.status, tab.seq])

  if (tab.status === 'ready') return null

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center p-8" style={{ background: 'rgba(17,17,17,0.92)' }}>
      {tab.status === 'connecting' && (
        <div className="flex flex-col items-center gap-3 text-[13px]" style={{ color: '#d1d1d6' }}>
          <svg className="spinner" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M12 3a9 9 0 1 0 9 9" />
          </svg>
          {vpnStep ? (
            <>
              <div style={{ color: vpnStep.done ? '#8e8e93' : '#d1d1d6' }}>
                {vpnStep.done ? '✓' : '1.'} VPN «{vpnStep.name}»{vpnStep.done ? '' : '…'}
              </div>
              <div style={{ color: vpnStep.done ? '#d1d1d6' : '#8e8e93' }}>2. Сервер {host}{vpnStep.done ? '…' : ''}</div>
            </>
          ) : (
            <div>Подключение к {host || 'серверу'}…</div>
          )}
          <div style={{ color: '#8e8e93' }}>{elapsed} с</div>
        </div>
      )}
      {(tab.status === 'error' || tab.status === 'closed') && (
        <div className="flex max-w-[640px] flex-col gap-3" style={{ color: '#d1d1d6' }}>
          <div className="text-[15px] font-semibold" style={{ color: tab.status === 'error' ? '#ff6961' : '#d1d1d6' }}>
            {tab.status === 'error' ? 'Не удалось подключиться' : 'Сессия завершена'}
          </div>
          {tab.statusMessage && (
            <pre
              className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-[8px] p-3 text-[11px]"
              style={{ background: '#1c1c1e', userSelect: 'text', fontFamily: 'ui-monospace, Menlo, monospace' }}
            >
              {tab.statusMessage}
            </pre>
          )}
          <div className="flex gap-2">
            <button className="mac-button primary" onClick={() => useStore.getState().reconnectTab(tab.id)}>
              Переподключить
            </button>
            {tab.statusMessage && (
              <button className="mac-button" onClick={() => void window.orkestro.app.copyText(tab.statusMessage ?? '')}>
                Скопировать текст
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
