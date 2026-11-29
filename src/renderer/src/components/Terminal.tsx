import { useEffect, useRef, useState } from 'react'
import { Terminal as Xterm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { Tab } from '../store'
import { useStore, takeCreds } from '../store'
import { SessionOverlay } from './SessionOverlay'
import type { TermTheme } from '@shared/model'

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const DARK = {
  background: '#1e1e1e', foreground: '#e5e5e5', cursor: '#e5e5e5',
  selectionBackground: 'rgba(255,255,255,0.3)'
}
const LIGHT = {
  background: '#ffffff', foreground: '#1a1a1a', cursor: '#1a1a1a',
  selectionBackground: 'rgba(0,0,0,0.18)'
}

function resolveTheme(nodeTheme: TermTheme | 'default' | undefined, appDefault: TermTheme, appIsDark: boolean) {
  const t = !nodeTheme || nodeTheme === 'default' ? appDefault : nodeTheme
  if (t === 'dark') return DARK
  if (t === 'light') return LIGHT
  return appIsDark ? DARK : LIGHT // 'app' = follow the app theme
}

export function TerminalView({ tab, active }: { tab: Tab; active: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Xterm | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  // The padding around the terminal takes the terminal's own background (no frame in the app color).
  const [bg, setBg] = useState<string | undefined>(undefined)

  useEffect(() => {
    const node = useStore.getState().nodes.find((n) => n.id === tab.nodeId)
    const s = useStore.getState().settings
    const appIsDark = document.documentElement.classList.contains('dark')
    const theme = resolveTheme(node?.kind === 'ssh' ? node.termTheme : undefined, s.terminalTheme, appIsDark)
    setBg(theme.background)

    const term = new Xterm({
      fontFamily: 'ui-monospace, SF Mono, Menlo, monospace',
      fontSize: 13,
      cursorBlink: true,
      theme,
      allowProposedApi: true
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(boxRef.current!)
    fit.fit()
    termRef.current = term
    fitRef.current = fit

    const creds = takeCreds(tab.id)
    void window.orkestro.ssh
      .open({ sessionId: tab.id, nodeId: tab.nodeId!, cols: term.cols, rows: term.rows, ...creds })
      .then((r) => {
        if (!r.ok) useStore.getState().setTabStatus({ sessionId: tab.id, status: 'error', message: r.error })
      })

    const offData = window.orkestro.ssh.onData((e) => {
      if (e.sessionId === tab.id) term.write(b64ToBytes(e.data))
    })
    const dispInput = term.onData((d) => window.orkestro.ssh.input(tab.id, d))

    const ro = new ResizeObserver(() => {
      if (!boxRef.current || boxRef.current.offsetParent === null) return // hidden tab: don't re-measure
      fit.fit()
      window.orkestro.ssh.resize(tab.id, term.cols, term.rows)
    })
    ro.observe(boxRef.current!)

    return () => {
      offData()
      dispInput.dispose()
      ro.disconnect()
      term.dispose()
      termRef.current = null
    }
    // Once per tab (and again on reconnect).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.seq])

  // Became active: re-measure and focus.
  useEffect(() => {
    if (!active) return
    const t = termRef.current
    const f = fitRef.current
    if (!t || !f) return
    requestAnimationFrame(() => {
      f.fit()
      window.orkestro.ssh.resize(tab.id, t.cols, t.rows)
      t.focus()
    })
  }, [active, tab.id])

  return (
    <div className="relative h-full w-full" style={{ background: bg ?? 'var(--content)' }}>
      <SessionOverlay tab={tab} />
      <div ref={boxRef} className="h-full w-full" style={{ padding: '6px 10px' }} />
    </div>
  )
}
