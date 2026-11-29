// Clipboard file transfer: pure helpers shared by the main process and the UI.

/** Server file sets up to this size are downloaded without asking. */
export const AUTO_DOWNLOAD_LIMIT = 10 * 1024 * 1024

export interface RemoteFile {
  dir: boolean
  size: number
  /** Relative path with '/' separators ("Folder/file.txt"). */
  path: string
}

/** FILES message from the helper: lines "isDir\tsize\tpath". */
export function parseFileList(text: string): RemoteFile[] {
  const out: RemoteFile[] = []
  for (const line of text.split('\n')) {
    const [d, s, ...rest] = line.split('\t')
    const path = rest.join('\t')
    if (!path || (d !== '0' && d !== '1')) continue
    out.push({ dir: d === '1', size: Number(s) || 0, path })
  }
  return out
}

export interface FileSetSummary {
  /** Files only (folders not counted). */
  files: number
  bytes: number
  /** Top-level names, in order ("Folder", "report.pdf"). */
  roots: string[]
}

export function summarize(list: RemoteFile[]): FileSetSummary {
  const roots: string[] = []
  let files = 0
  let bytes = 0
  for (const f of list) {
    const root = f.path.split('/')[0]!
    if (!roots.includes(root)) roots.push(root)
    if (!f.dir) {
      files++
      bytes += f.size
    }
  }
  return { files, bytes, roots }
}

/** Short label for a file set: "report.pdf", "Папка", "3 файла". */
export function describeSet(s: Pick<FileSetSummary, 'files' | 'roots'>): string {
  if (s.roots.length === 1) return s.roots[0]!
  return `${s.files} ${plural(s.files, 'файл', 'файла', 'файлов')}`
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} Б`
  const units = ['КБ', 'МБ', 'ГБ', 'ТБ']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)} ${units[i]}`
}

// ---- macOS pasteboard: NSFilenamesPboardType is an XML plist with an array of paths ----

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function xmlUnescape(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
}

export function buildFilenamesPlist(paths: string[]): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0">\n<array>\n' +
    paths.map((p) => `\t<string>${xmlEscape(p)}</string>\n`).join('') +
    '</array>\n</plist>\n'
  )
}

/** Paths from an NSFilenamesPboardType plist (empty when there are none). */
export function parseFilenamesPlist(xml: string): string[] {
  if (!xml.includes('<array')) return []
  const out: string[] = []
  const re = /<string>([\s\S]*?)<\/string>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    const p = xmlUnescape(m[1]!)
    if (p.startsWith('/')) out.push(p)
  }
  return out
}

/** file:///Users/a/b%20c.txt → /Users/a/b c.txt (public.file-url fallback). */
export function fileUrlToPath(url: string): string | null {
  const u = url.trim().replace(/\0+$/, '')
  if (!u.startsWith('file://')) return null
  try {
    const path = decodeURIComponent(new URL(u).pathname)
    return path.length > 1 ? path.replace(/\/$/, '') : null
  } catch {
    return null
  }
}

// ---- transfer speed ----

/** Speed over the last few seconds, in bytes per second. */
export class SpeedMeter {
  private samples: Array<{ t: number; bytes: number }> = []

  constructor(private windowMs = 3000) {}

  add(t: number, bytesDone: number): void {
    this.samples.push({ t, bytes: bytesDone })
    while (this.samples.length > 2 && t - this.samples[0]!.t > this.windowMs) this.samples.shift()
  }

  get bytesPerSecond(): number {
    if (this.samples.length < 2) return 0
    const a = this.samples[0]!
    const b = this.samples[this.samples.length - 1]!
    const dt = (b.t - a.t) / 1000
    return dt > 0 ? Math.max(0, (b.bytes - a.bytes) / dt) : 0
  }
}
