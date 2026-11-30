// VPN per folder (macOS). Brings up the VPN service a connection needs before connecting,
// remembers which VPNs Orkestro itself started and disconnects them when no longer needed.
//
// - The service list comes from `scutil --nc list`; full names from
//   `networksetup -listallnetworkservices` (scutil truncates long names). Modems are hidden.
// - L2TP is started with `networksetup -connectpppoeservice` (avoids the
//   "missing IPSec shared secret" window); other types with `scutil --nc start <id>`.
// - Right after a VPN reports "connected", macOS may not have its routes yet: a connection made
//   then leaves the old way and never gets an answer. So Orkestro waits (briefly) until the
//   route to the server changes, and the session tries once more if the server stays silent.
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

const run = promisify(execFile)

const CONNECT_TIMEOUT_MS = 60_000

export async function listVpns(): Promise<VpnService[]> {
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

/** System calls, replaceable in tests. */
export interface VpnOps {
  list(): Promise<VpnService[]>
  status(v: VpnService): Promise<VpnState>
  start(v: VpnService): Promise<void>
  stop(v: VpnService): Promise<void>
  /** Ask before switching companies: true = switch. */
  confirmSwitch(name: string, otherName: string, sessions: number): Promise<boolean>
  routeInterface(host: string): Promise<string | null>
}

export interface VpnEvents {
  step: (sessionId: string, step: VpnStep | null) => void
  active: (names: string[]) => void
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

export class VpnController {
  /** VPNs that Orkestro started (and may disconnect), by name. */
  private owned = new Map<string, Owned>()
  /** Sessions using a VPN that was already up (not ours to disconnect). */
  private borrowed = new Map<string, string>()
  /**
   * ensure() calls run one after another: several servers of one company opened at once share
   * the VPN (the second waits for the first, then finds it connected) instead of racing.
   */
  private lock: Promise<unknown> = Promise.resolve()
  /** Sessions waiting in ensure(); closed while waiting → released once it finishes. */
  private pending = new Set<string>()
  private cancelled = new Set<string>()
  private ops: VpnOps
  private timing: VpnTiming

  constructor(
    private events: VpnEvents,
    private settings: () => { vpnDisconnectAfterLast: boolean; vpnDisconnectOnQuit: boolean },
    private window: () => BrowserWindow | null,
    ops?: Partial<VpnOps>,
    timing?: Partial<VpnTiming>
  ) {
    this.ops = {
      list: listVpns,
      status,
      start,
      stop,
      routeInterface,
      confirmSwitch: async (name, otherName, sessions) => {
        const win = this.window()
        const opts = {
          type: 'warning' as const,
          buttons: [T().vpn.switch, T().common.cancel],
          defaultId: 0,
          cancelId: 1,
          message: T().vpn.switchQuestion(name),
          detail: T().vpn.switchDetail(otherName, sessions)
        }
        const { dialog } = await import('electron') // loaded here: tests run without Electron
        const res = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
        return res.response === 0
      },
      ...ops
    }
    this.timing = { ...TIMING, ...timing }
  }

  private emitActive(): void {
    this.events.active([...this.owned.keys()])
  }

  /** The VPN a session uses (started by Orkestro or not). */
  private vpnOf(sessionId: string): string | undefined {
    const name = this.borrowed.get(sessionId)
    if (name !== undefined) return name
    for (const [n, o] of this.owned) if (o.sessions.has(sessionId)) return n
    return undefined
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
      // Switching to another company's VPN: Orkestro's other VPNs go down (ask first if
      // open sessions would lose their connection).
      for (const [otherName, other] of this.owned) {
        if (otherName === name) continue
        if (other.sessions.size > 0 && !(await this.ops.confirmSwitch(name, otherName, other.sessions.size))) {
          log.info(`vpn switch to "${name}" cancelled by the user (session ${id})`)
          return { error: T().vpn.switchCanceled, fresh: false }
        }
        log.info(`vpn "${otherName}" stop: switching to "${name}" (${other.sessions.size} sessions used it)`)
        await this.ops.stop(other.service)
        this.owned.delete(otherName)
        // Fully down before the next one starts: its routes go away first (they could otherwise
        // still carry this server's traffic, or be removed under the new VPN).
        if (!(await this.waitFor(other.service, isDown, 10_000))) {
          log.warn(`vpn "${otherName}" still not down after 10 s, starting "${name}" anyway`)
        }
      }

      const owned = this.owned.get(name)
      const state = await this.ops.status(svc)
      if (state === 'connected') {
        if (owned) owned.sessions.add(sessionId)
        // Already up (started by the user or another app): use it, never disconnect it.
        else this.borrowed.set(sessionId, name)
        log.info(`vpn "${name}" already connected (${owned ? 'started by Orkestro' : 'not started by Orkestro'}), session ${id}`)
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

      if (startNow || owned) {
        const sessions = owned?.sessions ?? new Set<string>()
        sessions.add(sessionId)
        this.owned.set(name, { service: svc, sessions })
      } else {
        this.borrowed.set(sessionId, name)
      }
      this.events.step(sessionId, { name, done: true })
      return { error: null, fresh: true }
    } catch (e) {
      log.warn(`vpn "${name}" failed (session ${id}):`, (e as Error).message)
      return { error: T().vpn.failed(name, (e as Error).message), fresh: false }
    } finally {
      this.emitActive()
    }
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

  /** A session ended: disconnect its VPN if Orkestro started it and nobody else uses it. */
  async release(sessionId: string): Promise<void> {
    this.events.step(sessionId, null)
    if (this.pending.has(sessionId)) {
      this.cancelled.add(sessionId) // ensure() is still running: it releases when done
      return
    }
    const id = tag(sessionId)
    const borrowed = this.borrowed.get(sessionId)
    if (borrowed !== undefined) {
      this.borrowed.delete(sessionId)
      log.info(`vpn "${borrowed}" (not started by Orkestro): session ${id} ended`)
    }
    for (const [name, o] of this.owned) {
      if (!o.sessions.delete(sessionId)) continue
      if (o.sessions.size === 0 && this.settings().vpnDisconnectAfterLast) {
        this.owned.delete(name)
        log.info(`vpn "${name}" stop: its last session ${id} ended`)
        await this.ops.stop(o.service)
      } else {
        // Its state tells whether the VPN itself dropped when a session broke off.
        const state = await this.ops.status(o.service)
        log.info(`vpn "${name}" (${state}): session ${id} ended, ${o.sessions.size} still use it`)
      }
    }
    this.emitActive()
  }

  /** Green dot in the tab bar → disconnect. */
  async disconnect(name: string): Promise<void> {
    const o = this.owned.get(name)
    if (!o) return
    this.owned.delete(name)
    log.info(`vpn "${name}" stop: disconnected from the tab bar (${o.sessions.size} sessions used it)`)
    await this.ops.stop(o.service)
    this.emitActive()
  }

  async quit(): Promise<void> {
    if (!this.settings().vpnDisconnectOnQuit) return
    const names = [...this.owned.keys()]
    if (names.length) log.info(`vpn stop on quit: ${names.map((n) => `"${n}"`).join(', ')}`)
    await Promise.all([...this.owned.values()].map((o) => this.ops.stop(o.service)))
    this.owned.clear()
  }
}
