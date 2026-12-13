import { useEffect, useMemo, useRef, useState } from 'react'
import { SessionOverlay } from './SessionOverlay'
import type { Tab } from '../store'
import type { RdpFrameEvent } from '@shared/ipc'
import { takeCreds, useStore } from '../store'
import { focusSoon } from '../focus'
import {
  scanFor,
  KBD_FLAGS_RELEASE,
  KBD_FLAGS_EXTENDED,
  PTR_MOVE,
  PTR_DOWN,
  PTR_BUTTON1,
  PTR_BUTTON2,
  PTR_BUTTON3,
  PTR_XFLAGS_DOWN,
  PTR_XFLAGS_BUTTON1,
  PTR_XFLAGS_BUTTON2
} from './rdp-keymap'
import {
  macModifier,
  modifierScancode,
  resolveMods,
  resolveRdp,
  resolveInput,
  remoteGeometry,
  WheelAccumulator,
  isDiscreteWheel,
  SCROLL_PX,
  NOTCH
} from '@shared/rdp'
import { IS_WIN } from '../platform'
import type { ModKey, ModTarget } from '@shared/model'

const WIN_MODS: Record<ModKey, ModTarget> = { shift: 'shift', ctrl: 'ctrl', alt: 'alt', cmd: 'win' }

const BUTTON: Record<number, number> = { 0: PTR_BUTTON1, 1: PTR_BUTTON3, 2: PTR_BUTTON2 }
/** Mouse back / forward buttons: RDP extended mouse buttons. */
const XBUTTON: Record<number, number> = { 3: PTR_XFLAGS_BUTTON1, 4: PTR_XFLAGS_BUTTON2 }

/** A printable character from a key press (one symbol, incl. surrogate pairs), or null. */
function typedChar(e: React.KeyboardEvent): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  const k = e.key
  if (!k || k === 'Dead' || [...k].length !== 1) return null
  return k
}

/** Live view metrics, read by the Connection info dialog. */
export interface RdpMetrics {
  remoteW: number
  remoteH: number
  viewW: number
  viewH: number
  dpr: number
  pixelExact: boolean
  highDpi: boolean
  desktopScale: number
}
export const rdpMetrics = new Map<string, RdpMetrics>()

const RESIZE_DEBOUNCE_MS = 300

/** Tools → Send Ctrl+Alt+Del: the real key combination (it can't be typed on a Mac). */
export function sendCtrlAltDel(sessionId: string): void {
  const k = window.orkestro.rdp.key
  const CTRL = 0x1d,
    ALT = 0x38,
    DEL = 0x53
  k(sessionId, 0, CTRL)
  k(sessionId, 0, ALT)
  k(sessionId, KBD_FLAGS_EXTENDED, DEL)
  k(sessionId, KBD_FLAGS_EXTENDED | KBD_FLAGS_RELEASE, DEL)
  k(sessionId, KBD_FLAGS_RELEASE, ALT)
  k(sessionId, KBD_FLAGS_RELEASE, CTRL)
}

/**
 * CSS cursor from a server cursor image. In High DPI mode the server draws the cursor in device
 * pixels (e.g. 64×64 at 200%), so it is given as a Retina image (image-set at `scale`x): normal
 * size, still sharp. The hotspot is in CSS pixels.
 */
function cursorCss(c: { url: string; hotX: number; hotY: number }, scale: number): string {
  if (scale <= 1) return `url(${c.url}) ${c.hotX} ${c.hotY}, default`
  const hx = Math.round(c.hotX / scale)
  const hy = Math.round(c.hotY / scale)
  return `-webkit-image-set(url(${c.url}) ${scale}x) ${hx} ${hy}, default`
}

