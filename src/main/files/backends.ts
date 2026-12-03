// SFTP (ssh2) and FTP/FTPS (basic-ftp) behind one interface for the file tab.
// Both libraries are plain JavaScript, so this works the same on macOS and Windows.

import { isIP } from 'node:net'
import type { TLSSocket } from 'node:tls'
import { Client as SshClient, type SFTPWrapper, type FileEntryWithStats, type Stats } from 'ssh2'
import { Client as FtpClient, FileType, type FileInfo } from 'basic-ftp'
import type { RemoteEntry } from '@shared/files'
import { joinPath, modeString, ownerFromLongname } from '@shared/files'
import type { FtpEncryption } from '@shared/model'
import { hostKeyOptions } from '../ssh/manager'
import { CONNECT_TIMEOUT_MS, dial, noAnswer, withRetry } from '../net'

export interface Backend {
  /** Folder opened first (home or the configured start folder). */
  home(): Promise<string>
  list(path: string): Promise<RemoteEntry[]>
  /** What a path is (links resolved); null if it doesn't exist. */
  stat(path: string): Promise<'dir' | 'file' | null>
  mkdir(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  /** Files and empty folders (folders are emptied by the caller). */
  remove(path: string, isDir: boolean): Promise<void>
  chmod(path: string, mode: number): Promise<void>
  /**
   * Transfers return a handle to cancel them. Progress reports bytes done so far for this file.
   */
  download(remote: string, local: string, onBytes: (n: number) => void): Transfer
  upload(local: string, remote: string, onBytes: (n: number) => void): Transfer
  /** Called when the connection drops on its own (not after close()). */
  onLost(cb: (message?: string) => void): void
  close(): void
}

export interface Transfer {
  done: Promise<void>
  cancel(): void
}

export interface ConnectOptions {
  host: string
  port: number
  username: string
  password?: string
  /** Folder opened first instead of the home folder. */
  startDir?: string
  /** SFTP with the key check on: is the server's host key accepted? */
  verifyHost?: (key: Buffer) => Promise<boolean>
  /** The VPN came up just now: connect once more if the server gives no answer. */
  retry?: boolean
  onRetry?: () => void
}

const S_IFMT = 0o170000
const S_IFDIR = 0o040000
const S_IFLNK = 0o120000

function cb<T>(fn: (done: (err: Error | null | undefined, v?: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => fn((err, v) => (err ? reject(err) : resolve(v as T))))
}

// ─── SFTP ────────────────────────────────────────────────────────────────────

export async function connectSftp(o: ConnectOptions): Promise<Backend> {
  const client = new SshClient()
  let closedByUs = false
  let lost: ((m?: string) => void) | null = null
  const sock = await dial(o.host, o.port, { retry: o.retry, onRetry: o.onRetry })
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const fail = (e: Error) => {
      if (settled) return
      settled = true
      sock.destroy()
      reject(e)
    }
    client.on('ready', () => {
      settled = true
      resolve()
    })
    client.on('error', fail)
    client.on('keyboard-interactive', (_n, _i, _l, _p, finish) => finish([o.password ?? '']))
    client.connect({
      sock,
      username: o.username,
      password: o.password,
      tryKeyboard: true,
      // A lost link (the VPN dropped) is noticed in ~10 s: a ping every 5 s, given up after 2 unanswered.
      keepaliveInterval: 5000,
      keepaliveCountMax: 2,
      readyTimeout: 20000,
      ...hostKeyOptions(o.verifyHost)
    })
  })
  client.on('close', () => {
    if (!closedByUs) lost?.()
  })
  const sftp = await cb<SFTPWrapper>((d) => client.sftp(d))

  const statType = (st: Stats): 'dir' | 'file' => ((st.mode & S_IFMT) === S_IFDIR ? 'dir' : 'file')

