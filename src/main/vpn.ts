// VPN per folder (macOS; Windows through vpnWin.ts). Brings up the VPN service a connection needs before connecting and
// looks after the VPNs its sessions use, whether Orkestro started them or they were connected by
// hand: they are disconnected when no longer needed and switched with a question.
//
// - The service list comes from `scutil --nc list`; full names from
//   `networksetup -listallnetworkservices` (scutil truncates long names). Modems are hidden.
// - L2TP is started with `networksetup -connectpppoeservice` (avoids the
//   "missing IPSec shared secret" window); other types with `scutil --nc start <id>`.
// - Right after a VPN reports "connected", macOS may not have its routes yet: a connection made
//   then leaves the old way and never gets an answer. So Orkestro waits (briefly) until the
//   route to the server changes, and the session tries once more if the server stays silent.
// - The tab bar shows every VPN that is connected, whoever connected it: refresh() is called
//   every few seconds while the window is visible.
// - Every VPN action goes to the log (which session, and why).

import { execFile } from 'node:child_process'
import { isIP } from 'node:net'
import { promisify } from 'node:util'
import type { BrowserWindow } from 'electron'
import {
  mergeVpnList,
  parseStatus,
  parseRouteInterface,
  isL2tp,
  type VpnService,
  type VpnState,
  type VpnStep
} from '@shared/vpn'
import { T } from './i18n'
import { log } from './log'
import { listWinVpns, winStatus, winStart, winStop, winRouteInterface } from './vpnWin'

const run = promisify(execFile)

const CONNECT_TIMEOUT_MS = 60_000

const WIN = process.platform === 'win32'

export async function listVpns(): Promise<VpnService[]> {
  if (WIN) return listWinVpns()
  if (process.platform !== 'darwin') return []
  const [nc, services] = await Promise.all([
    run('/usr/sbin/scutil', ['--nc', 'list'])
      .then((r) => r.stdout)
      .catch(() => ''),
    run('/usr/sbin/networksetup', ['-listallnetworkservices'])
      .then((r) => r.stdout)
      .catch(() => '')
  ])
  return mergeVpnList(nc, services)
}

async function status(v: VpnService): Promise<VpnState> {
  try {
    const r = await run('/usr/sbin/scutil', ['--nc', 'status', v.id])
    return parseStatus(r.stdout)
  } catch {
    return 'unknown'
  }
}

async function start(v: VpnService): Promise<void> {
  if (isL2tp(v.type)) await run('/usr/sbin/networksetup', ['-connectpppoeservice', v.name])
  else await run('/usr/sbin/scutil', ['--nc', 'start', v.id])
}

async function stop(v: VpnService): Promise<void> {
  try {
    if (isL2tp(v.type)) await run('/usr/sbin/networksetup', ['-disconnectpppoeservice', v.name])
    else await run('/usr/sbin/scutil', ['--nc', 'stop', v.id])
  } catch {
    /* already down */
  }
}

/** The interface the route to a host goes through (a name is resolved); null = no route. */
async function routeInterface(host: string): Promise<string | null> {
  if (process.platform !== 'darwin') return null
  try {
    const family = isIP(host) === 6 ? ['-inet6'] : []
    const r = await run('/sbin/route', ['-n', 'get', ...family, host], { timeout: 3000 })
    return parseRouteInterface(r.stdout)
  } catch {
    return null // no route yet, or the name does not resolve yet
  }
}

interface Owned {
  service: VpnService
  sessions: Set<string>
}

/** A VPN that goes down before another company's VPN comes up. */
interface Leaving {
  service: VpnService
  /** Orkestro sessions that lose their connection. */
  sessions: number
  /** Orkestro looks after it (false: connected by hand, no session has used it). */
  ours: boolean
}

/** System calls, replaceable in tests. */
export interface VpnOps {
  list(): Promise<VpnService[]>
  status(v: VpnService): Promise<VpnState>
  start(v: VpnService): Promise<void>
  stop(v: VpnService): Promise<void>
  /** Ask before switching companies: true = switch. sessions = 0: no Orkestro session uses it. */
  confirmSwitch(name: string, otherName: string, sessions: number): Promise<boolean>
  routeInterface(host: string): Promise<string | null>
}

export interface VpnEvents {
  step: (sessionId: string, step: VpnStep | null) => void
  /** The VPNs connected now, whoever connected them (the tab bar shows them). */
  active: (names: string[]) => void
  /**
   * A VPN went down (or was disconnected) under these sessions: they can't work any more and end
   * now — over a gone VPN a connection takes minutes to notice by itself (RDP waits for TCP).
   */
  dropped: (name: string, sessions: string[]) => void
}

export interface VpnReady {
  /** Why the session may not connect; null = go ahead. */
  error: string | null
  /** The VPN came up just now: a connection that gets no answer is tried once more. */
  fresh: boolean
}

