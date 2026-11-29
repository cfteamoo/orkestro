import { describe, expect, it } from 'vitest'
import { inflateSync } from 'node:zlib'
import { bitmapToDib, dibSize, dibToPixels, encodePng, isPng, type Pixels } from './image'

/** A BITMAPINFOHEADER DIB; rows are given top-down and stored bottom-up (unless topDown). */
function dib(opts: {
  width: number
  height: number
  bpp: number
  rows: number[][]
  compression?: number
  masks?: number[]
  palette?: number[]
  headerSize?: number
  topDown?: boolean
}): Buffer {
  const { width, height, bpp } = opts
  const headerSize = opts.headerSize ?? 40
  const stride = Math.floor((width * bpp + 31) / 32) * 4
  const head = Buffer.alloc(headerSize)
  head.writeUInt32LE(headerSize, 0)
  head.writeInt32LE(width, 4)
  head.writeInt32LE(opts.topDown ? -height : height, 8)
  head.writeUInt16LE(1, 12)
  head.writeUInt16LE(bpp, 14)
  head.writeUInt32LE(opts.compression ?? 0, 16)
  head.writeUInt32LE(opts.palette ? opts.palette.length : 0, 32)
  const extra: Buffer[] = []
  if (opts.masks) {
    if (headerSize >= 56) opts.masks.forEach((m, i) => head.writeUInt32LE(m >>> 0, 40 + i * 4))
    else {
      const b = Buffer.alloc(opts.masks.length * 4)
      opts.masks.forEach((m, i) => b.writeUInt32LE(m >>> 0, i * 4))
      extra.push(b)
    }
  }
  if (opts.palette) {
    const b = Buffer.alloc(opts.palette.length * 4)
    opts.palette.forEach((c, i) => b.writeUInt32LE(c, i * 4))
    extra.push(b)
  }
  const pixels = Buffer.alloc(stride * height)
  opts.rows.forEach((row, y) => {
    const at = (opts.topDown ? y : height - 1 - y) * stride
    if (bpp >= 8) {
      const bytes = bpp / 8
      row.forEach((v, x) => pixels.writeUIntLE(v, at + x * bytes, bytes))
    } else {
      row.forEach((v, x) => {
        const bit = x * bpp
        pixels[at + (bit >> 3)]! |= v << (8 - bpp - (bit & 7))
      })
    }
  })
  return Buffer.concat([head, ...extra, pixels])
}

const px = (p: Pixels, x: number, y: number) => [...p.rgba.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)]

describe('dibToPixels', () => {
  it('reads a 24-bit bottom-up DIB with row padding', () => {
    // 3 pixels per row = 9 bytes, padded to 12.
    const p = dibToPixels(
      dib({
        width: 3,
        height: 2,
        bpp: 24,
        rows: [
          [0xff0000, 0x00ff00, 0x0000ff],
          [0x112233, 0, 0xffffff]
        ]
      })
    )!
    expect(p).toMatchObject({ width: 3, height: 2, opaque: true })
    expect(px(p, 0, 0)).toEqual([255, 0, 0, 255])
    expect(px(p, 1, 0)).toEqual([0, 255, 0, 255])
    expect(px(p, 2, 0)).toEqual([0, 0, 255, 255])
    expect(px(p, 0, 1)).toEqual([0x11, 0x22, 0x33, 255])
  })

  it('ignores the fourth byte of 32-bit BI_RGB, reads top-down DIBs', () => {
    const p = dibToPixels(dib({ width: 2, height: 1, bpp: 32, topDown: true, rows: [[0x00102030, 0x7f405060]] }))!
    expect(p.opaque).toBe(true)
    expect(px(p, 0, 0)).toEqual([0x10, 0x20, 0x30, 255])
    expect(px(p, 1, 0)).toEqual([0x40, 0x50, 0x60, 255])
  })

  it('uses alpha from a V5 header alpha mask; all-zero alpha means opaque', () => {
    const masks = [0xff0000, 0xff00, 0xff, 0xff000000]
    const a = dibToPixels(
      dib({ width: 2, height: 1, bpp: 32, compression: 3, headerSize: 124, masks, rows: [[0x80ff0000, 0xff00ff00]] })
    )!
    expect(a.opaque).toBe(false)
    expect(px(a, 0, 0)).toEqual([255, 0, 0, 0x80])
    expect(px(a, 1, 0)).toEqual([0, 255, 0, 255])
    const b = dibToPixels(dib({ width: 1, height: 1, bpp: 32, compression: 3, headerSize: 124, masks, rows: [[0x00123456]] }))!
    expect(b.opaque).toBe(true)
    expect(px(b, 0, 0)).toEqual([0x12, 0x34, 0x56, 255])
  })

  it('reads 16-bit 5-6-5 bitfields and 5-5-5 BI_RGB', () => {
    const p565 = dibToPixels(
      dib({ width: 2, height: 1, bpp: 16, compression: 3, masks: [0xf800, 0x07e0, 0x001f], rows: [[0xf800, 0x07e0]] })
    )!
    expect(px(p565, 0, 0)).toEqual([255, 0, 0, 255])
    expect(px(p565, 1, 0)).toEqual([0, 255, 0, 255])
    const p555 = dibToPixels(dib({ width: 1, height: 1, bpp: 16, rows: [[0x001f]] }))!
    expect(px(p555, 0, 0)).toEqual([0, 0, 255, 255])
  })

  it('reads 8-bit and 1-bit palettes', () => {
    const p8 = dibToPixels(dib({ width: 2, height: 1, bpp: 8, palette: [0x000000, 0x00ff8000], rows: [[1, 0]] }))!
    expect(px(p8, 0, 0)).toEqual([255, 128, 0, 255])
    expect(px(p8, 1, 0)).toEqual([0, 0, 0, 255])
    const p1 = dibToPixels(
      dib({ width: 9, height: 1, bpp: 1, palette: [0x000000, 0xffffff], rows: [[1, 0, 0, 0, 0, 0, 0, 0, 1]] })
    )!
    expect(px(p1, 0, 0)).toEqual([255, 255, 255, 255])
    expect(px(p1, 1, 0)).toEqual([0, 0, 0, 255])
    expect(px(p1, 8, 0)).toEqual([255, 255, 255, 255])
  })

  it('refuses what it cannot read', () => {
    expect(dibToPixels(Buffer.alloc(10))).toBeNull()
    expect(dibToPixels(dib({ width: 2, height: 2, bpp: 8, compression: 1, palette: [0], rows: [] }))).toBeNull() // RLE
    const cut = dib({ width: 4, height: 4, bpp: 24, rows: [] })
    expect(dibToPixels(cut.subarray(0, cut.length - 1))).toBeNull()
    expect(dibToPixels(dib({ width: 0, height: 1, bpp: 24, rows: [] }))).toBeNull()
  })
})

