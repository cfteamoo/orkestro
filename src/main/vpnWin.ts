// VPN on Windows (Orkestro for Windows): the VPN connections made in Windows Settings (L2TP and
// others), found and switched by name, like the macOS services.
//
// Everything goes through orkestro-classic-vpn.exe (native/windows-vpn), which calls Windows' own VPN and
// network functions and answers in milliseconds (0.3–0.4 asked PowerShell and waited seconds):
// - `list`: the VPN connections and their states;
// - `dial <name>`: connects with the sign-in saved in Windows, as Windows' own dialog does
//   (`rasdial "<name>"` can't use it: error 691). Without a saved sign-in Windows' own window
//   asks for it (`rasphone -d`); Orkestro then waits for the VPN to come up as usual;
// - `route <IP>`: the interface the route to a server goes through (a VPN's has the VPN's name).
// Stopped with `rasdial "<name>" /disconnect`.

import { execFile, spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { join } from 'node:path'
import type { VpnService, VpnState } from '@shared/vpn'
import { log } from './log'


/** `orkestro-classic-vpn.exe list` output (a JSON object per line) as services, sorted by name. */
export function parseWinVpns(out: string): VpnService[] {
  const seen = new Set<string>()
  const res: VpnService[] = []
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue
    let v: { name?: unknown; state?: unknown }
    try {
      v = JSON.parse(line) as typeof v
    } catch {
      continue
    }
    if (typeof v.name !== 'string' || !v.name || seen.has(v.name)) continue
    seen.add(v.name)
    const state: VpnState = v.state === 'connected' || v.state === 'connecting' ? v.state : 'disconnected'
    res.push({ id: v.name, name: v.name, type: 'VPN', state })
  }
  return res.sort((a, b) => a.name.localeCompare(b.name))
}

/** orkestro-classic-vpn.exe: in resources\\vpn when installed, native/windows-vpn/dist in development. */
async function connectorPath(): Promise<string> {
  const { app } = await import('electron') // loaded here: tests run without Electron
  return app.isPackaged
    ? join(process.resourcesPath, 'vpn', 'orkestro-classic-vpn.exe')
    : join(app.getAppPath(), 'native', 'windows-vpn', 'dist', 'orkestro-classic-vpn.exe')
}

/** Run the connector; its output (UTF-8), empty on failure. */
async function connector(args: string[], timeout: number): Promise<{ out: string; ok: boolean }> {
  const exe = await connectorPath()
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout, encoding: 'utf8' }, (err, stdout) => {
      if (err && args[0] !== 'dial') log.warn(`orkestro-classic-vpn ${args[0]}: ${err.message}`)
      resolve({ out: String(stdout ?? ''), ok: !err })
    })
  })
}

export async function listWinVpns(): Promise<VpnService[]> {
  return parseWinVpns((await connector(['list'], 10_000)).out)
}

export async function winStatus(v: VpnService): Promise<VpnState> {
  const list = await listWinVpns()
  return list.find((s) => s.name === v.name)?.state ?? 'unknown'
}

function rasdial(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('rasdial.exe', args, { windowsHide: true, timeout: 90_000 }, (err) => {
      if (err) log.warn(`rasdial ${args.length > 1 ? args[1] : 'connect'}: exit ${(err as { code?: unknown }).code ?? err.message}`)
      resolve(!err)
    })
  })
}

/** Dial with the saved sign-in; its answer: "ok", "no-password" or "error <code>". */
async function connect(name: string): Promise<string> {
  const r = await connector(['dial', name], 90_000)
  return r.out.trim() || (r.ok ? 'ok' : 'error')
}

export async function winStart(v: VpnService): Promise<void> {
  const answer = await connect(v.name)
  if (answer === 'ok') return
  // No saved sign-in, or Windows refused it: Windows' own window asks.
  log.info(`vpn "${v.name}": orkestro-classic-vpn answered "${answer}", opening the Windows sign-in window`)
  try {
    spawn('rasphone.exe', ['-d', v.name], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  } catch (e) {
    log.warn(`rasphone: ${(e as Error).message}`)
  }
}

export async function winStop(v: VpnService): Promise<void> {
  await rasdial([v.name, '/disconnect'])
}

/** The network interface the route to a host goes through; null = none (or unknown). */
export async function winRouteInterface(host: string): Promise<string | null> {
  let ip = host
  if (!isIP(ip)) {
    try {
      ip = (await lookup(host)).address
    } catch {
      return null // the name resolves only through the VPN, not yet
    }
  }
  if (!isIP(ip)) return null
  const r = await connector(['route', ip], 5_000)
  const alias = r.out.trim()
  return r.ok && alias ? alias : null
}
