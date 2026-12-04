// SFTP backend and file manager against an in-process ssh2 server serving a temp folder.
import { Server, utils } from 'ssh2'
import type { AddressInfo } from 'node:net'
import {
  promises as fs,
  openSync,
  readSync,
  writeSync,
  closeSync,
  fstatSync,
  statSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  rmdirSync,
  chmodSync
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { connectSftp } from './backends'
import { FilesManager } from './manager'
import type { FilesTransferEvent } from '@shared/ipc'

const root = join(tmpdir(), 'sftp-root-' + Date.now())
const local = join(tmpdir(), 'sftp-local-' + Date.now())
const OPEN_MODE = utils.sftp.OPEN_MODE,
  STATUS = utils.sftp.STATUS_CODE
const real = (p: string) => join(root, p.replace(/^\/+/, ''))
const attrs = (st: import('node:fs').Stats) => ({
  mode: st.mode,
  uid: st.uid,
  gid: st.gid,
  size: st.size,
  atime: Math.floor(st.atimeMs / 1000),
  mtime: Math.floor(st.mtimeMs / 1000)
})

const hostKey = utils.generateKeyPairSync('ecdsa', { bits: 256 }).private
const server = new Server({ hostKeys: [hostKey] }, (client) => {
  client.on('authentication', (ctx) =>
    ctx.method === 'password' && ctx.username === 'u' && ctx.password === 'p' ? ctx.accept() : ctx.reject(['password'])
  )
  client.on('ready', () =>
    client.on('session', (accept) => {
      const session = accept()
      session.on('sftp', (acc) => {
        const sftp = acc()
        const handles = new Map<number, { fd?: number; dir?: string; listed?: boolean }>()
        let next = 1
        const h = (n: number) => {
          const b = Buffer.alloc(4)
          b.writeUInt32BE(n)
          return b
        }
        const id = (b: Buffer) => b.readUInt32BE(0)
        const wrap = (reqid: number, fn: () => void) => {
          try {
            fn()
          } catch {
            sftp.status(reqid, STATUS.FAILURE)
          }
        }
        sftp.on('REALPATH', (r, p) => sftp.name(r, [{ filename: p === '.' ? '/home' : p, longname: '', attrs: {} as never }]))
        sftp.on('STAT', (r, p) => wrap(r, () => sftp.attrs(r, attrs(statSync(real(p))))))
        sftp.on('LSTAT', (r, p) => wrap(r, () => sftp.attrs(r, attrs(lstatSync(real(p))))))
        sftp.on('OPENDIR', (r, p) =>
          wrap(r, () => {
            statSync(real(p))
            const n = next++
            handles.set(n, { dir: p })
            sftp.handle(r, h(n))
          })
        )
        sftp.on('READDIR', (r, hb) => {
          const st = handles.get(id(hb))!
          if (st.listed) return sftp.status(r, STATUS.EOF)
          st.listed = true
          sftp.name(
            r,
            readdirSync(real(st.dir!)).map((n) => {
              const s = lstatSync(join(real(st.dir!), n))
              return { filename: n, longname: `-rw-r--r-- 1 tester staff ${s.size} Nov 3 08:55 ${n}`, attrs: attrs(s) }
            })
          )
        })
        sftp.on('OPEN', (r, p, flags) =>
          wrap(r, () => {
            const f = flags & OPEN_MODE.WRITE ? (flags & OPEN_MODE.TRUNC || flags & OPEN_MODE.CREAT ? 'w' : 'r+') : 'r'
            const n = next++
            handles.set(n, { fd: openSync(real(p), f) })
            sftp.handle(r, h(n))
          })
        )
        sftp.on('READ', (r, hb, offset, len) => {
          const st = handles.get(id(hb))!
          const buf = Buffer.alloc(len)
          const n = readSync(st.fd!, buf, 0, len, offset)
          n ? sftp.data(r, buf.subarray(0, n)) : sftp.status(r, STATUS.EOF)
        })
        sftp.on('WRITE', (r, hb, offset, data) => {
          writeSync(handles.get(id(hb))!.fd!, data, 0, data.length, offset)
          sftp.status(r, STATUS.OK)
        })
        sftp.on('FSTAT', (r, hb) => sftp.attrs(r, attrs(fstatSync(handles.get(id(hb))!.fd!))))
        sftp.on('CLOSE', (r, hb) => {
          const st = handles.get(id(hb))
          if (st?.fd !== undefined) closeSync(st.fd)
          handles.delete(id(hb))
          sftp.status(r, STATUS.OK)
        })
        sftp.on('MKDIR', (r, p) =>
          wrap(r, () => {
            mkdirSync(real(p))
            sftp.status(r, STATUS.OK)
          })
        )
        sftp.on('RMDIR', (r, p) =>
          wrap(r, () => {
            rmdirSync(real(p))
            sftp.status(r, STATUS.OK)
          })
        )
        sftp.on('REMOVE', (r, p) =>
          wrap(r, () => {
            unlinkSync(real(p))
            sftp.status(r, STATUS.OK)
          })
        )
        sftp.on('RENAME', (r, a, b) =>
          wrap(r, () => {
            renameSync(real(a), real(b))
            sftp.status(r, STATUS.OK)
          })
        )
        sftp.on('SETSTAT', (r, p, at) =>
          wrap(r, () => {
            if (at.mode !== undefined) chmodSync(real(p), at.mode)
            sftp.status(r, STATUS.OK)
          })
        )
      })
    })
  )
})

let port = 0
const until = async (cond: () => boolean, ms = 20000) => {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 20))
}

