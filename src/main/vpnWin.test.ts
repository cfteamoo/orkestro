import { describe, expect, it } from 'vitest'
import { parseWinVpns, winState } from './vpnWin'

describe('VPN on Windows', () => {
  it('reads Get-VpnConnection: a list, Cyrillic names, states', () => {
    const json = JSON.stringify([
      { Name: 'Кенгуру (CF-04)', Guid: '{A}', TunnelType: 'L2tp', ConnectionStatus: 'Connected' },
      { Name: 'Office', Guid: '{B}', TunnelType: 'Automatic', ConnectionStatus: 'Disconnected' },
      { Name: 'Office', Guid: '{C}', TunnelType: 'L2tp', ConnectionStatus: 'Disconnected' }
    ])
    expect(parseWinVpns(json)).toEqual([
      { id: '{B}', name: 'Office', type: 'VPN:Automatic', state: 'disconnected' },
      { id: '{A}', name: 'Кенгуру (CF-04)', type: 'VPN:L2tp', state: 'connected' }
    ])
  })
  it('one connection comes as an object, none as nothing', () => {
    expect(parseWinVpns('{"Name":"Solo","ConnectionStatus":"Connecting"}')).toEqual([
      { id: 'Solo', name: 'Solo', type: 'VPN:', state: 'connecting' }
    ])
    expect(parseWinVpns('')).toEqual([])
    expect(parseWinVpns('not json')).toEqual([])
  })
  it('maps the states', () => {
    expect(winState('Connected')).toBe('connected')
    expect(winState(0)).toBe('disconnected')
    expect(winState('Limited')).toBe('unknown')
  })
})
