import { describe, it, expect } from 'vitest'
import { VpnController, type VpnOps, type VpnEvents } from './vpn'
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
    list: async () => [{ ...svc, state }],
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
  return { ops, calls, state: () => state, set: (s: VpnState) => (state = s) }
}

/** Several VPN services with their states; the questions asked and the stops are recorded. */
function services(states: Record<string, VpnState>, answer = true) {
  const all = Object.keys(states).map((name, i): VpnService => ({ id: `S${i}`, type: 'IPSec', state: 'disconnected', name }))
  const timeline: string[] = []
  const asked: [string, string, number][] = []
  const ops: Partial<VpnOps> = {
    list: async () => all.map((v) => ({ ...v, state: states[v.name]! })),
    status: async (v) => states[v.name]!,
    start: async (v) => {
      timeline.push(`start ${v.name}`)
      states[v.name] = 'connecting'
      setTimeout(() => (states[v.name] = 'connected'), 20)
    },
    stop: async (v) => {
      timeline.push(`stop ${v.name}`)
      states[v.name] = 'disconnecting'
      setTimeout(() => {
        states[v.name] = 'disconnected'
        timeline.push(`${v.name} down`)
      }, 40)
    },
    confirmSwitch: async (name, other, sessions) => {
      asked.push([name, other, sessions])
      return answer
    },
    routeInterface: async () => 'ppp0'
  }
  return { ops, timeline, asked }
}

const SETTINGS = { vpnDisconnectAfterLast: true, vpnDisconnectOnQuit: true, vpnSwitchOthers: true, vpnAskSwitch: true }
const settings = () => SETTINGS
const events: VpnEvents = { step: () => undefined, active: () => undefined, dropped: () => undefined }
const timing = { statusPollMs: 10, routeWaitMs: 300, routePollMs: 10 }
/** The VPNs chosen for folders or connections; "Personal" is chosen nowhere. */
const companies = () => new Set(['Office', 'Other'])

function make(ops: Partial<VpnOps>, opts: { events?: VpnEvents; settings?: typeof settings } = {}) {
  return new VpnController(opts.events ?? events, opts.settings ?? settings, () => null, companies, ops, timing)
}

describe('VPN for several sessions', () => {
  it('three servers opened at once start the VPN once and keep it until the last closes', async () => {
    const f = fake()
    const vpn = make(f.ops)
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
    const vpn = make(f.ops)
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
    const vpn = make(f.ops)
    const t0 = Date.now()
    const r = await vpn.ensure('Office', 's1', '10.0.0.5')
    expect(r).toEqual({ error: null, fresh: true })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(160) // connected after 20 ms, route after 150 more
    expect(f.calls.route).toBeGreaterThan(3) // before the start, then polled until it changed
    expect(await f.ops.routeInterface!('10.0.0.5')).toBe('ppp0')
  })

  it('gives up waiting for a route that never changes and connects anyway', async () => {
    const f = fake(10, 1500)
    const vpn = make(f.ops)
    const t0 = Date.now()
    const r = await vpn.ensure('Office', 's1', '203.0.113.7')
    expect(r).toEqual({ error: null, fresh: true })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(300)
    expect(Date.now() - t0).toBeLessThan(1000)
  })
})

describe('VPN connected by hand', () => {
  it('is used without waiting and looked after like Orkestro’s own: stopped after the last session', async () => {
    const f = fake(10, 0, 'connected')
    const vpn = make(f.ops)
    expect(await vpn.ensure('Office', 's1', '10.0.0.5')).toEqual({ error: null, fresh: false })
    expect(await vpn.ensure('Office', 's2', '10.0.0.6')).toEqual({ error: null, fresh: false })
    expect(f.calls.route).toBe(0)
    expect(f.calls.start).toBe(0)
    await vpn.release('s1')
    expect(f.calls.stop).toBe(0)
    await vpn.release('s2')
    expect(f.calls.stop).toBe(1)
  })

  it('is stopped on quit once a session has used it', async () => {
    const f = fake(10, 0, 'connected')
    const keep = () => ({ ...SETTINGS, vpnDisconnectAfterLast: false })
    const vpn = make(f.ops, { settings: keep })
    await vpn.ensure('Office', 's1', '10.0.0.5')
    await vpn.release('s1')
    expect(f.calls.stop).toBe(0) // kept after the last session (setting off)
    await vpn.quit()
    expect(f.calls.stop).toBe(1)
  })

  it('no session has used it: quitting leaves it up', async () => {
    const f = fake(10, 0, 'connected')
    const vpn = make(f.ops)
    await vpn.refresh()
    await vpn.quit()
    expect(f.calls.stop).toBe(0)
  })

  it('went down with no session left, then connected by hand again: quitting leaves it up', async () => {
    const f = fake(10, 0, 'connected')
    const keep = () => ({ ...SETTINGS, vpnDisconnectAfterLast: false })
    const vpn = make(f.ops, { settings: keep })
    await vpn.ensure('Office', 's1', '10.0.0.5')
    await vpn.release('s1')
    f.set('disconnected') // disconnected in the menu bar
    await vpn.refresh()
    f.set('connected') // and connected again there, for something else
    await vpn.quit()
    expect(f.calls.stop).toBe(0)
  })
})

