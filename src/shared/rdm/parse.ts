// Разбор файла Remote Desktop Manager (.rdm): XML с корнем RDMExport.
// Выдаёт промежуточные записи. Пароли (SafePassword) берутся как есть, строкой —
// их расшифровка/зашифровка живёт отдельно (codec.ts), чтобы разбор структуры был независим.
//
// Структура файла (по реальному экспорту RDM 2026.x):
//   RDMExport > Connections > Connection[]
//   Connection.ConnectionType: 'Group' (папка) | 'RDPConfigured' (RDP) | 'SSHShell' (SSH)
//   Connection.Group: путь папки через '\' (у папки — её собственный путь, у подключения — путь родителя)
//   RDP:  Url (адрес, порт через ':'), RDP/UserName, RDP/SafePassword
//   SSH:  Terminal/Host, Terminal/Username, Terminal/SafePassword, Terminal/ProxyType
//   MetaInformation/PasswordHistory — не переносим.

import { XMLParser } from 'fast-xml-parser'

export type ImportedKind = 'folder' | 'rdp' | 'ssh'

export interface ImportedConnection {
  kind: ImportedKind
  /** Путь папки, в которой лежит узел (сегменты через '\'); для папки — путь её родителя. */
  parentPath: string[]
  name: string
  host?: string
  port?: number
  username?: string
  domain?: string
  /** Зашифрованный пароль в формате RDM (base64), как в файле. null — пароль не задан. */
  safePassword: string | null
  /** Исходный объект Connection целиком — для обратного экспорта без потерь. */
  raw: Record<string, unknown>
}

export interface ParsedRdm {
  connections: ImportedConnection[]
  /** Разобранный корень — пригодится при экспорте, чтобы сохранить DatabaseID и прочее. */
  root: Record<string, unknown>
  warnings: string[]
}

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false, // значения как строки: порт и адрес разберём сами
  trimValues: true,
  isArray: (name) => name === 'Connection'
})

function str(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined
  const s = String(v).trim()
  return s === '' ? undefined : s
}

/** Путь RDM через '\' → сегменты. Пустые отбрасываются. */
export function splitGroup(group: string | undefined): string[] {
  if (!group) return []
  return group.split('\\').map((s) => s.trim()).filter(Boolean)
}

function splitHostPort(url: string | undefined): { host?: string; port?: number } {
  const s = str(url)
  if (!s) return {}
  // IPv6 в скобках RDM не использует; делим по последнему ':' если справа число.
  const m = s.match(/^(.*):(\d{1,5})$/)
  if (m) return { host: m[1], port: Number.parseInt(m[2]!, 10) }
  return { host: s }
}

function mapKind(type: string | undefined): ImportedKind | null {
  switch (type) {
    case 'Group':
      return 'folder'
    case 'RDPConfigured':
    case 'RDPWindows':
    case 'RDP':
      return 'rdp'
    case 'SSHShell':
    case 'SSH':
      return 'ssh'
    default:
      return null
  }
}

export function parseRdm(xml: string): ParsedRdm {
  const doc = parser.parse(xml) as Record<string, unknown>
  const root = (doc.RDMExport ?? doc.Connections ?? {}) as Record<string, unknown>
  const connectionsNode = (root.Connections ?? root) as Record<string, unknown>
  const rawList = (connectionsNode.Connection ?? []) as Record<string, unknown>[]

  const connections: ImportedConnection[] = []
  const warnings: string[] = []

  for (const c of rawList) {
    const type = str(c.ConnectionType)
    const kind = mapKind(type)
    const name = str(c.Name) ?? ''
    if (!kind) {
      warnings.push(`Пропущено подключение «${name}»: тип ${type ?? '—'} пока не поддерживается`)
      continue
    }

    const group = splitGroup(str(c.Group))
    // У папки Group — её собственный путь (включая имя); родитель — без последнего сегмента.
    const parentPath = kind === 'folder' ? group.slice(0, -1) : group

    let host: string | undefined
    let port: number | undefined
    let username: string | undefined
    let domain: string | undefined
    let safePassword: string | null = null

    if (kind === 'rdp') {
      const hp = splitHostPort(str(c.Url))
      host = hp.host
      port = hp.port ?? 3389
      const rdp = (c.RDP ?? {}) as Record<string, unknown>
      username = str(rdp.UserName)
      domain = str(rdp.Domain)
      safePassword = str(rdp.SafePassword) ?? null
    } else if (kind === 'ssh') {
      const term = (c.Terminal ?? {}) as Record<string, unknown>
      host = str(term.Host)
      port = str(term.Port) ? Number.parseInt(str(term.Port)!, 10) : 22
      username = str(term.Username)
      safePassword = str(term.SafePassword) ?? null
    }

    connections.push({
      kind,
      parentPath,
      name: name || host || type!,
      host,
      port,
      username,
      domain,
      safePassword,
      raw: c
    })
  }

  return { connections, root, warnings }
}