export interface VpnTiming {
  /** How often the VPN state is checked while it connects. */
  statusPollMs: number
  /** How long to wait for the route to the server after the VPN connected. */
  routeWaitMs: number
  routePollMs: number
}

const TIMING: VpnTiming = { statusPollMs: 500, routeWaitMs: 5000, routePollMs: 200 }

const isDown = (s: VpnState) => s === 'disconnected' || s === 'invalid' || s === 'unknown'

/** Session id as it appears in the log. */
const tag = (sessionId: string) => sessionId.slice(0, 8)
const secs = (ms: number) => (ms / 1000).toFixed(1)

const sameNames = (a: string[], b: string[]) => a.length === b.length && a.every((n, i) => n === b[i])

export class VpnController {
  /**
   * VPNs Orkestro looks after, by name: started by it, or already up when one of its sessions
   * needed them (connected by hand or by another app). They are disconnected after their last
   * session and on quit (if enabled), and switched only with a question.
   */
  private owned = new Map<string, Owned>()
  /**
   * ensure() calls run one after another: several servers of one company opened at once share
   * the VPN (the second waits for the first, then finds it connected) instead of racing.
   */
  private lock: Promise<unknown> = Promise.resolve()
  /** Sessions waiting in ensure(); closed while waiting → released once it finishes. */
  private pending = new Set<string>()
  private cancelled = new Set<string>()
  /** The connected VPNs last sent to the tab bar; null = none sent yet. */
  private shown: string[] | null = null
  /** The window asked for the list: the next update is sent even if nothing changed. */
  private resend = false
  /** Counts the checks of refresh(): only the latest one updates the tab bar. */
  private checks = 0
  private ops: VpnOps
  private timing: VpnTiming

  constructor(
    private events: VpnEvents,
    private settings: () => {
      vpnDisconnectAfterLast: boolean
      vpnDisconnectOnQuit: boolean
      vpnSwitchOthers: boolean
      vpnAskSwitch: boolean
    },
    private window: () => BrowserWindow | null,
    /** VPNs chosen for a folder or a connection: the companies' VPNs, switched one for another. */
    private companyVpns: () => ReadonlySet<string>,
    ops?: Partial<VpnOps>,
    timing?: Partial<VpnTiming>
  ) {
    this.ops = {
      list: listVpns,
      status: WIN ? winStatus : status,
      start: WIN ? winStart : start,
      stop: WIN ? winStop : stop,
      routeInterface: WIN ? winRouteInterface : routeInterface,
      confirmSwitch: async (name, otherName, sessions) => {
        const win = this.window()
        const opts = {
          type: 'warning' as const,
          buttons: [T().vpn.switch, T().common.cancel],
          defaultId: 0,
          cancelId: 1,
          message: T().vpn.switchQuestion(name),
          detail: sessions > 0 ? T().vpn.switchDetail(otherName, sessions) : T().vpn.switchDetailIdle(otherName)
        }
        const { dialog } = await import('electron') // loaded here: tests run without Electron
        const res = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
        return res.response === 0
      },
      ...ops
    }
    this.timing = { ...TIMING, ...timing }
  }

  /** The VPN a session uses. */
  private vpnOf(sessionId: string): string | undefined {
    for (const [n, o] of this.owned) if (o.sessions.has(sessionId)) return n
    return undefined
  }

  /** Orkestro looks after this VPN from now on; the session uses it. */
  private own(service: VpnService, sessionId: string): void {
    this.checks++ // a check that started before the VPN came up would see it down
    const o = this.owned.get(service.name)
    if (o) o.sessions.add(sessionId)
    else this.owned.set(service.name, { service, sessions: new Set([sessionId]) })
  }

  /** Make sure the named VPN is up before a session to `host` connects. */
  async ensure(name: string, sessionId: string, host: string): Promise<VpnReady> {
    this.pending.add(sessionId)
    const run = this.lock.then(() => this.ensureNow(name, sessionId, host))
    this.lock = run.catch(() => undefined)
    const result = await run
    this.pending.delete(sessionId)
    if (this.cancelled.delete(sessionId)) {
      log.info(`vpn "${name}": session ${tag(sessionId)} was closed while connecting`)
      await this.release(sessionId) // the tab was closed while the VPN was coming up
      return { error: T().vpn.canceled, fresh: false }
    }
    return result
  }