  const backend: Backend = {
    home: () => cb<string>((d) => sftp.realpath(o.startDir || '.', d)),

    async list(path) {
      const items = await cb<FileEntryWithStats[]>((d) => sftp.readdir(path, d))
      const out: RemoteEntry[] = []
      for (const it of items) {
        if (it.filename === '.' || it.filename === '..') continue
        const kind = it.attrs.mode & S_IFMT
        out.push({
          name: it.filename,
          type: kind === S_IFDIR ? 'dir' : kind === S_IFLNK ? 'link' : 'file',
          size: it.attrs.size,
          mtime: it.attrs.mtime ? it.attrs.mtime * 1000 : null,
          perms: modeString(it.attrs.mode),
          owner: ownerFromLongname(it.longname)
        })
      }
      // Links: find out whether they point at folders (so a double click opens them).
      await Promise.all(
        out
          .filter((e) => e.type === 'link')
          .map(async (e) => {
            try {
              e.linkTo = statType(await cb<Stats>((d) => sftp.stat(joinPath(path, e.name), d)))
            } catch {
              /* broken link */
            }
          })
      )
      return out
    },

    async stat(path) {
      try {
        return statType(await cb<Stats>((d) => sftp.stat(path, d)))
      } catch {
        return null
      }
    },
    mkdir: (path) => cb<void>((d) => sftp.mkdir(path, d)),
    rename: (from, to) => cb<void>((d) => sftp.rename(from, to, d)),
    remove: (path, isDir) => cb<void>((d) => (isDir ? sftp.rmdir(path, d) : sftp.unlink(path, d))),
    chmod: (path, mode) => cb<void>((d) => sftp.chmod(path, mode, d)),

    download(remote, local, onBytes) {
      return sftpTransfer(client, (ch, done) => ch.fastGet(remote, local, { step: (n) => onBytes(n) }, done))
    },
    upload(local, remote, onBytes) {
      return sftpTransfer(client, (ch, done) => ch.fastPut(local, remote, { step: (n) => onBytes(n) }, done))
    },

    onLost: (f) => {
      lost = f
    },
    close() {
      closedByUs = true
      try {
        client.end()
      } catch {
        /* already closed */
      }
    }
  }
  return backend
}

/** Each transfer gets its own SFTP channel, so it can be cancelled by closing that channel. */
function sftpTransfer(client: SshClient, run: (ch: SFTPWrapper, done: (err?: Error | null) => void) => void): Transfer {
  let channel: SFTPWrapper | null = null
  let canceled = false
  const done = (async () => {
    channel = await cb<SFTPWrapper>((d) => client.sftp(d))
    if (canceled) {
      channel.end()
      throw new Error('canceled')
    }
    try {
      await new Promise<void>((resolve, reject) =>
        run(channel!, (err) => (err ? reject(canceled ? new Error('canceled') : err) : resolve()))
      )
    } finally {
      channel.end()
    }
  })()
  return {
    done,
    cancel() {
      canceled = true
      channel?.end()
    }
  }
}

// ─── FTP / FTPS ──────────────────────────────────────────────────────────────

export interface FtpOptions extends ConnectOptions {
  encryption: Exclude<FtpEncryption, 'sftp'>
  /** FTPS with the certificate check on: throws if the certificate is not accepted. */
  verifyTls?: (sock: TLSSocket) => Promise<void>
}

/** basic-ftp's own "no answer": "Timeout (control socket)", without an error code. */
function ftpNoAnswer(e: unknown): boolean {
  return noAnswer(e) || (e instanceof Error && e.message.startsWith('Timeout ('))
}

/** basic-ftp does one command at a time per client: run operations one after another. */
class Serial {
  private tail: Promise<unknown> = Promise.resolve()
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn, fn)
    this.tail = next.catch(() => undefined)
    return next
  }
}

