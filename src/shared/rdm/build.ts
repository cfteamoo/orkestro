// RDM intermediate records → Orkestro tree nodes.
// Folders are created from paths (Group). A password goes:
//   SafePassword (RDM) → decodeRdm → plain text → encryptPlain → Secret (Orkestro).
// Both functions are passed in, so building the structure is testable without encryption.

import type { TreeNode, FolderNode, RdpNode, SshNode, Secret } from '../model'
import { newId } from '../tree'
import type { ImportedConnection, ParsedRdm } from './parse'

export interface BuildOptions {
  /** Decode an RDM password to plain text (the key depends on the entry type). null if not possible. */
  decodeRdm: (safePassword: string, kind: 'rdp' | 'ssh') => string | null
  /** Encrypt plain text into the Orkestro vault format. */
  encryptPlain: (plaintext: string) => Secret
  /** Put imported nodes into this folder (id) or at the root (null). */
  targetParentId?: string | null
  /** Order of the first top-level node. */
  startOrder?: number
}

export interface BuildResult {
  nodes: TreeNode[]
  folders: number
  rdp: number
  ssh: number
  /** Passwords that could not be decoded. */
  passwordsFailed: number
  passwordsImported: number
}

/** Folder map key is the whole path, so equal names in different branches don't merge. */
function pathKey(segments: string[]): string {
  return segments.join('\u0000')
}

export function buildNodes(parsed: ParsedRdm, opts: BuildOptions): BuildResult {
  const { decodeRdm, encryptPlain, targetParentId = null, startOrder = 0 } = opts
  const nodes: TreeNode[] = []
  const folderId = new Map<string, string>() // path → folder id
  const orderAt = new Map<string | null, number>()
  const res: BuildResult = { nodes, folders: 0, rdp: 0, ssh: 0, passwordsFailed: 0, passwordsImported: 0 }

  const nextOrder = (parentId: string | null): number => {
    const o = orderAt.get(parentId) ?? (parentId === targetParentId ? startOrder : 0)
    orderAt.set(parentId, o + 1)
    return o
  }

  /** Folder id for a path, creating it and its ancestors if needed. */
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
    if (!c.safePassword || c.kind === 'folder') return null
    const plain = decodeRdm(c.safePassword, c.kind)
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