export function RdpView({ tab, active }: { tab: Tab; active: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [remote, setRemote] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ w: 0, h: 0 })
  const remoteRef = useRef({ w: 0, h: 0 })
  const cursors = useRef(new Map<number, { url: string; hotX: number; hotY: number }>())
  // Keys pressed while ⌘ is held: macOS sends no key-up for them, so they are released with ⌘.
  const heldWithCmd = useRef(new Set<string>())
  const pressed = useRef(new Map<string, { code: number; flags: number }>())
  // Keys sent as characters (input "by characters"): their key-up is not sent.
  const typedAsChar = useRef(new Set<string>())
  // Caps Lock state last told to the server (null = not yet, or unknown after losing focus).
  const capsSent = useRef<boolean | null>(null)
  // Mouse buttons held on the server, to release them if the window loses focus.
  const buttonsDown = useRef(new Set<number>())
  const lastPos = useRef({ x: 0, y: 0 })
  // Display density: changes when the window moves between the MacBook screen and a monitor.
  const [dpr, setDpr] = useState(window.devicePixelRatio)
  // The server's first picture has come (since 1.37 the helper sends no blank screen buffer, so
  // the first frame is the server's). Until then the tab keeps "Connecting…".
  const [pictured, setPictured] = useState(false)
  const picturedRef = useRef(false)
  const wheelV = useRef(new WheelAccumulator(30))
  const wheelH = useRef(new WheelAccumulator(30))

  const scrollSpeed = useStore((s) => s.settings.scrollSpeed)
  // High DPI (Retina): the server gets device pixels and a Windows scale factor.
  // Selectors return stored values only: a new object per call would re-render forever.
  const node = useStore((s) => s.nodes.find((x) => x.id === tab.nodeId))
  const settings = useStore((s) => s.settings)
  const disp = useMemo(() => resolveRdp(node?.kind === 'rdp' ? node : undefined, settings), [node, settings])
  const dispRef = useRef(disp)
  dispRef.current = disp
  const geometry = (w: number, h: number) => remoteGeometry(w, h, window.devicePixelRatio, dispRef.current)
  useEffect(() => {
    wheelV.current.setSpeed(SCROLL_PX[scrollSpeed])
    wheelH.current.setSpeed(SCROLL_PX[scrollSpeed])
  }, [scrollSpeed])

  // Open the session and receive frames and cursor updates.
  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    picturedRef.current = false
    setPictured(false)
    const box = wrapRef.current!.getBoundingClientRect()
    const size = geometry(Math.max(640, box.width), Math.max(480, box.height))
    const w = size.w
    const h = size.h

    // Whole frames are queued and drawn together on the next display refresh, so the picture is
    // never shown half-updated (no visible seams while the server repaints).
    type Tiles = Extract<RdpFrameEvent, { kind: 'frame' }>['tiles']
    let queue: Tiles[] = []
    let raf = 0
    const draw = () => {
      raf = 0
      const frames = queue
      queue = []
      for (const tiles of frames) {
        for (const t of tiles) {
          // The helper sends RGBA with alpha 255: the pixels go to the canvas as they are.
          const n = t.w * t.h * 4
          if (t.data.byteLength !== n) continue
          ctx.putImageData(
            new ImageData(new Uint8ClampedArray(t.data.buffer as ArrayBuffer, t.data.byteOffset, n), t.w, t.h),
            t.x,
            t.y
          )
        }
      }
    }
    const offFrame = window.orkestro.rdp.onFrame((e) => {
      if (e.sessionId !== tab.id) return
      if (e.kind === 'size') {
        // Resizing the canvas clears it: frames queued for the old size are dropped.
        queue = []
        canvas.width = e.w
        canvas.height = e.h
        remoteRef.current = { w: e.w, h: e.h }
        setRemote({ w: e.w, h: e.h })
      } else {
        if (!picturedRef.current) {
          picturedRef.current = true
          setPictured(true)
        }
        queue.push(e.tiles)
        // A hidden or minimized window gets no animation frames: draw right away instead of
        // letting frames pile up (also if many are waiting).
        if (document.hidden || queue.length > 30) {
          if (raf) cancelAnimationFrame(raf)
          draw()
        } else if (!raf) raf = requestAnimationFrame(draw)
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
        if (e.rgba.byteLength === img.data.length) img.data.set(e.rgba)
        cx.putImageData(img, 0, 0)
        cursors.current.set(e.id, { url: c.toDataURL(), hotX: e.hotX, hotY: e.hotY })
      } else if (e.kind === 'cursor-set') {
        const cur = cursors.current.get(e.id)
        canvas.style.cursor = cur ? cursorCss(cur, geometry(1000, 1000).r) : 'default'
      } else if (e.kind === 'cursor-hide') {
        canvas.style.cursor = 'none'
      } else {
        canvas.style.cursor = 'default'
      }
    })

    const creds = takeCreds(tab.id)
    void window.orkestro.rdp
      .open({
        sessionId: tab.id,
        nodeId: tab.nodeId!,
        width: w,
        height: h,
        desktopScale: size.desktopScale,
        deviceScale: size.deviceScale,
        ...creds
      })
      .then((r) => {
        if (!r.ok) useStore.getState().setTabStatus({ sessionId: tab.id, status: 'error', message: r.error })
      })

    return () => {
      if (raf) cancelAnimationFrame(raf)
      offFrame()
      offCursor()
      rdpMetrics.delete(tab.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.seq])

  // Moving the window to a screen with another density (Retina ↔ monitor): rebuild the picture.
  useEffect(() => {
    let mq: MediaQueryList | null = null
    const watch = () => {
      mq?.removeEventListener('change', onChange)
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      mq.addEventListener('change', onChange)
    }
    const onChange = () => {
      setDpr(window.devicePixelRatio)
      watch()
    }
    watch()
    return () => mq?.removeEventListener('change', onChange)
  }, [])

  // A new connection starts with unknown lock keys: tell the server on the next key or click.
  useEffect(() => {
    if (tab.status === 'ready') capsSent.current = null
  }, [tab.status])

  // A server that draws nothing for a while after connecting: show the (black) session anyway.
  useEffect(() => {
    if (tab.status !== 'ready' || pictured) return
    const t = setTimeout(() => {
      picturedRef.current = true
      setPictured(true)
    }, 5000)
    return () => clearTimeout(t)
  }, [tab.status, pictured])

  // Follow the tab size: ask the server to resize the remote desktop (debounced).
  useEffect(() => {
    const wrap = wrapRef.current!
    let timer: ReturnType<typeof setTimeout> | null = null
    const request = (vw: number, vh: number) => {
      const g = geometry(vw, vh)
      if (g.fixed) return // a fixed resolution doesn't follow the window
      window.orkestro.rdp.resize(tab.id, g.w, g.h, g.desktopScale, g.deviceScale)
    }
    const ro = new ResizeObserver(() => {
      if (wrap.offsetParent === null) return // hidden tab: don't measure
      const r = wrap.getBoundingClientRect()
      // Fractional sizes round up: the remote picture must cover the whole view.
      const vw = Math.ceil(r.width)
      const vh = Math.ceil(r.height)
      setView({ w: vw, h: vh })
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => request(vw, vh), RESIZE_DEBOUNCE_MS)
    })
    ro.observe(wrap)
    // High DPI toggled or scale changed: apply right away.
    const r = wrap.getBoundingClientRect()
    if (wrap.offsetParent !== null && r.width > 0) request(Math.ceil(r.width), Math.ceil(r.height))
    return () => {
      ro.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [tab.id, tab.seq, disp.hidpi, disp.zoom, disp.resolution, dpr])

  // When the remote size matches the tab (±2 px), draw it 1:1: one remote pixel per CSS pixel,
  // i.e. exactly 2×2 device pixels on Retina, without smoothing. Otherwise fit and smooth.
  // In High DPI mode one remote pixel is one device pixel, so the CSS size is remote / dpr.
  // Remote pixels per CSS pixel; a fixed resolution is always fitted into the view.
  const geo = remoteGeometry(Math.max(1, view.w), Math.max(1, view.h), window.devicePixelRatio, disp)
  const cssW = remote.w / geo.r
  const cssH = remote.h / geo.r
  const pixelExact = !geo.fixed && remote.w > 0 && Math.abs(cssW - view.w) <= 2 && Math.abs(cssH - view.h) <= 2
  useEffect(() => {
    rdpMetrics.set(tab.id, {
      remoteW: remote.w,
      remoteH: remote.h,
      viewW: view.w,
      viewH: view.h,
      dpr,
      pixelExact,
      highDpi: disp.hidpi,
      desktopScale: geo.desktopScale
    })
  }, [tab.id, remote, view, pixelExact, disp.hidpi, geo.desktopScale, dpr])

  /** Caps Lock as on the Mac: told to the server whenever it differs (any key or click). */
  const syncCaps = (e: { getModifierState(key: string): boolean }) => {
    const on = e.getModifierState('CapsLock')
    if (capsSent.current === on) return
    capsSent.current = on
    window.orkestro.rdp.syncLocks(tab.id, on)
  }

  function remoteXY(e: React.MouseEvent): { x: number; y: number } {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    const { w, h } = remoteRef.current
    if (!w || !h || r.width === 0) return { x: 0, y: 0 }
    const x = Math.round(((e.clientX - r.left) / r.width) * w)
    const y = Math.round(((e.clientY - r.top) / r.height) * h)
    return { x: Math.max(0, Math.min(w - 1, x)), y: Math.max(0, Math.min(h - 1, y)) }
  }

  const onMove = (e: React.PointerEvent) => {
    const p = remoteXY(e)
    lastPos.current = p
    window.orkestro.rdp.mouse(tab.id, PTR_MOVE, p.x, p.y)
  }
  // Pointer capture: a button released outside the picture (or the window) still reaches the
  // server, so a drag never stays "held".
  const onDown = (e: React.PointerEvent) => {
    canvasRef.current?.focus()
    e.currentTarget.setPointerCapture(e.pointerId)
    syncCaps(e)
    const p = remoteXY(e)
    lastPos.current = p
    const x = XBUTTON[e.button]
    if (x) {
      e.preventDefault()
      window.orkestro.rdp.xmouse(tab.id, PTR_XFLAGS_DOWN | x, p.x, p.y)
    } else window.orkestro.rdp.mouse(tab.id, PTR_DOWN | (BUTTON[e.button] ?? PTR_BUTTON1), p.x, p.y)
    buttonsDown.current.add(e.button)
  }
  const onUp = (e: React.PointerEvent) => {
    const p = remoteXY(e)
    const x = XBUTTON[e.button]
    if (x) {
      e.preventDefault()
      window.orkestro.rdp.xmouse(tab.id, x, p.x, p.y)
    } else window.orkestro.rdp.mouse(tab.id, BUTTON[e.button] ?? PTR_BUTTON1, p.x, p.y)
    buttonsDown.current.delete(e.button)
  }
  const releaseButtons = () => {
    const { x, y } = lastPos.current
    for (const b of buttonsDown.current) {
      const xb = XBUTTON[b]
      if (xb) window.orkestro.rdp.xmouse(tab.id, xb, x, y)
      else window.orkestro.rdp.mouse(tab.id, BUTTON[b] ?? PTR_BUTTON1, x, y)
    }
    buttonsDown.current.clear()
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
    typedAsChar.current.clear()
    releaseButtons()
    capsSent.current = null // may change while we're away
  }

  const onKey = (e: React.KeyboardEvent, release: boolean) => {
    e.preventDefault()
    const st = useStore.getState()
    const node = st.nodes.find((n) => n.id === tab.nodeId)
    const rdpNode = node?.kind === 'rdp' ? node : undefined
    // Windows: the keys are the server's own (the Windows key stays the Windows key); the Mac
    // modifier settings are for ⌘ / ⌥ / ⌃ on a Mac.
    const mods = IS_WIN ? WIN_MODS : resolveMods(rdpNode, st.settings)

    // Caps Lock: macOS reports only "down" when it turns on and only "up" when it turns off, so
    // the key itself is not passed on — the server gets the lock state instead.
    syncCaps(e)
    if (e.code === 'CapsLock') return

    // Input by characters: printable keys go as Unicode in the Mac layout.
    if (release && typedAsChar.current.delete(e.code)) return
    if (!release && resolveInput(rdpNode, st.settings) === 'chars') {
      const ch = typedChar(e)
      if (ch && !macModifier(e.code)) {
        typedAsChar.current.add(e.code)
        for (let i = 0; i < ch.length; i++) {
          const unit = ch.charCodeAt(i)
          window.orkestro.rdp.unicode(tab.id, 0, unit)
          window.orkestro.rdp.unicode(tab.id, KBD_FLAGS_RELEASE, unit)
        }
        return
      }
    }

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
    } else if (!release) {
      // A key without a scancode: its character as Unicode (down and up).
      const ch = typedChar(e) ?? (e.key.length === 1 ? e.key : null)
      if (ch)
        for (let i = 0; i < ch.length; i++) {
          window.orkestro.rdp.unicode(tab.id, 0, ch.charCodeAt(i))
          window.orkestro.rdp.unicode(tab.id, KBD_FLAGS_RELEASE, ch.charCodeAt(i))
        }
    }
  }

  /** The desktop takes the keyboard. Already focused: no focus event comes, so main is told here. */
  const takeKeys = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (document.activeElement === canvas) window.orkestro.rdp.focus(tab.id, true)
    else canvas.focus()
  }

  useEffect(() => {
    // Hidden or removed while focused: no blur fires, so ⌘ shortcuts are handed back here (main
    // ignores it if another view has the keyboard by now).
    if (!active) {
      window.orkestro.rdp.focus(tab.id, false)
      return
    }
    const cancel = focusSoon(takeKeys)
    return () => {
      cancel()
      window.orkestro.rdp.focus(tab.id, false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, tab.id])

  // The tab was chosen again (its tab, the tree): the keyboard comes back here even if it was shown.
  const focusAsk = useStore((s) => (s.sessionFocus?.id === tab.id ? s.sessionFocus.n : 0))
  useEffect(() => {
    if (!focusAsk || !active) return
    return focusSoon(takeKeys)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusAsk])

  // Main gives ⌘ shortcuts back to the app when a session ends; a reconnect in this view (still
  // focused) takes them again.
  useEffect(() => {
    if (tab.status === 'ready' && document.activeElement === canvasRef.current) window.orkestro.rdp.focus(tab.id, true)
  }, [tab.status, tab.id])

  // Losing focus (switching apps or tabs): release everything so no key stays stuck.
  useEffect(() => {
    const onBlur = () => releaseAll()
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const canvasStyle: React.CSSProperties = pixelExact
    ? { width: cssW, height: cssH, flexShrink: 0, imageRendering: geo.r === 1 ? 'pixelated' : 'auto' }
    : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', imageRendering: 'auto' }

  return (
    <div
      ref={wrapRef}
      // 1:1: from the top-left corner (an extra remote pixel is cut at the right/bottom); fitted: centered.
      className={`relative flex h-full w-full overflow-hidden ${pixelExact ? 'items-start justify-start' : 'items-center justify-center'}`}
      // Black behind the remote picture in both themes (margins, resizing), as RDP apps do.
      style={{ background: '#000' }}
    >
      <SessionOverlay tab={tab} holdConnecting={!pictured} />
      <canvas
        ref={canvasRef}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={releaseButtons}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => onKey(e, false)}
        onKeyUp={(e) => onKey(e, true)}
        data-session-keys=""
        onFocus={() => window.orkestro.rdp.focus(tab.id, true)}
        onBlur={() => {
          window.orkestro.rdp.focus(tab.id, false)
          releaseAll()
        }}
        className="outline-none"
        style={canvasStyle}
      />
    </div>
  )
}
