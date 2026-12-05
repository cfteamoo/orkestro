import { describe, expect, it } from 'vitest'
import { parseWinVpns } from './vpnWin'

describe('VPN on Windows', () => {
  it('reads orkestro-vpn.exe list: a line per VPN, Cyrillic names, states', () => {
    const out = [
      '{"name":"CF-03 ЛФБ","state":"connected"}',
      '{"name":"Office","state":"disconnected"}',
      '{"name":"Office","state":"connecting"}',
      '{"name":"CF-02 Апети, Катран, Родис","state":"connecting"}',
      'garbage',
      ''
    ].join('\r\n')
    expect(parseWinVpns(out)).toEqual([
      { id: 'CF-02 Апети, Катран, Родис', name: 'CF-02 Апети, Катран, Родис', type: 'VPN', state: 'connecting' },
      { id: 'CF-03 ЛФБ', name: 'CF-03 ЛФБ', type: 'VPN', state: 'connected' },
      { id: 'Office', name: 'Office', type: 'VPN', state: 'disconnected' }
    ])
  })
  it('no VPN, no output', () => {
    expect(parseWinVpns('')).toEqual([])
  })
})