function permString(f: FileInfo): string | undefined {
  const p = f.permissions
  if (!p) return undefined
  const t = (n: number) => (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + (n & 1 ? 'x' : '-')
  const kind = f.type === FileType.Directory ? 'd' : f.type === FileType.SymbolicLink ? 'l' : '-'
  return kind + t(p.user) + t(p.group) + t(p.world)
}

export async function connectFtp(o: FtpOptions): Promise<Backend> {
  // The steps of basic-ftp's access(), so that the certificate is checked before the password is
  // sent. Self-signed certificates are common on FTP servers: rejected only by the check (if on).
  const tlsOptions = { rejectUnauthorized: false, servername: isIP(o.host) ? undefined : o.host }
  const connect = async (c: FtpClient) => {
    if (o.encryption === 'implicit') await c.connectImplicitTLS(o.host, o.port, tlsOptions)
    else await c.connect(o.host, o.port)
  }
  // first = the connection the tab opens with: tried once more after a fresh VPN (the
  // greeting comes before anything is sent; idle reconnects later are not retried).
  const access = async (c: FtpClient, first = false) => {
    if (first) await withRetry(() => connect(c), o, ftpNoAnswer)
    else await connect(c)
    if (o.encryption === 'explicit') await c.useTLS(tlsOptions)
    if (o.encryption !== 'none' && o.verifyTls) {
      const sock = c.ftp.socket as TLSSocket
      sock.setTimeout(0) // the user may take a while to answer
      try {
        await o.verifyTls(sock)
      } finally {
        sock.setTimeout(CONNECT_TIMEOUT_MS)
      }
    }
    await c.login(o.username || 'anonymous', o.password ?? (o.username ? '' : 'guest'))
    await c.useDefaultSettings()
  }
  // One client for browsing, one for transfers (a long upload doesn't block the listing).
  const browse = new FtpClient(CONNECT_TIMEOUT_MS)
  try {
    await access(browse, true)
  } catch (e) {
    browse.close() // e.g. the certificate was declined: don't leave the connection open
    throw e
  }
  const serial = new Serial()
  const ready = async (c: FtpClient) => {
    if (c.closed) await access(c) // FTP servers drop idle connections: reconnect quietly
  }
  const op = <T>(fn: (c: FtpClient) => Promise<T>) =>
    serial.run(async () => {
      await ready(browse)
      return fn(browse)
    })

  // Transfer clients: one per transfer running at the same time, reused afterwards.
  const idle: FtpClient[] = []
  const busy = new Set<FtpClient>()

  const backend: Backend = {
    home: () =>
      op(async (c) => {
        if (o.startDir) await c.cd(o.startDir)
        return c.pwd()
      }),

    list: (path) =>
      op(async (c) =>
        (await c.list(path))
          .filter((f) => f.name !== '.' && f.name !== '..')
          .map((f): RemoteEntry => ({
            name: f.name,
            type: f.type === FileType.Directory ? 'dir' : f.type === FileType.SymbolicLink ? 'link' : 'file',
            size: f.size,
            mtime: f.modifiedAt ? f.modifiedAt.getTime() : null,
            perms: permString(f),
            owner: f.user || undefined
          }))
      ),

    stat: (path) =>
      op(async (c) => {
        const back = await c.pwd()
        try {
          await c.cd(path)
          await c.cd(back)
          return 'dir' as const
        } catch {
          try {
            await c.size(path)
            return 'file' as const
          } catch {
            return null
          }
        }
      }),
    mkdir: (path) => op(async (c) => void (await c.send(`MKD ${path}`))),
    rename: (from, to) => op(async (c) => void (await c.rename(from, to))),
    remove: (path, isDir) => op(async (c) => void (isDir ? await c.send(`RMD ${path}`) : await c.remove(path))),
    chmod: (path, mode) => op(async (c) => void (await c.send(`SITE CHMOD ${mode.toString(8)} ${path}`))),

    download(remote, local, onBytes) {
      return ftpTransfer((c) => c.downloadTo(local, remote), onBytes)
    },
    upload(local, remote, onBytes) {
      return ftpTransfer((c) => c.uploadFrom(local, remote), onBytes)
    },

    onLost: () => {
      /* FTP reconnects on the next operation */
    },
    close() {
      browse.close()
      for (const c of [...idle, ...busy]) c.close()
    }
  }

  function ftpTransfer(run: (c: FtpClient) => Promise<unknown>, onBytes: (n: number) => void): Transfer {
    let canceled = false
    let current: FtpClient | null = null
    const done = (async () => {
      if (canceled) throw new Error('canceled')
      const c = idle.pop() ?? new FtpClient(CONNECT_TIMEOUT_MS)
      busy.add(c)
      current = c
      try {
        await ready(c)
        c.trackProgress((info) => onBytes(info.bytes))
        await run(c)
      } catch (e) {
        throw canceled ? new Error('canceled') : e
      } finally {
        c.trackProgress()
        busy.delete(c)
        idle.push(c)
      }
    })()
    return {
      done,
      cancel() {
        canceled = true
        current?.close() // aborts the data connection; the client reconnects for the next transfer
      }
    }
  }

  return backend
}
