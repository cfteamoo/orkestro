// FTPS with the certificate check: the password goes out only after the check accepts the
// certificate. A tiny explicit-TLS FTP server here; its certificate is made with openssl when the
// test runs (no key in the repository), so the test is skipped where openssl is missing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TLSSocket } from 'node:tls'
import { connectFtp } from './backends'

let key = ''
let cert = ''
try {
  const dir = mkdtempSync(join(tmpdir(), 'ork-ftps-'))
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:P-256',
      '-nodes',
      '-days',
      '2',
      '-subj',
      '/CN=ftp.test',
      '-keyout',
      join(dir, 'k.pem'),
      '-out',
      join(dir, 'c.pem')
    ],
    { stdio: 'ignore' }
  )
  key = readFileSync(join(dir, 'k.pem'), 'utf8')
  cert = readFileSync(join(dir, 'c.pem'), 'utf8')
} catch {
  /* no openssl: skipped */
}

/** Commands the server received, in order. */
let seen: string[] = []
let server: Server
let port = 0

function serve(sock: Socket | TLSSocket) {
  let buf = ''
  const reply = (s: string) => sock.write(s + '\r\n')
  const onData = (d: Buffer) => {
    buf += d.toString('utf8')
    let i: number
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const cmd = line.split(' ')[0]!.toUpperCase()
      seen.push(cmd === 'PASS' ? 'PASS' : line)
      if (cmd === 'AUTH') {
        reply('234 TLS')
        sock.removeListener('data', onData)
        serve(new TLSSocket(sock, { isServer: true, key, cert }))
        return
      }
      if (cmd === 'USER') reply('331 password')
      else if (cmd === 'PASS') reply('230 in')
      else if (cmd === 'FEAT') reply('211-Features:\r\n UTF8\r\n211 End')
      else if (cmd === 'PWD') reply('257 "/home"')
      else if (cmd === 'QUIT') reply('221 bye')
      else reply('200 ok')
    }
  }
  sock.on('data', onData)
  sock.on('error', () => {})
}

beforeAll(async () => {
  if (!key) return
  server = createServer((s) => {
    s.write('220 ready\r\n')
    serve(s)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  port = (server.address() as { port: number }).port
})

afterAll(() => server?.close())

describe.skipIf(!key)('FTPS certificate check', () => {
  it('checks the certificate before logging in', async () => {
    seen = []
    let atCheck: string[] = []
    let authorized: boolean | undefined
    const backend = await connectFtp({
      host: '127.0.0.1',
      port,
      username: 'u',
      password: 'secret',
      encryption: 'explicit',
      verifyTls: async (sock) => {
        atCheck = [...seen]
        authorized = sock.authorized
        expect(sock.getPeerX509Certificate()?.subject).toContain('CN=ftp.test')
      }
    })
    expect(atCheck).toEqual(['AUTH TLS'])
    expect(authorized).toBe(false) // self-signed
    expect(seen.slice(0, 3)).toEqual(['AUTH TLS', 'USER u', 'PASS'])
    expect(await backend.home()).toBe('/home')
    backend.close()
  })

  it('a declined certificate: no user name or password is sent', async () => {
    seen = []
    await expect(
      connectFtp({
        host: '127.0.0.1',
        port,
        username: 'u',
        password: 'secret',
        encryption: 'explicit',
        verifyTls: async () => {
          throw new Error('declined')
        }
      })
    ).rejects.toThrow('declined')
    await new Promise((r) => setTimeout(r, 50))
    expect(seen).toContain('AUTH TLS')
    expect(seen.filter((c) => c.startsWith('USER') || c === 'PASS')).toEqual([])
  })
})