describe('VPN that is reconnecting by itself', () => {
  it('is waited for, not started again, and looked after from then on', async () => {
    const f = fake(40, 0, 'connecting')
    const vpn = make(f.ops)
    expect(await vpn.ensure('Office', 's1', '10.0.0.5')).toEqual({ error: null, fresh: true })
    expect(f.calls.start).toBe(0)
    await vpn.release('s1')
    expect(f.calls.stop).toBe(1)
  })
})

describe('second try', () => {
  it('the tab shows that the server is tried once more', async () => {
    const steps: (VpnStep | null)[] = []
    const f = fake()
    const vpn = make(f.ops, { events: { step: (_id, step) => steps.push(step), active: () => undefined, dropped: () => undefined } })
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
    const s = services({ Office: 'disconnected', Other: 'disconnected' })
    const vpn = make(s.ops)
    await vpn.ensure('Other', 's1', '10.1.0.5')
    await vpn.ensure('Office', 's2', '10.0.0.5')
    expect(s.asked).toEqual([['Office', 'Other', 1]]) // s1 would lose its connection
    expect(s.timeline).toEqual(['start Other', 'stop Other', 'Other down', 'start Office'])
  })

  it('Orkestro’s own VPN with no session left goes without a question', async () => {
    const s = services({ Office: 'disconnected', Other: 'disconnected' })
    const vpn = make(s.ops, { settings: () => ({ ...SETTINGS, vpnDisconnectAfterLast: false }) })
    await vpn.ensure('Other', 's1', '10.1.0.5')
    await vpn.release('s1') // kept up (setting off)
    await vpn.ensure('Office', 's2', '10.0.0.5')
    expect(s.asked).toEqual([])
    expect(s.timeline).toEqual(['start Other', 'stop Other', 'Other down', 'start Office'])
  })

  it('a company VPN connected by hand is switched with a question, even with no session through it', async () => {
    const s = services({ Office: 'disconnected', Other: 'connected' })
    const vpn = make(s.ops)
    expect((await vpn.ensure('Office', 's1', '10.0.0.5')).error).toBeNull()
    expect(s.asked).toEqual([['Office', 'Other', 0]])
    expect(s.timeline).toEqual(['stop Other', 'Other down', 'start Office'])
  })

  it('a company VPN connected by hand and used by a session: the question counts the session', async () => {
    const s = services({ Office: 'disconnected', Other: 'connected' })
    const vpn = make(s.ops)
    await vpn.ensure('Other', 's1', '10.1.0.5') // taken over
    await vpn.ensure('Office', 's2', '10.0.0.5')
    expect(s.asked).toEqual([['Office', 'Other', 1]])
    expect(s.timeline).toEqual(['stop Other', 'Other down', 'start Office'])
  })

  it('“Cancel” leaves every VPN as it was', async () => {
    const s = services({ Office: 'disconnected', Other: 'connected' }, false)
    const vpn = make(s.ops)
    expect((await vpn.ensure('Office', 's1', '10.0.0.5')).error).not.toBeNull()
    expect(s.timeline).toEqual([])
  })

  it('switching turned off: the other company’s VPN stays up, no question', async () => {
    const s = services({ Office: 'disconnected', Other: 'connected' })
    const vpn = make(s.ops, { settings: () => ({ ...SETTINGS, vpnSwitchOthers: false }) })
    expect((await vpn.ensure('Office', 's1', '10.0.0.5')).error).toBeNull()
    expect(s.asked).toEqual([])
    expect(s.timeline).toEqual(['start Office'])
  })

  it('asking turned off: the other company’s VPN goes down without a question', async () => {
    const s = services({ Office: 'disconnected', Other: 'connected' })
    const vpn = make(s.ops, { settings: () => ({ ...SETTINGS, vpnAskSwitch: false }) })
    await vpn.ensure('Other', 's0', '10.1.0.5') // a session uses it: it would ask otherwise
    await vpn.ensure('Office', 's1', '10.0.0.5')
    expect(s.asked).toEqual([])
    expect(s.timeline).toEqual(['stop Other', 'Other down', 'start Office'])
  })

  it('a VPN no folder or connection uses (a personal one) is left alone', async () => {
    const s = services({ Office: 'disconnected', Personal: 'connected' })
    const vpn = make(s.ops)
    expect((await vpn.ensure('Office', 's1', '10.0.0.5')).error).toBeNull()
    expect(s.asked).toEqual([])
    expect(s.timeline).toEqual(['start Office'])
  })
})