beforeAll(async () => {
  await fs.mkdir(join(root, 'home/docs'), { recursive: true })
  await fs.writeFile(join(root, 'home/readme.txt'), 'hello')
  await fs.writeFile(join(root, 'home/docs/big.bin'), Buffer.alloc(2 * 1024 * 1024, 7))
  await fs.mkdir(join(local, 'upme/sub'), { recursive: true })
  await fs.writeFile(join(local, 'upme/a.txt'), 'A')
  await fs.writeFile(join(local, 'upme/sub/b.txt'), 'BB')
  await fs.mkdir(join(local, 'dl'))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  server.close()
  await fs.rm(root, { recursive: true, force: true })
  await fs.rm(local, { recursive: true, force: true })
})

describe('SFTP file tab', { timeout: 30000 }, () => {
  it('reports a wrong password', async () => {
    await expect(connectSftp({ host: '127.0.0.1', port, username: 'u', password: 'bad' })).rejects.toThrow(/authentication/i)
  })

  it('opens the start folder of an SFTP-only connection', async () => {
    const b = await connectSftp({ host: '127.0.0.1', port, username: 'u', password: 'p', startDir: '/home/docs' })
    expect(await b.home()).toBe('/home/docs')
    b.close()
  })

  it('lists, creates, renames, changes permissions, transfers folders and deletes', async () => {
    const events: FilesTransferEvent[] = []
    const m = new FilesManager(
      { transfer: (e) => events.push(e), lost: () => undefined, openLocal: async () => null, parallel: () => 2 },
      join(local, 'tmp')
    )
    m.add('s1', await connectSftp({ host: '127.0.0.1', port, username: 'u', password: 'p' }))

    expect(await m.home('s1')).toEqual({ ok: true, value: '/home' })
    const ls = await m.list('s1', '/home')
    if (!ls.ok) throw new Error(ls.error)
    expect(ls.value.map((e) => [e.name, e.type, e.owner])).toEqual([
      ['docs', 'dir', 'tester'],
      ['readme.txt', 'file', 'tester']
    ])
    expect(ls.value.find((e) => e.name === 'docs')!.perms).toMatch(/^d/)

    expect(await m.existing('s1', ['readme.txt', 'nope.txt'], '/home')).toEqual(['readme.txt'])
    expect((await m.mkdir('s1', '/home/new')).ok).toBe(true)
    expect((await m.rename('s1', '/home/new', '/home/renamed')).ok).toBe(true)
    expect((await m.chmod('s1', '/home/readme.txt', 0o600)).ok).toBe(true)
    // The fake server keeps files on the local disk: Windows has no Unix permissions to check.
    if (process.platform !== 'win32') expect(statSync(join(root, 'home/readme.txt')).mode & 0o777).toBe(0o600)

    m.upload('s1', [join(local, 'upme')], '/home')
    const docs = ls.value.find((e) => e.name === 'docs')!
    m.download('s1', [{ path: '/home/docs', entry: docs }], join(local, 'dl'))
    m.download('s1', [{ path: '/home/docs', entry: docs }], join(local, 'dl'))
    await until(() => events.filter((e) => e.state === 'done').length === 3)
    expect(readdirSync(join(root, 'home/upme/sub'))).toEqual(['b.txt'])
    expect(readdirSync(join(local, 'dl')).sort()).toEqual(['docs', 'docs (2)'])
    expect(statSync(join(local, 'dl/docs (2)/big.bin')).size).toBe(2 * 1024 * 1024)
    const up = events.filter((e) => e.dir === 'up' && e.state === 'done')[0]!
    expect([up.done, up.total]).toEqual([3, 3])

    expect(
      (
        await m.remove('s1', [
          { path: '/home/upme', dir: true },
          { path: '/home/renamed', dir: true }
        ])
      ).ok
    ).toBe(true)
    expect(readdirSync(join(root, 'home')).sort()).toEqual(['docs', 'readme.txt'])

    // Cancel a transfer that is waiting behind another one.
    events.length = 0
    const big = { name: 'big.bin', type: 'file' as const, size: 2 * 1024 * 1024, mtime: 0 }
    m.download('s1', [{ path: '/home/docs/big.bin', entry: big }], join(local, 'dl'))
    m.download('s1', [{ path: '/home/docs/big.bin', entry: big }], join(local, 'dl'))
    const ids = [...new Set(events.map((e) => e.id))]
    m.cancel('s1', ids[1]!)
    await until(() => events.some((e) => e.id === ids[0] && e.state === 'done'))
    expect(events.filter((e) => e.id === ids[1]).at(-1)!.state).toBe('canceled')
    m.close('s1')
  })
})
