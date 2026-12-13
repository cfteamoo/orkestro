import { describe, it, expect } from 'vitest'
import { createServer, type AddressInfo, type Server } from 'node:net'
import { dial, withRetry, noAnswer, noResponseError, probeServer, serverPort } from './net'
import { explainError } from '@shared/errors'

const err = (code: string) => Object.assign(new Error(code), { code })

function listen(srv: Server): Promise<number> {
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve((srv.address() as AddressInfo).port)))
}

describe('no answer from the server', () => {
  it('network errors where nothing reached it', () => {
    for (const code of ['ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'EADDRNOTAVAIL', 'ENOTFOUND', 'EAI_AGAIN']) {
      expect(noAnswer(err(code))).toBe(true)
    }
    expect(noAnswer(noResponseError())).toBe(true)
  })

  it('a server that answered (refused, reset, wrong password) does not count', () => {
    expect(noAnswer(err('ECONNREFUSED'))).toBe(false)
    expect(noAnswer(err('ECONNRESET'))).toBe(false)
    expect(noAnswer(new Error('All configured authentication methods failed'))).toBe(false)
    expect(noAnswer(null)).toBe(false)
  })
})

describe('one more try after a fresh VPN', () => {
  it('after no answer: once, and the tab is told', async () => {
    let calls = 0
    let retries = 0
    const r = await withRetry(
      async () => {
        if (++calls === 1) throw err('ETIMEDOUT')
        return 'ok'
      },
      { retry: true, onRetry: () => retries++ }
    )
    expect([r, calls, retries]).toEqual(['ok', 2, 1])
  })

  it('only once', async () => {
    let calls = 0
    const step = async () => {
      calls++
      throw err('ENETUNREACH')
    }
    await expect(withRetry(step, { retry: true })).rejects.toThrow('ENETUNREACH')
    expect(calls).toBe(2)
  })

  it('not without a fresh VPN, not when the server answered, not after the tab was closed', async () => {
    let calls = 0
    const fails = (e: Error) => async () => {
      calls++
      throw e
    }
    await expect(withRetry(fails(err('ETIMEDOUT')), { retry: false })).rejects.toThrow()
    await expect(withRetry(fails(err('ECONNREFUSED')), { retry: true })).rejects.toThrow()
    await expect(withRetry(fails(new Error('Authentication failed')), { retry: true })).rejects.toThrow()
    const closed = new AbortController()
    closed.abort()
    await expect(withRetry(fails(err('ETIMEDOUT')), { retry: true, signal: closed.signal })).rejects.toThrow()
    expect(calls).toBe(4)
  })
})

describe('dial', () => {
  it('connects', async () => {
    const srv = createServer((s) => s.end())
    const port = await listen(srv)
    const sock = await dial('127.0.0.1', port)
    expect(sock.remotePort).toBe(port)
    sock.destroy()
    srv.close()
  })

  it('a refused connection is not tried again', async () => {
    const srv = createServer()
    const port = await listen(srv)
    await new Promise((r) => srv.close(r)) // the port is free now: nobody listens
    let retries = 0
    await expect(dial('127.0.0.1', port, { retry: true, onRetry: () => retries++ })).rejects.toMatchObject({
      code: 'ECONNREFUSED'
    })
    expect(retries).toBe(0)
  })

  it('a closed tab stops connecting', async () => {
    const closed = new AbortController()
    closed.abort()
    await expect(dial('127.0.0.1', 9, { signal: closed.signal })).rejects.toThrow('canceled')
  })

  it('no answer in time: the second try follows', async () => {
    // A documentation address (never routed): the attempt times out or the network says no.
    let retries = 0
    const t0 = Date.now()
    const e = await dial('192.0.2.1', 9, { retry: true, onRetry: () => retries++, timeoutMs: 300 }).catch((x) => x)
    expect(e).toBeInstanceOf(Error)
    expect(retries).toBe(noAnswer(e) ? 1 : 0)
    expect(Date.now() - t0).toBeLessThan(3000)
  })
})

describe('checking the server before the login prompt (1.37)', () => {
  it('a port that answers: null, and nothing is sent', async () => {
    let got = ''
    const srv = createServer((c) => c.on('data', (d) => (got += d.toString())))
    const port = await listen(srv)
    expect(await probeServer('127.0.0.1', port)).toBeNull()
    await new Promise((r) => setTimeout(r, 50))
    expect(got).toBe('')
    srv.close()
  })

  it('a closed port: the error names its code', async () => {
    const srv = createServer()
    const port = await listen(srv)
    await new Promise<void>((r) => srv.close(() => r()))
    const error = await probeServer('127.0.0.1', port)
    expect(explainError(error)).toBe('refused')
  })

  it('the usual ports', () => {
    expect(serverPort({ kind: 'rdp' })).toBe(3389)
    expect(serverPort({ kind: 'ssh' })).toBe(22)
    expect(serverPort({ kind: 'ftp', encryption: 'explicit' })).toBe(21)
    expect(serverPort({ kind: 'ftp', encryption: 'sftp' })).toBe(22)
    expect(serverPort({ kind: 'rdp', port: 3390 })).toBe(3390)
  })
})
