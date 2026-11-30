import { describe, it, expect } from 'vitest'
import { VpnController, type VpnOps } from './vpn'
import type { VpnService, VpnState, VpnStep } from '@shared/vpn'

const svc: VpnService = { id: 'A1', type: 'IPSec', state: 'disconnected', name: 'Office' }

/**
 * A fake VPN that takes `delay` ms to connect; its route to the server appears `routeDelay` ms
 * after that (en0 before, ppp0 after).
 */
function fake(delay = 30, routeDelay = 0, initial: VpnState = 'disconnected') {
  let state: VpnState = initial
  let routed = initial === 'connected'
  const calls = { start: 0, stop: 0, route: 0 }
  const connect = () =>
    setTimeout(() => {
      state = 'connected'
      setTimeout(() => (routed = true), routeDelay)
    }, delay)
  if (initial === 'connecting') connect()
  const ops: Partial<VpnOps> = {
    list: async () => [svc],
    status: async () => state,
    start: async () => {
      calls.start++
      state = 'connecting'
      connect()
    },
    stop: async () => {
      calls.stop++
      state = 'disconnected'
      routed = false
    },
    confirmSwitch: async () => true,
    routeInterface: async () => {
      calls.route++
      return routed ? 'ppp0' : 'en0'
    }
  }
  return { ops, calls, state: () => state }
}

const settings = () => ({ vpnDisconnectAfterLast: true, vpnDisconnectOnQuit: true })
const events = { step: () => undefined, active: () => undefined }
const timing = { statusPollMs: 10, routeWaitMs: 300, routePollMs: 10 }

describe('VPN for several sessions', () => {
  it('three servers opened at once start the VPN once and keep it until the last closes', async () => {
    const f = fake()
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    const results = await Promise.all(['s1', 's2', 's3'].map((s) => vpn.ensure('Office', s, '10.0.0.5')))
    expect(results.map((r) => r.error)).toEqual([null, null, null])
    // Only the session that brought the VPN up may need a second try.
    expect(results.map((r) => r.fresh)).toEqual([true, false, false])
    expect(f.calls.start).toBe(1)
    await vpn.release('s1')
    await vpn.release('s2')
    expect(f.calls.stop).toBe(0)
    expect(f.state()).toBe('connected')
    await vpn.release('s3')
    expect(f.calls.stop).toBe(1)
  })

  it('a tab closed while its VPN is coming up does not keep the VPN', async () => {
    const f = fake(60)
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    const pending = vpn.ensure('Office', 's1', '10.0.0.5')
    await new Promise((r) => setTimeout(r, 10))
    await vpn.release('s1') // closed before the VPN connected
    expect((await pending).error).not.toBeNull()
    expect(f.calls.stop).toBe(1)
    expect(f.state()).toBe('disconnected')
  })
})

describe('VPN route', () => {
  it('waits until the route to the server goes through the VPN', async () => {
    const f = fake(20, 150)
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    const t0 = Date.now()
    const r = await vpn.ensure('Office', 's1', '10.0.0.5')
    expect(r).toEqual({ error: null, fresh: true })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(160) // connected after 20 ms, route after 150 more
    expect(f.calls.route).toBeGreaterThan(3) // before the start, then polled until it changed
    expect(await f.ops.routeInterface!('10.0.0.5')).toBe('ppp0')
  })

  it('gives up waiting for a route that never changes and connects anyway', async () => {
    const f = fake(10, 1500)
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    const t0 = Date.now()
    const r = await vpn.ensure('Office', 's1', '203.0.113.7')
    expect(r).toEqual({ error: null, fresh: true })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(300)
    expect(Date.now() - t0).toBeLessThan(1000)
  })

  it('a VPN that is up already: no waiting, not fresh, not ours to stop', async () => {
    const f = fake(10, 0, 'connected')
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    expect(await vpn.ensure('Office', 's1', '10.0.0.5')).toEqual({ error: null, fresh: false })
    expect(f.calls.route).toBe(0)
    await vpn.release('s1')
    expect(f.calls.stop).toBe(0)
  })
})

describe('VPN that is reconnecting by itself', () => {
  it('is waited for, not started again, and not stopped by Orkestro', async () => {
    const f = fake(40, 0, 'connecting')
    const vpn = new VpnController(events, settings, () => null, f.ops, timing)
    expect(await vpn.ensure('Office', 's1', '10.0.0.5')).toEqual({ error: null, fresh: true })
    expect(f.calls.start).toBe(0)
    await vpn.release('s1')
    expect(f.calls.stop).toBe(0)
  })
})

describe('second try', () => {
  it('the tab shows that the server is tried once more', async () => {
    const steps: (VpnStep | null)[] = []
    const f = fake()
    const vpn = new VpnController(
      { step: (_id, step) => steps.push(step), active: () => undefined },
      settings,
      () => null,
      f.ops,
      timing
    )
    await vpn.ensure('Office', 's1', '10.0.0.5')
    vpn.retrying('s1')
    expect(steps).toEqual([
      { name: 'Office', done: false },
      { name: 'Office', done: true },
      { name: 'Office', done: true, retry: true }
    ])
  })
})

describe('switching to another company', () => {
  it('the other VPN is fully down before this one starts', async () => {
    const other: VpnService = { id: 'B2', type: 'PPP:L2TP', state: 'disconnected', name: 'Other' }
    const state: Record<string, VpnState> = { Office: 'disconnected', Other: 'disconnected' }
    const timeline: string[] = []
    const ops: Partial<VpnOps> = {
      list: async () => [svc, other],
      status: async (v) => state[v.name]!,
      start: async (v) => {
        timeline.push(`start ${v.name}`)
        state[v.name] = 'connecting'
        setTimeout(() => (state[v.name] = 'connected'), 20)
      },
      stop: async (v) => {
        timeline.push(`stop ${v.name}`)
        state[v.name] = 'disconnecting'
        setTimeout(() => {
          state[v.name] = 'disconnected'
          timeline.push(`${v.name} down`)
        }, 60)
      },
      confirmSwitch: async () => true,
      routeInterface: async () => 'ppp0'
    }
    const vpn = new VpnController(events, settings, () => null, ops, timing)
    await vpn.ensure('Other', 's1', '10.1.0.5')
    await vpn.ensure('Office', 's2', '10.0.0.5')
    expect(timeline).toEqual(['start Other', 'stop Other', 'Other down', 'start Office'])
  })
})