  private async ensureNow(name: string, sessionId: string, host: string): Promise<VpnReady> {
    const id = tag(sessionId)
    const list = await this.ops.list()
    const svc = list.find((v) => v.name === name)
    if (!svc) {
      log.warn(`vpn "${name}" not found in System Settings (session ${id})`)
      return { error: T().vpn.notFound(name), fresh: false }
    }

    this.events.step(sessionId, { name, done: false })
    try {
      if (!(await this.switchTo(name, list, id))) return { error: T().vpn.switchCanceled, fresh: false }

      const known = this.owned.has(name)
      const state = await this.ops.status(svc)
      if (state === 'connected') {
        // Up already. Connected by hand or by another app: Orkestro looks after it from now on,
        // as if it had started it.
        this.own(svc, sessionId)
        log.info(`vpn "${name}" already connected${known ? '' : ' (not by Orkestro: taken over)'}, session ${id}`)
        this.events.step(sessionId, { name, done: true })
        return { error: null, fresh: false }
      }

      const before = await this.ops.routeInterface(host)
      const t0 = Date.now()
      // A VPN that is coming up already (reconnecting by itself, or started in System
      // Settings) is not started again: that would restart it and drop whatever uses it.
      const startNow = state !== 'connecting'
      if (startNow) {
        if (state === 'disconnecting') await this.waitFor(svc, (s) => s !== 'disconnecting', 10_000)
        log.info(`vpn "${name}" start (it was ${state}) for session ${id}`)
        await this.ops.start(svc)
      } else {
        log.info(`vpn "${name}" is connecting already: waiting for it (session ${id})`)
      }
      if (!(await this.waitFor(svc, (s) => s === 'connected', CONNECT_TIMEOUT_MS))) {
        if (startNow) await this.ops.stop(svc)
        log.warn(`vpn "${name}" did not connect in ${CONNECT_TIMEOUT_MS / 1000} s${startNow ? ': stopped' : ''} (session ${id})`)
        return { error: T().vpn.timeout(name, CONNECT_TIMEOUT_MS / 1000), fresh: false }
      }
      log.info(`vpn "${name}" connected in ${secs(Date.now() - t0)} s`)
      await this.waitRoute(name, host, before)

      this.own(svc, sessionId)
      this.events.step(sessionId, { name, done: true })
      return { error: null, fresh: true }
    } catch (e) {
      log.warn(`vpn "${name}" failed (session ${id}):`, (e as Error).message)
      return { error: T().vpn.failed(name, (e as Error).message), fresh: false }
    } finally {
      void this.refresh()
    }
  }

  /**
   * Switching companies: the other VPNs go down before this one comes up. Orkestro's own go
   * (with a question when open sessions would lose their connection), and so does any other
   * company's VPN that is up (always with a question: it was connected by hand and may be in
   * use). A VPN no folder or connection uses, such as a personal one, is left alone.
   * false = the user said no; then every VPN stays as it was.
   * Settings: switching off = the other VPNs are left up (macOS may still drop one itself);
   * asking off = no question.
   */
  private async switchTo(name: string, list: VpnService[], id: string): Promise<boolean> {
    const { vpnSwitchOthers, vpnAskSwitch } = this.settings()
    if (!vpnSwitchOthers) return true
    const stateOf = (n: string) => list.find((v) => v.name === n)?.state ?? 'unknown'
    const leaving: Leaving[] = []
    for (const [n, o] of this.owned) {
      if (n === name) continue
      if (o.sessions.size === 0 && isDown(stateOf(n))) this.owned.delete(n) // down already
      else leaving.push({ service: o.service, sessions: o.sessions.size, ours: true })
    }
    const company = this.companyVpns()
    for (const v of list) {
      if (v.name === name || this.owned.has(v.name) || !company.has(v.name)) continue
      if (v.state === 'connected' || v.state === 'connecting') leaving.push({ service: v, sessions: 0, ours: false })
    }

    for (const l of leaving) {
      if (vpnAskSwitch && (l.sessions > 0 || !l.ours) && !(await this.ops.confirmSwitch(name, l.service.name, l.sessions))) {
        log.info(`vpn switch to "${name}" cancelled by the user (session ${id})`)
        return false
      }
    }
    for (const l of leaving) {
      const other = l.service.name
      log.info(`vpn "${other}" stop: switching to "${name}" (${l.ours ? `${l.sessions} sessions used it` : 'connected outside Orkestro'})`)
      await this.ops.stop(l.service)
      this.owned.delete(other)
      // Fully down before the next one starts: its routes go away first (they could otherwise
      // still carry this server's traffic, or be removed under the new VPN).
      if (!(await this.waitFor(l.service, isDown, 10_000))) {
        log.warn(`vpn "${other}" still not down after 10 s, starting "${name}" anyway`)
      }
    }
    return true
  }

  private async waitFor(v: VpnService, ok: (s: VpnState) => boolean, timeoutMs: number): Promise<boolean> {
    const until = Date.now() + timeoutMs
    while (Date.now() < until) {
      if (ok(await this.ops.status(v))) return true
      await new Promise((r) => setTimeout(r, this.timing.statusPollMs))
    }
    return false
  }

