// SSH sessions against an in-process ssh2 server: what the tab is told, and when.
import { Server, utils } from 'ssh2'
import { createServer, type AddressInfo } from 'node:net'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { SshManager } from './manager'

type Status = { sessionId: string; status: string; message?: string }

const hostKey = utils.generateKeyPairSync('ecdsa', { bits: 256 }).private
const server = new Server({ hostKeys: [hostKey] }, (client) => {
  client.on('authentication', (ctx) =>
    ctx.method === 'password' && ctx.password === 'p' ? ctx.accept() : ctx.reject(['password'])
  )
  client.on('ready', () =>
    client.on('session', (accept) => {
      const session = accept()
      session.on('pty', (ok) => ok())
      session.on('shell', (ok) => {
        const shell = ok()
        shell.write('$ ')
        shell.on('data', (d: Buffer) => {
          if (d.toString().includes('exit')) {
            shell.exit(0)
            shell.end()
          }
        })
      })
    })
  )
  client.on('error', () => undefined)
})
let port = 0

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  port = (server.address() as AddressInfo).port
})
afterAll(() => server.close())

function manager() {
  const statuses: Status[] = []
  const ssh = new SshManager((channel, payload) => channel === 'status' && statuses.push(payload as Status), {
    data: 'data',
    status: 'status'
  })
  return { ssh, statuses, of: (id: string) => statuses.filter((s) => s.sessionId === id).map((s) => s.status) }
}

async function until(ok: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 10))
  }
}

const open = (ssh: SshManager, id: string, password: string, p = port) =>
  ssh.open({ sessionId: id, host: '127.0.0.1', port: p, username: 'u', password, cols: 80, rows: 24 })

describe('SSH session', () => {
  it('a wrong password is reported once, then the session ends', async () => {
    const m = manager()
    open(m.ssh, 's1', 'wrong')
    await until(() => m.of('s1').includes('closed'))
    expect(m.of('s1')).toEqual(['connecting', 'error', 'closed'])
    expect(m.ssh.count).toBe(0)
  })

  it('no server on the port: one error, and the session ends (not counted as open)', async () => {
    const free = createServer()
    await new Promise<void>((r) => free.listen(0, '127.0.0.1', () => r()))
    const freePort = (free.address() as AddressInfo).port
    await new Promise((r) => free.close(r))
    const m = manager()
    let retries = 0
    m.ssh.open({
      sessionId: 's2',
      host: '127.0.0.1',
      port: freePort,
      username: 'u',
      password: 'p',
      cols: 80,
      rows: 24,
      retry: true,
      onRetry: () => retries++
    })
    await until(() => m.of('s2').includes('closed'))
    expect(m.of('s2')).toEqual(['connecting', 'error', 'closed'])
    expect(retries).toBe(0) // refused = the server answered: no second try
    expect(m.ssh.count).toBe(0)
  })

  it('the shell exits: the tab learns the session ended', async () => {
    const m = manager()
    open(m.ssh, 's3', 'p')
    await until(() => m.of('s3').includes('ready'))
    m.ssh.write('s3', 'exit\n')
    await until(() => m.of('s3').includes('closed'))
    expect(m.of('s3')).toEqual(['connecting', 'ready', 'closed'])
    expect(m.ssh.count).toBe(0)
  })

  it('a closed tab gets no more statuses', async () => {
    const m = manager()
    open(m.ssh, 's4', 'p')
    await until(() => m.of('s4').includes('ready'))
    expect(m.ssh.close('s4')).toBe(true)
    await new Promise((r) => setTimeout(r, 200))
    expect(m.of('s4')).toEqual(['connecting', 'ready'])
    expect(m.ssh.close('s4')).toBe(false)
  })

  it('a tab closed while connecting stops there', async () => {
    const m = manager()
    open(m.ssh, 's5', 'p')
    m.ssh.close('s5')
    await new Promise((r) => setTimeout(r, 300))
    expect(m.of('s5')).toEqual(['connecting'])
    expect(m.ssh.count).toBe(0)
  })

  it('a reconnect is not disturbed by the old connection closing', async () => {
    const m = manager()
    open(m.ssh, 's6', 'p')
    await until(() => m.of('s6').includes('ready'))
    open(m.ssh, 's6', 'p') // same tab, new session
    await until(() => m.of('s6').filter((s) => s === 'ready').length === 2)
    await new Promise((r) => setTimeout(r, 200))
    expect(m.of('s6')).toEqual(['connecting', 'ready', 'connecting', 'ready'])
    expect(m.ssh.count).toBe(1)
    m.ssh.close('s6')
  })
})