/** IHDR fields and the unfiltered rows of a PNG made by encodePng. */
function readPng(png: Buffer) {
  expect(isPng(png)).toBe(true)
  let o = 8
  let ihdr: Buffer | null = null
  const idat: Buffer[] = []
  while (o < png.length) {
    const len = png.readUInt32BE(o)
    const type = png.toString('ascii', o + 4, o + 8)
    const data = png.subarray(o + 8, o + 8 + len)
    if (type === 'IHDR') ihdr = data
    if (type === 'IDAT') idat.push(data)
    o += 12 + len
  }
  return {
    width: ihdr!.readUInt32BE(0),
    height: ihdr!.readUInt32BE(4),
    colorType: ihdr![9],
    raw: inflateSync(Buffer.concat(idat))
  }
}

describe('encodePng', () => {
  it('writes RGB for opaque pictures and RGBA otherwise', async () => {
    const rgba = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 8, 7, 255])
    const rgb = readPng(await encodePng({ width: 2, height: 2, rgba, opaque: true }))
    expect(rgb).toMatchObject({ width: 2, height: 2, colorType: 2 })
    expect([...rgb.raw]).toEqual([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 255, 9, 8, 7])
    const alpha = readPng(await encodePng({ width: 1, height: 1, rgba: Buffer.from([1, 2, 3, 4]), opaque: false }))
    expect(alpha.colorType).toBe(6)
    expect([...alpha.raw]).toEqual([0, 1, 2, 3, 4])
  })

  it('writes correct chunk checksums', async () => {
    const png = await encodePng({ width: 1, height: 1, rgba: Buffer.from([0, 0, 0, 255]), opaque: true })
    // IEND always has the same CRC.
    expect(png.subarray(png.length - 4).toString('hex')).toBe('ae426082')
  })
})

describe('bitmapToDib', () => {
  it('makes a 24-bit bottom-up DIB, transparent parts white', () => {
    // 2×2 premultiplied BGRA, top-down: red, half-transparent black / transparent, blue
    const bgra = Buffer.from([0, 0, 255, 255, 0, 0, 0, 128, 0, 0, 0, 0, 255, 0, 0, 255])
    const d = bitmapToDib(2, 2, bgra)!
    expect(d.length).toBe(dibSize(2, 2))
    expect(d.readUInt32LE(0)).toBe(40)
    expect(d.readInt32LE(4)).toBe(2)
    expect(d.readInt32LE(8)).toBe(2)
    expect(d.readUInt16LE(14)).toBe(24)
    // rows of 6 bytes padded to 8; the bottom row comes first
    expect([...d.subarray(40, 46)]).toEqual([255, 255, 255, 255, 0, 0])
    expect([...d.subarray(48, 54)]).toEqual([0, 0, 255, 127, 127, 127])
    // and it reads back
    const back = dibToPixels(d)!
    expect(px(back, 0, 0)).toEqual([255, 0, 0, 255])
    expect(px(back, 0, 1)).toEqual([255, 255, 255, 255])
  })

  it('accepts padded source rows and refuses short ones', () => {
    const bgra = Buffer.alloc(2 * 12) // 1-pixel rows padded to 12 bytes
    bgra.writeUInt32LE(0xff000000, 0)
    expect(bitmapToDib(1, 2, bgra)).not.toBeNull()
    expect(bitmapToDib(4, 2, Buffer.alloc(8))).toBeNull()
  })
})
