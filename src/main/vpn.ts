// VPN per folder (macOS). Brings up the VPN service a connection needs before connecting,
// remembers which VPNs Orkestro itself started and disconnects them when no longer needed.
//
// - The service list comes from `scutil --nc list`; full names from
//   `networksetup -listallnetworkservices` (scutil truncates long names). Modems are hidden.
// - L2TP is started with `networksetup -connectpppoeservice` (avoids the
//   "missing IPSec shared secret" window); other types with `scutil --nc start <id>`.

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { dialog, type BrowserWindow } from 'electron'
import { mergeVpnList, parseStatus, isL2tp, type VpnService, type VpnState } from '@shared/vpn'

const run = promisify(execFile)

const CONNECT_TIMEOUT_MS = 60_000
const POLL_MS = 500

export async function listVpns(): Promise<VpnService[]> {
  if (process.platform !== 'darwin') return []
  const [nc, services] = await Promise.all([
    run('/usr/sbin/scutil', ['--nc', 'list']).then((r) => r.stdout).catch(() => ''),
    run('/usr/sbin/networksetup', ['-listallnetworkservices']).then((r) => r.stdout).catch(() => '')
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

async function waitFor(v: VpnService, want: VpnState, timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    if ((await status(v)) === want) return true
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
  return false
}

interface Owned {
  service: VpnService
  sessions: Set<string>
}

export interface VpnEvents {
  step: (sessionId: string, step: { name: string; done: boolean } | null) => void
  active: (names: string[]) => void
}

export class VpnController {
  /** VPNs that Orkestro started (and may disconnect), by name. */
  private owned = new Map<string, Owned>()
  /** Sessions using a VPN that was already up (not ours to disconnect). */
  private borrowed = new Map<string, string>()

  constructor(
    private events: VpnEvents,
    private settings: () => { vpnDisconnectAfterLast: boolean; vpnDisconnectOnQuit: boolean },
    private window: () => BrowserWindow | null
  ) {}

  private emitActive(): void {
    this.events.active([...this.owned.keys()])
  }

  /**
   * Make sure the named VPN is up before a session connects.
   * Returns an error message, or null when the session may proceed.
   */
  async ensure(name: string, sessionId: string): Promise<string | null> {
    const list = await listVpns()
    const svc = list.find((v) => v.name === name)
    if (!svc) return `VPN «${name}» не найден в Системных настройках`

    this.events.step(sessionId, { name, done: false })
    try {
      // Switching to another company's VPN: Orkestro's other VPNs go down (ask first if
      // open sessions would lose their connection).
      for (const [otherName, other] of this.owned) {
        if (otherName === name) continue
        if (other.sessions.size > 0) {
          const win = this.window()
          const opts = {
            type: 'warning' as const,
            buttons: ['Переключить', 'Отмена'],
            defaultId: 0,
            cancelId: 1,
            message: `Переключить VPN на «${name}»?`,
            detail: `Сейчас подключён «${otherName}». Открытые через него сессии (${other.sessions.size}) потеряют связь.`
          }
          const res = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
          if (res.response !== 0) return 'Подключение отменено: VPN не переключён'
        }
        await stop(other.service)
        this.owned.delete(otherName)
      }

      const owned = this.owned.get(name)
      if (owned && (await status(svc)) === 'connected') {
        owned.sessions.add(sessionId)
      } else if ((await status(svc)) === 'connected') {
        // Already up (started by the user or another app): use it, never disconnect it.
        this.borrowed.set(sessionId, name)
      } else {
        await start(svc)
        if (!(await waitFor(svc, 'connected', CONNECT_TIMEOUT_MS))) {
          await stop(svc)
          return `VPN «${name}» не подключился за ${CONNECT_TIMEOUT_MS / 1000} с`
        }
        this.owned.set(name, { service: svc, sessions: new Set([sessionId]) })
      }
      this.events.step(sessionId, { name, done: true })
      return null
    } catch (e) {
      return `VPN «${name}»: ${(e as Error).message}`
    } finally {
      this.emitActive()
    }
  }

  /** A session ended: disconnect its VPN if Orkestro started it and nobody else uses it. */
  async release(sessionId: string): Promise<void> {
    this.events.step(sessionId, null)
    this.borrowed.delete(sessionId)
    for (const [name, o] of this.owned) {
      if (!o.sessions.delete(sessionId)) continue
      if (o.sessions.size === 0 && this.settings().vpnDisconnectAfterLast) {
        this.owned.delete(name)
        await stop(o.service)
      }
    }
    this.emitActive()
  }

  /** Green dot in the tab bar → disconnect. */
  async disconnect(name: string): Promise<void> {
    const o = this.owned.get(name)
    if (!o) return
    this.owned.delete(name)
    await stop(o.service)
    this.emitActive()
  }

  async quit(): Promise<void> {
    if (!this.settings().vpnDisconnectOnQuit) return
    await Promise.all([...this.owned.values()].map((o) => stop(o.service)))
    this.owned.clear()
  }
}
