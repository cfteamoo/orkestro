import { useEffect, useRef } from 'react'
import type { Tab } from '../store'
import { takeCreds } from '../store'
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

const BUTTON: Record<number, number> = { 0: PTR_BUTTON1, 1: PTR_BUTTON3, 2: PTR_BUTTON2 }

export function RdpView({ tab, active }: { tab: Tab; active: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const sizeRef = useRef({ w: 0, h: 0 })

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctxRef.current = ctx

    // Размер под контейнер (целыми, чтобы картинка была чёткой).
    const box = wrapRef.current!.getBoundingClientRect()
    const w = Math.max(640, Math.round(box.width))
    const h = Math.max(480, Math.round(box.height))

    const offFrame = window.orkestro.rdp.onFrame((e) => {
      if (e.sessionId !== tab.id) return
      if (e.kind === 'size') {
        canvas.width = e.w
        canvas.height = e.h
        sizeRef.current = { w: e.w, h: e.h }
      } else {
        // BGRA → RGBA + непрозрачность.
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

    const creds = takeCreds(tab.id)
    void window.orkestro.rdp
      .open({ sessionId: tab.id, nodeId: tab.nodeId!, width: w, height: h, ...creds })
      .then((r) => {
        if (!r.ok) {
          ctx.fillStyle = '#1e1e1e'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = '#ff5257'
          ctx.font = '14px sans-serif'
          ctx.fillText(`Не удалось подключиться: ${r.error ?? ''}`, 16, 28)
        }
      })

    return () => {
      offFrame()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  // Координаты мыши из CSS-пикселей в пиксели удалённого экрана.
  function remoteXY(e: React.MouseEvent): { x: number; y: number } {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    const { w, h } = sizeRef.current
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
    // RDP: положительное колесо — от себя (вверх). У браузера deltaY вниз положительный.
    window.orkestro.rdp.wheel(tab.id, Math.round(-e.deltaY))
  }

  const sendKey = (e: React.KeyboardEvent, release: boolean) => {
    const s = scanFor(e.code)
    if (s) {
      e.preventDefault()
      let flags = 0
      if (s.ext) flags |= KBD_FLAGS_EXTENDED
      if (release) flags |= KBD_FLAGS_RELEASE
      window.orkestro.rdp.key(tab.id, flags, s.code)
    } else if (!release && e.key.length === 1) {
      e.preventDefault()
      window.orkestro.rdp.unicode(tab.id, 0, e.key.charCodeAt(0))
    }
  }

  useEffect(() => {
    if (active) canvasRef.current?.focus()
  }, [active])

  return (
    <div ref={wrapRef} className="flex h-full w-full items-center justify-center overflow-hidden" style={{ background: '#111' }}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        onMouseMove={onMove}
        onMouseDown={onDown}
        onMouseUp={onUp}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => sendKey(e, false)}
        onKeyUp={(e) => sendKey(e, true)}
        className="outline-none"
        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', imageRendering: 'pixelated' }}
      />
    </div>
  )
}