  /**
   * Wait until the route to the host has changed since before the VPN came up (or exists at all,
   * for a name that resolves only through the VPN). Gives up after a few seconds: some VPNs
   * don't carry that server's traffic, the connection then goes ahead the usual way.
   */
  private async waitRoute(name: string, host: string, before: string | null): Promise<void> {
    const t0 = Date.now()
    let now: string | null = null
    for (;;) {
      now = await this.ops.routeInterface(host)
      if (now && now !== before) {
        log.info(`vpn "${name}": route to ${host} goes via ${now} (was ${before ?? 'none'}) after ${secs(Date.now() - t0)} s`)
        return
      }
      if (Date.now() - t0 >= this.timing.routeWaitMs) break
      await new Promise((r) => setTimeout(r, this.timing.routePollMs))
    }
    const route = now ? `via ${now}` : 'missing'
    log.info(`vpn "${name}": route to ${host} still ${route} after ${secs(this.timing.routeWaitMs)} s, connecting anyway`)
  }

  /**
   * The first connection after the VPN came up got no answer and is tried once more: the tab
   * says so.
   */
  retrying(sessionId: string): void {
    const name = this.vpnOf(sessionId)
    log.info(`session ${tag(sessionId)}: no answer from the server right after vpn "${name ?? '?'}" came up, trying once more`)
    if (name !== undefined) this.events.step(sessionId, { name, done: true, retry: true })
  }

  /** A session ended: disconnect its VPN when no other session uses it (if enabled). */
  async release(sessionId: string): Promise<void> {
    this.events.step(sessionId, null)
    if (this.pending.has(sessionId)) {
      this.cancelled.add(sessionId) // ensure() is still running: it releases when done
      return
    }
    const id = tag(sessionId)
    for (const [name, o] of this.owned) {
      if (!o.sessions.delete(sessionId)) continue
      if (o.sessions.size === 0 && this.settings().vpnDisconnectAfterLast) {
        this.owned.delete(name)
        log.info(`vpn "${name}" stop: its last session ${id} ended`)
        await this.ops.stop(o.service)
        this.hide(name)
      } else {
        // Its state tells whether the VPN itself dropped when a session broke off.
        const state = await this.ops.status(o.service)
        log.info(`vpn "${name}" (${state}): session ${id} ended, ${o.sessions.size} still use it`)
      }
    }
  }

  /** Green dot in the tab bar → disconnect, whoever connected the VPN. */
  async disconnect(name: string): Promise<void> {
    const o = this.owned.get(name)
    const service = o?.service ?? (await this.ops.list().catch(() => [] as VpnService[])).find((v) => v.name === name)
    if (!service) return
    this.owned.delete(name)
    log.info(`vpn "${name}" stop: disconnected from the tab bar (${o ? `${o.sessions.size} sessions used it` : 'connected outside Orkestro'})`)
    await this.ops.stop(service)
    this.hide(name)
    if (o?.sessions.size) this.events.dropped(name, [...o.sessions])
  }

  /**
   * Check which VPNs are up and update the tab bar: every connected VPN, whoever connected it.
   * force = send the list even if it hasn't changed (a freshly loaded window has none).
   */
  async refresh(force = false): Promise<void> {
    if (force) this.resend = true
    const check = ++this.checks
    let list: VpnService[]
    try {
      list = await this.ops.list()
    } catch {
      return
    }
    if (check !== this.checks) return // a newer check is under way, or a VPN was just stopped
    // A VPN that went down is not Orkestro's any more: if it is connected again by hand, quitting
    // Orkestro leaves it alone. The sessions that went through it end now.
    for (const [name, o] of this.owned) {
      const v = list.find((s) => s.name === name)
      if (v && !isDown(v.state)) continue
      this.owned.delete(name)
      if (o.sessions.size === 0) continue
      log.warn(`vpn "${name}" went down: ending ${o.sessions.size} session(s) that used it`)
      this.events.dropped(name, [...o.sessions])
    }
    this.show(list.filter((v) => v.state === 'connected').map((v) => v.name))
  }

  /** A VPN Orkestro has just stopped leaves the tab bar at once; the next check confirms it. */
  private hide(name: string): void {
    this.checks++ // a check that started before the stop could still see it connected
    if (this.shown?.includes(name)) this.show(this.shown.filter((n) => n !== name))
  }

  private show(names: string[]): void {
    if (!this.resend && this.shown && sameNames(names, this.shown)) return
    this.resend = false
    this.shown = names
    this.events.active(names)
  }

  async quit(): Promise<void> {
    if (!this.settings().vpnDisconnectOnQuit) return
    const names = [...this.owned.keys()]
    if (names.length) log.info(`vpn stop on quit: ${names.map((n) => `"${n}"`).join(', ')}`)
    await Promise.all([...this.owned.values()].map((o) => this.ops.stop(o.service)))
    this.owned.clear()
  }
}
