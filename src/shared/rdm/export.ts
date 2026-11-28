// Узлы дерева Orkestro → файл Remote Desktop Manager (.rdm).
// Чужие поля, сохранённые при импорте (foreign.rdm), возвращаются как есть; Orkestro
// перезаписывает только то, чем управляет (адрес, логин, пароль, путь папки).
// Пароль: Secret (Orkestro) → decryptVault → открытый текст → encodeRdm → SafePassword.

import { XMLBuilder } from 'fast-xml-parser'
import type { TreeNode, Secret } from '../model'
import { ancestry, childrenOf } from '../tree'

export interface ExportOptions {
  decryptVault: (secret: Secret) => string
  /** Открытый текст → SafePassword RDM. null — пароль в файл не писать (кодек недоступен). */
  encodeRdm: (plaintext: string) => string | null
  /** Что писать в DatabaseID и Version — из исходного файла, если импортировали. */
  databaseId?: string
}

const builder = new XMLBuilder({
  format: true,
  indentBy: '  ',
  suppressEmptyNode: false,
  processEntities: true
})

function groupPath(nodes: TreeNode[], node: TreeNode): string {
  // Для подключения — путь родительских папок; для папки — включая её саму.
  const chain = ancestry(nodes, node.id)
  const folders = node.kind === 'folder' ? chain : chain.slice(0, -1)
  return folders.map((n) => n.name).join('\\')
}

function connectionObject(nodes: TreeNode[], node: TreeNode, opts: ExportOptions): Record<string, unknown> {
  const raw = (node.kind !== 'folder' && node.foreign?.rdm) as Record<string, unknown> | undefined
  const base: Record<string, unknown> = raw ? { ...raw } : {}
  // MetaInformation с историей паролей не тащим обратно — только чистим, если была.
  delete base.MetaInformation

  base.Name = node.name
  base.Group = node.kind === 'folder' ? groupPath(nodes, node) : groupPath(nodes, node)

  if (node.kind === 'folder') {
    base.ConnectionType = 'Group'
    delete base.RDP
    delete base.Terminal
    delete base.Url
    return base
  }

  const safe = node.password ? (opts.encodeRdm(opts.decryptVault(node.password)) ?? undefined) : undefined

  if (node.kind === 'rdp') {
    base.ConnectionType = (raw?.ConnectionType as string) ?? 'RDPConfigured'
    base.Url = node.port && node.port !== 3389 ? `${node.host}:${node.port}` : node.host
    const rdp = { ...((raw?.RDP as Record<string, unknown>) ?? {}) }
    rdp.UserName = node.domain ? `${node.domain}\\${node.username}` : node.username
    if (safe !== undefined) rdp.SafePassword = safe
    else delete rdp.SafePassword
    base.RDP = rdp
  } else {
    base.ConnectionType = (raw?.ConnectionType as string) ?? 'SSHShell'
    const term = { ...((raw?.Terminal as Record<string, unknown>) ?? {}) }
    term.Host = node.host
    if (node.port && node.port !== 22) term.Port = node.port
    term.Username = node.username
    if (safe !== undefined) term.SafePassword = safe
    else delete term.SafePassword
    base.Terminal = term
  }
  return base
}

/** Узлы в порядке дерева (папки раньше их содержимого), чтобы RDM видел папки до подключений. */
function ordered(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = []
  const walk = (parentId: string | null) => {
    for (const n of childrenOf(nodes, parentId, 'az')) {
      out.push(n)
      if (n.kind === 'folder') walk(n.id)
    }
  }
  walk(null)
  return out
}

export function exportRdm(nodes: TreeNode[], opts: ExportOptions): string {
  const list = ordered(nodes).map((n) => connectionObject(nodes, n, opts))
  const doc = {
    '?xml': { '@_version': '1.0', '@_encoding': 'utf-8' },
    RDMExport: {
      Connections: { Connection: list },
      DatabaseID: opts.databaseId ?? crypto.randomUUID(),
      Version: '2'
    }
  }
  // XMLBuilder не пишет декларацию из объекта '?xml' без ignoreAttributes:false на разбор;
  // добавим декларацию вручную для совместимости с RDM.
  const body = builder.build({ RDMExport: doc.RDMExport })
  return `<?xml version="1.0" encoding="utf-8"?>\n${body}`
}
