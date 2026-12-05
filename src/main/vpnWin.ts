// VPN on Windows (Orkestro for Windows): the VPN connections made in Windows Settings (L2TP and
// others), found and switched by name, like the macOS services.
//
// - The list and states come from PowerShell's Get-VpnConnection (the user's connections and the
//   ones for all users), asked of the one PowerShell that stays open (powershell.ts).
// - A VPN is started by orkestro-vpn.exe (native/windows-vpn): it dials with the sign-in saved in
//   Windows, as Windows' own dialog does (`rasdial "<name>"` can't use it: error 691). Without a
//   saved sign-in Windows' own window asks for it (`rasphone -d`); Orkestro then waits for the VPN
//   to come up as usual.
// - Stopped with `rasdial "<name>" /disconnect`.
// - The route to a server (to know the VPN carries it) from Find-NetRoute.

import { execFile, spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { join } from 'node:path'
import type { VpnService, VpnState } from '@shared/vpn'
import { log } from './log'
import { powershell as ps } from './powershell'


interface PsVpn {
  Name?: string
  Guid?: string
  TunnelType?: string | number
  ConnectionStatus?: string | number
}

/** Get-VpnConnection's ConnectionStatus as Orkestro's state. */
export function winState(s: string | number | undefined): VpnState {
  const v = String(s ?? '').toLowerCase()
  if (v === 'connected' || v === '1') return 'connected'
  if (v === 'connecting') return 'connecting'
  if (v === 'disconnecting') return 'disconnecting'
  if (v === 'disconnected' || v === '0') return 'disconnected'
  return 'unknown'
}

/** The JSON of Get-VpnConnection (one object or a list) as services, sorted by name. */
export function parseWinVpns(json: string): VpnService[] {
  let data: unknown
  try {
    data = JSON.parse(json.trim() || '[]')
  } catch {
    return []
  }
  const list = (Array.isArray(data) ? data : [data]) as PsVpn[]
  const seen = new Set<string>()
  const res: VpnService[] = []
  for (const v of list) {
    if (!v || !v.Name || seen.has(v.Name)) continue
    seen.add(v.Name)
    res.push({ id: v.Guid ?? v.Name, name: v.Name, type: `VPN:${v.TunnelType ?? ''}`, state: winState(v.ConnectionStatus) })
  }
  return res.sort((a, b) => a.name.localeCompare(b.name))
}

export async function listWinVpns(): Promise<VpnService[]> {
  const out = await ps.run(
    '@(Get-VpnConnection -ErrorAction SilentlyContinue) + @(Get-VpnConnection -AllUserConnection -ErrorAction SilentlyContinue) | ' +
      'Select-Object Name, Guid, @{n="TunnelType";e={"$($_.TunnelType)"}}, @{n="ConnectionStatus";e={"$($_.ConnectionStatus)"}} | ' +
      'ConvertTo-Json -Compress'
  )
  return out === null ? [] : parseWinVpns(out)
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

/** orkestro-vpn.exe: in resources\\vpn when installed, native/windows-vpn/dist in development. */
async function connectorPath(): Promise<string> {
  const { app } = await import('electron') // loaded here: tests run without Electron
  return app.isPackaged
    ? join(process.resourcesPath, 'vpn', 'orkestro-vpn.exe')
    : join(app.getAppPath(), 'native', 'windows-vpn', 'dist', 'orkestro-vpn.exe')
}

/** Dial with the saved sign-in; its answer: "ok", "no-password" or "error <code>". */
async function connect(name: string): Promise<string> {
  const exe = await connectorPath()
  return new Promise((resolve) => {
    execFile(exe, ['dial', name], { windowsHide: true, timeout: 90_000 }, (err, stdout) => {
      const answer = String(stdout ?? '').trim() || (err ? `error ${err.message}` : 'ok')
      resolve(answer)
    })
  })
}

export async function winStart(v: VpnService): Promise<void> {
  const answer = await connect(v.name)
  if (answer === 'ok') return
  // No saved sign-in, or Windows refused it: Windows' own window asks.
  log.info(`vpn "${v.name}": orkestro-vpn answered "${answer}", opening the Windows sign-in window`)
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
  const out = await ps.run(
    `(Find-NetRoute -RemoteIPAddress '${ip}' -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceAlias } | Select-Object -First 1).InterfaceAlias`
  )
  const alias = out?.trim()
  return alias ? alias : null
}
