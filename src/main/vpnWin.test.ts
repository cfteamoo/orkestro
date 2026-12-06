import { describe, expect, it } from 'vitest'
import { parseWinVpns } from './vpnWin'

describe('VPN on Windows', () => {
  it('reads orkestro-classic-vpn.exe list: a line per VPN, Cyrillic names, states', () => {
    const out = [
      '{"name":"AB-03 Сигма","state":"connected"}',
      '{"name":"Office","state":"disconnected"}',
      '{"name":"Office","state":"connecting"}',
      '{"name":"AB-02 Бета, Гамма, Дельта","state":"connecting"}',
      'garbage',
      ''
    ].join('\r\n')
    expect(parseWinVpns(out)).toEqual([
      { id: 'AB-02 Бета, Гамма, Дельта', name: 'AB-02 Бета, Гамма, Дельта', type: 'VPN', state: 'connecting' },
      { id: 'AB-03 Сигма', name: 'AB-03 Сигма', type: 'VPN', state: 'connected' },
      { id: 'Office', name: 'Office', type: 'VPN', state: 'disconnected' }
    ])
  })
  it('no VPN, no output', () => {
    expect(parseWinVpns('')).toEqual([])
  })
})
