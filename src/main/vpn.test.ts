import { describe, it, expect } from 'vitest'
import { VpnController, type VpnOps } from './vpn'
import type { VpnService, VpnState } from '@shared/vpn'

const svc: VpnService = { id: 'A1', type: 'IPSec', state: 'disconnected', name: 'Office' }

/** A fake VPN that takes `delay` ms to connect. */
function fake(delay = 30) {
  let state: VpnState = 'disconnected'
  const calls = { start: 0, stop: 0 }
  const ops: Partial<VpnOps> = {
    list: async () => [svc],
    status: async () => state,
    start: async () => {
      calls.start++
      state = 'connecting'
      setTimeout(() => (state = 'connected'), delay)
    },
    stop: async () => {
      calls.stop++
      state = 'disconnected'
    },
    confirmSwitch: async () => true
  }
  return { ops, calls, state: () => state }
}

const settings = () => ({ vpnDisconnectAfterLast: true, vpnDisconnectOnQuit: true })
const events = { step: () => undefined, active: () => undefined }

describe('VPN for several sessions', () => {
  it('three servers opened at once start the VPN once and keep it until the last closes', async () => {
    const f = fake()
    const vpn = new VpnController(events, settings, () => null, f.ops)
    const results = await Promise.all(['s1', 's2', 's3'].map((s) => vpn.ensure('Office', s)))
    expect(results).toEqual([null, null, null])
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
    const vpn = new VpnController(events, settings, () => null, f.ops)
    const pending = vpn.ensure('Office', 's1')
    await new Promise((r) => setTimeout(r, 10))
    await vpn.release('s1') // closed before the VPN connected
    expect(await pending).not.toBeNull()
    expect(f.calls.stop).toBe(1)
    expect(f.state()).toBe('disconnected')
  })
})
