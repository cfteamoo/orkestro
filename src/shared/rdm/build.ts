// Промежуточные записи RDM → узлы дерева Orkestro.
// Папки создаются из путей (Group). Пароль проходит путь:
//   SafePassword (RDM) → decodeRdm → открытый текст → encryptPlain → Secret (Orkestro).
// Обе функции передаются снаружи, поэтому сборка структуры тестируется без шифрования.

import type { TreeNode, FolderNode, RdpNode, SshNode, Secret } from '../model'
import { newId } from '../tree'
import type { ImportedConnection, ParsedRdm } from './parse'

export interface BuildOptions {
  /** Расшифровать пароль RDM в открытый текст. null, если не удалось. */
  decodeRdm: (safePassword: string) => string | null
  /** Зашифровать открытый текст в формат хранилища Orkestro. */
  encryptPlain: (plaintext: string) => Secret
  /** Класть импортированное в эту папку (id) или в корень (null). */
  targetParentId?: string | null
  /** Порядок для первого узла верхнего уровня. */
  startOrder?: number
}

export interface BuildResult {
  nodes: TreeNode[]
  folders: number
  rdp: number
  ssh: number
  /** Пароли, которые не удалось расшифровать. */
  passwordsFailed: number
  passwordsImported: number
}

/** Ключ папки в карте — путь целиком, чтобы одинаковые имена в разных ветках не слипались. */
function pathKey(segments: string[]): string {
  return segments.join('\u0000')
}

export function buildNodes(parsed: ParsedRdm, opts: BuildOptions): BuildResult {
  const { decodeRdm, encryptPlain, targetParentId = null, startOrder = 0 } = opts
  const nodes: TreeNode[] = []
  const folderId = new Map<string, string>() // путь → id папки
  const orderAt = new Map<string | null, number>()
  const res: BuildResult = { nodes, folders: 0, rdp: 0, ssh: 0, passwordsFailed: 0, passwordsImported: 0 }

  const nextOrder = (parentId: string | null): number => {
    const o = orderAt.get(parentId) ?? (parentId === targetParentId ? startOrder : 0)
    orderAt.set(parentId, o + 1)
    return o
  }

  /** Вернуть id папки по пути, создав её и всех предков при необходимости. */
  const ensureFolder = (segments: string[]): string | null => {
    let parentId: string | null = targetParentId
    for (let i = 0; i < segments.length; i++) {
      const key = pathKey(segments.slice(0, i + 1))
      let id = folderId.get(key)
      if (!id) {
        id = newId()
        folderId.set(key, id)
        const folder: FolderNode = {
          id,
          kind: 'folder',
          name: segments[i]!,
          parentId,
          order: nextOrder(parentId)
        }
        nodes.push(folder)
        res.folders++
      }
      parentId = id
    }
    return parentId
  }

  const makePassword = (c: ImportedConnection): Secret | null => {
    if (!c.safePassword) return null
    const plain = decodeRdm(c.safePassword)
    if (plain === null) {
      res.passwordsFailed++
      return null
    }
    res.passwordsImported++
    return encryptPlain(plain)
  }

  for (const c of parsed.connections) {
    if (c.kind === 'folder') {
      ensureFolder([...c.parentPath, c.name])
      continue
    }
    const parentId = ensureFolder(c.parentPath)
    const base = {
      id: newId(),
      name: c.name,
      parentId,
      order: nextOrder(parentId),
      host: c.host ?? '',
      username: c.username ?? '',
      password: makePassword(c),
      foreign: { rdm: c.raw }
    }
    if (c.kind === 'rdp') {
      nodes.push({ ...base, kind: 'rdp', port: c.port ?? 3389, domain: c.domain ?? '' } as RdpNode)
      res.rdp++
    } else {
      nodes.push({ ...base, kind: 'ssh', port: c.port ?? 22 } as SshNode)
      res.ssh++
    }
  }

  return res
}