describe('tab bar', () => {
  it('shows every connected VPN, whoever connected it, and sends only changes', async () => {
    const sent: string[][] = []
    const states: Record<string, VpnState> = { Office: 'connected', Other: 'disconnected', Personal: 'connected' }
    const s = services(states)
    const vpn = make(s.ops, { events: { step: () => undefined, active: (names) => sent.push(names), dropped: () => undefined } })
    await vpn.refresh()
    await vpn.refresh()
    expect(sent).toEqual([['Office', 'Personal']])
    states.Office = 'disconnected' // disconnected by hand
    await vpn.refresh()
    expect(sent).toEqual([['Office', 'Personal'], ['Personal']])
    await vpn.refresh(true) // a freshly loaded window asks for the list
    expect(sent).toEqual([['Office', 'Personal'], ['Personal'], ['Personal']])
  })

  it('a click disconnects a VPN connected by hand too, and it leaves the bar at once', async () => {
    const sent: string[][] = []
    const states: Record<string, VpnState> = { Office: 'disconnected', Other: 'connected' }
    const s = services(states)
    const vpn = make(s.ops, { events: { step: () => undefined, active: (names) => sent.push(names), dropped: () => undefined } })
    await vpn.refresh()
    await vpn.disconnect('Other')
    expect(s.timeline).toEqual(['stop Other'])
    expect(sent).toEqual([['Other'], []]) // gone before it is fully down
  })

  it('a VPN that goes down ends the sessions that use it, once', async () => {
    const dropped: [string, string[]][] = []
    const states: Record<string, VpnState> = { Office: 'connected', Other: 'connected' }
    const s = services(states)
    const ev: VpnEvents = { step: () => undefined, active: () => undefined, dropped: (n, ids) => dropped.push([n, ids]) }
    const vpn = make(s.ops, { events: ev })
    await vpn.ensure('Office', 's1', '10.0.0.5')
    await vpn.ensure('Office', 's2', '10.0.0.6')
    await vpn.refresh()
    expect(dropped).toEqual([])
    states.Office = 'disconnected' // the VPN dropped
    await vpn.refresh()
    await vpn.refresh()
    expect(dropped).toEqual([['Office', ['s1', 's2']]])
    // Connected again by hand: no longer Orkestro's, nothing more ends.
    states.Office = 'connected'
    await vpn.refresh()
    expect(dropped).toHaveLength(1)
  })

  it('disconnecting a VPN from the tab bar ends its sessions', async () => {
    const dropped: [string, string[]][] = []
    const states: Record<string, VpnState> = { Office: 'connected', Other: 'disconnected' }
    const s = services(states)
    const ev: VpnEvents = { step: () => undefined, active: () => undefined, dropped: (n, ids) => dropped.push([n, ids]) }
    const vpn = make(s.ops, { events: ev })
    await vpn.ensure('Office', 's1', '10.0.0.5')
    await vpn.disconnect('Office')
    expect(dropped).toEqual([['Office', ['s1']]])
  })

  it('a VPN stopped after its last session leaves the bar at once', async () => {
    const sent: string[][] = []
    const f = fake(10, 0, 'connected')
    const vpn = make(f.ops, { events: { step: () => undefined, active: (names) => sent.push(names), dropped: () => undefined } })
    await vpn.ensure('Office', 's1', '10.0.0.5')
    await vpn.refresh()
    await vpn.release('s1')
    expect(sent).toEqual([['Office'], []])
  })
})
