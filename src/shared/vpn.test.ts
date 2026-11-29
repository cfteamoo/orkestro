import { describe, it, expect } from 'vitest'
import type { TreeNode, FolderNode, RdpNode } from './model'
import { mergeVpnList, parseStatus, resolveVpn, isL2tp, fullName } from './vpn'

const NC = `Available network connection services in the current set (*=enabled):
* (Disconnected)   5D0B9A3C-1A2B-4C5D-8E9F-0123456789AB PPP --> L2TP       "Office VPN L2TP very long n" [PPP:L2TP]
* (Connected)      11111111-2222-3333-4444-555555555555 IPSec              "Corp"                      [IPSec]
* (Disconnected)   AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE PPP --> Modem      "USB Modem"                 [PPP:PPPSerial]
* (Disconnected)   99999999-8888-7777-6666-555555555555 VPN (com.wireguard.macos) "Home WG"         [VPN:com.wireguard.macos]`

const SERVICES = `An asterisk (*) denotes that a network service is disabled.
Wi-Fi
Thunderbolt Bridge
Office VPN L2TP very long name for the company
Corp
*Home WG
USB Modem`

describe('VPN list parsing', () => {
  const list = mergeVpnList(NC, SERVICES)
  it('takes full names from networksetup and hides modems', () => {
    expect(list.map((v) => v.name)).toEqual(['Office VPN L2TP very long name for the company', 'Corp', 'Home WG'])
  })
  it('keeps ids, types and states', () => {
    expect(list[0]).toMatchObject({ id: '5D0B9A3C-1A2B-4C5D-8E9F-0123456789AB', type: 'PPP:L2TP', state: 'disconnected' })
    expect(list[1]!.state).toBe('connected')
    expect(isL2tp(list[0]!.type)).toBe(true)
    expect(isL2tp(list[1]!.type)).toBe(false)
  })
  it('status first line', () => {
    expect(parseStatus('Connected\nExtended Status <dictionary> {')).toBe('connected')
    expect(parseStatus('Disconnected\n')).toBe('disconnected')
  })
  it('ambiguous prefix keeps the short name', () => {
    expect(fullName('Office', ['Office A', 'Office B'])).toBe('Office')
  })
})

describe('which VPN a connection uses', () => {
  const f = (id: string, parentId: string | null, vpn?: string): FolderNode => ({ id, kind: 'folder', name: id, parentId, order: 0, vpn })
  const r = (id: string, parentId: string | null, extra: Partial<RdpNode> = {}): RdpNode => ({
    id, kind: 'rdp', name: id, parentId, order: 0, host: 'h', port: 3389, username: '', domain: '', password: null, ...extra
  })
  const nodes: TreeNode[] = [
    f('acme', null, 'Acme VPN'),
    f('dc', 'acme'),
    r('follow', 'dc'),
    r('none', 'dc', { vpnMode: 'none' }),
    r('own', 'dc', { vpnMode: 'custom', vpn: 'Other VPN' }),
    r('top', null)
  ]
  it('follows the nearest folder by default', () => expect(resolveVpn(nodes, 'follow')).toBe('Acme VPN'))
  it('can go without VPN', () => expect(resolveVpn(nodes, 'none')).toBeNull())
  it('can use its own VPN', () => expect(resolveVpn(nodes, 'own')).toBe('Other VPN'))
  it('no folder VPN — none', () => expect(resolveVpn(nodes, 'top')).toBeNull())
})
