import { describe, it, expect } from 'vitest'
import { FrameReader } from './framing'

function msg(type: number, payload: Buffer): Buffer {
  const h = Buffer.alloc(5)
  h.writeUInt8(type, 0)
  h.writeUInt32BE(payload.length, 1)
  return Buffer.concat([h, payload])
}

function readAll(r: FrameReader): { type: number; payload: Buffer }[] {
  const out = []
  for (let m = r.next(); m; m = r.next()) out.push(m)
  return out
}

describe('helper message framing', () => {
  const stream = Buffer.concat([
    msg(1, Buffer.from([0, 10, 0, 20])),
    msg(14, Buffer.alloc(0)),
    msg(4, Buffer.from('привет', 'utf8')),
    msg(2, Buffer.alloc(300, 7))
  ])

  it('reads messages split at every possible chunk size', () => {
    for (let chunk = 1; chunk <= stream.length; chunk++) {
      const r = new FrameReader()
      const got: { type: number; payload: Buffer }[] = []
      for (let off = 0; off < stream.length; off += chunk) {
        r.push(stream.subarray(off, off + chunk))
        got.push(...readAll(r))
      }
      expect(got.map((m) => m.type)).toEqual([1, 14, 4, 2])
      expect(got[2]!.payload.toString('utf8')).toBe('привет')
      expect(got[3]!.payload.length).toBe(300)
      expect(r.buffered).toBe(0)
    }
  })

  it('assembles a large tile from 64 KB chunks with one copy', () => {
    const big = Buffer.alloc(3 * 1024 * 1024)
    for (let i = 0; i < big.length; i++) big[i] = i & 0xff
    const data = msg(2, big)
    const r = new FrameReader()
    let got = null
    for (let off = 0; off < data.length; off += 65536) {
      r.push(data.subarray(off, off + 65536))
      got = r.next() ?? got
    }
    expect(got!.type).toBe(2)
    expect(got!.payload.equals(big)).toBe(true)
  })

  it('waits for the rest of a message', () => {
    const r = new FrameReader()
    r.push(msg(3, Buffer.from('a=1\n')).subarray(0, 7))
    expect(r.next()).toBeNull()
    r.push(msg(3, Buffer.from('a=1\n')).subarray(7))
    expect(r.next()!.payload.toString()).toBe('a=1\n')
  })
})
