import { describe, it, expect } from 'vitest'
import type { TreeNode, FolderNode, RdpNode, SshNode } from './model'
import {
  childrenOf,
  removeNode,
  moveNode,
  ancestry,
  resolveInherited,
  searchNodes
} from './tree'

const f = (id: string, parentId: string | null = null, order = 0): FolderNode => ({
  id, kind: 'folder', name: id, parentId, order
})
const r = (id: string, parentId: string | null = null, order = 0): RdpNode => ({
  id, kind: 'rdp', name: id, parentId, order, host: `${id}.local`, port: 3389,
  username: 'admin', domain: '', password: null
})
const s = (id: string, parentId: string | null = null, order = 0): SshNode => ({
  id, kind: 'ssh', name: id, parentId, order, host: `${id}.local`, port: 22,
  username: 'root', password: null
})

describe('сортировка', () => {
  const nodes: TreeNode[] = [s('beta'), r('alpha'), f('zeta'), r('Server10'), r('Server9')]

  it('A–Z: папки, затем RDP, затем SSH; числа по-человечески', () => {
    expect(childrenOf(nodes, null, 'az').map((n) => n.id)).toEqual([
      'zeta', 'alpha', 'Server9', 'Server10', 'beta'
    ])
  })

  it('ручная: по order', () => {
    const manual = [r('a', null, 2), r('b', null, 0), r('c', null, 1)]
    expect(childrenOf(manual, null, 'manual').map((n) => n.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('удаление и перемещение', () => {
  const nodes: TreeNode[] = [f('A'), f('B', 'A'), r('x', 'B'), r('y'), r('z')]

  it('удаление папки удаляет всё внутри', () => {
    expect(removeNode(nodes, 'A').map((n) => n.id)).toEqual(['y', 'z'])
  })

  it('папку нельзя положить в её же потомка', () => {
    expect(moveNode(nodes, 'A', 'B', null)).toBe(nodes)
  })

  it('перемещение в папку перед указанным узлом', () => {
    const base: TreeNode[] = [f('F'), r('a', 'F', 0), r('b', 'F', 1), r('c')]
    const moved = moveNode(base, 'c', 'F', 'b')
    expect(childrenOf(moved, 'F', 'manual').map((n) => n.id)).toEqual(['a', 'c', 'b'])
  })
})

describe('наследование', () => {
  type WithMode = TreeNode & { mode?: string }
  const nodes: WithMode[] = [
    { ...f('Company'), mode: 'nogfx' },
    f('Sub', 'Company'),
    r('srv', 'Sub'),
    { ...r('own', 'Sub'), mode: 'classic' }
  ]
  const get = (n: TreeNode) => (n as WithMode).mode

  it('своё значение важнее папки', () => {
    expect(resolveInherited(nodes, 'own', get, 'auto')).toEqual({ value: 'classic', source: 'own' })
  })
  it('без своего — берётся у ближайшей папки', () => {
    expect(resolveInherited(nodes, 'srv', get, 'auto')).toEqual({ value: 'nogfx', source: 'folder' })
  })
  it('нигде нет — глобальное', () => {
    expect(resolveInherited([r('solo')], 'solo', get, 'auto')).toEqual({ value: 'auto', source: 'global' })
  })
  it('путь от корня', () => {
    expect(ancestry(nodes, 'srv').map((n) => n.id)).toEqual(['Company', 'Sub', 'srv'])
  })
})

describe('поиск', () => {
  it('по имени, адресу и логину', () => {
    const nodes: TreeNode[] = [r('web'), s('db'), f('Office')]
    expect(searchNodes(nodes, 'db.loc').map((n) => n.id)).toEqual(['db'])
    expect(searchNodes(nodes, 'ROOT').map((n) => n.id)).toEqual(['db'])
    expect(searchNodes(nodes, 'off').map((n) => n.id)).toEqual(['Office'])
    expect(searchNodes(nodes, '  ')).toEqual([])
  })
})
