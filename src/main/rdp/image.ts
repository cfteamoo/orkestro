// Clipboard images between the Mac and Windows (pure conversions, no Electron).
//
// Windows keeps clipboard images as a DIB (CF_DIB: a BITMAPINFOHEADER, then pixels, usually
// bottom-up) and, when the copying app adds it, as PNG. The Mac clipboard takes PNG.
// - Server → Mac: a DIB is turned into PNG (encodePng runs zlib off the main thread).
// - Mac → server: the Mac image is offered as PNG and as a 24-bit DIB over white, for apps that
//   only read DIBs (most of them ignore transparency in a DIB anyway).

import { deflate } from 'node:zlib'
import { promisify } from 'node:util'

/** Images larger than this (in the form they are sent) are not copied. */
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024
/** Larger pictures are refused before their pixels are unpacked. */
const MAX_PIXELS = 40_000_000

const deflateAsync = promisify(deflate)

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export function isPng(b: Buffer): boolean {
  return b.length > 8 && b.subarray(0, 8).equals(PNG_SIGNATURE)
}

/** Top-down RGBA pixels. */
export interface Pixels {
  width: number
  height: number
  rgba: Buffer
  /** Every pixel has alpha 255. */
  opaque: boolean
}

// ---- DIB → pixels ----

const BI_RGB = 0
const BI_BITFIELDS = 3
const BI_ALPHABITFIELDS = 6

/** A channel mask (0x00ff0000 …) as shift + width, to read it from a pixel value. */
function channel(mask: number): { shift: number; max: number } | null {
  if (!mask) return null
  let shift = 0
  while (!((mask >>> shift) & 1)) shift++
  return { shift, max: mask >>> shift }
}

function scale(v: number, max: number): number {
  return max === 255 ? v : Math.round((v * 255) / max)
}

/** Pixels of a CF_DIB; null if it can't be read (compressed or broken). */
export function dibToPixels(dib: Buffer): Pixels | null {
  if (dib.length < 40) return null
  const headerSize = dib.readUInt32LE(0)
  if (headerSize < 40 || headerSize > dib.length) return null
  const width = dib.readInt32LE(4)
  const rawHeight = dib.readInt32LE(8)
  const bpp = dib.readUInt16LE(14)
  const compression = dib.readUInt32LE(16)
  const colorsUsed = dib.readUInt32LE(32)
  const topDown = rawHeight < 0
  const height = Math.abs(rawHeight)
  if (width <= 0 || height <= 0 || width * height > MAX_PIXELS) return null
  if (![1, 4, 8, 16, 24, 32].includes(bpp)) return null

  let offset = headerSize
  let masks: number[] | null = null
  if (compression === BI_BITFIELDS || compression === BI_ALPHABITFIELDS) {
    if (bpp !== 16 && bpp !== 32) return null
    const n = compression === BI_ALPHABITFIELDS ? 4 : 3
    if (headerSize >= 52) {
      // V2+ headers carry the masks (V3+ also the alpha mask).
      masks = [dib.readUInt32LE(40), dib.readUInt32LE(44), dib.readUInt32LE(48), headerSize >= 56 ? dib.readUInt32LE(52) : 0]
    } else {
      if (offset + n * 4 > dib.length) return null
      masks = [
        dib.readUInt32LE(offset),
        dib.readUInt32LE(offset + 4),
        dib.readUInt32LE(offset + 8),
        n === 4 ? dib.readUInt32LE(offset + 12) : 0
      ]
      offset += n * 4
    }
  } else if (compression !== BI_RGB) {
    return null // RLE, JPEG or PNG inside a DIB: not used for clipboard images
  } else if (bpp === 16) {
    masks = [0x7c00, 0x03e0, 0x001f, 0] // 16-bit BI_RGB is 5-5-5
  }

  let palette: Buffer | null = null
  if (bpp <= 8) {
    const n = colorsUsed || 1 << bpp
    if (n > 256 || offset + n * 4 > dib.length) return null
    palette = dib.subarray(offset, offset + n * 4)
    offset += n * 4
  } else if (colorsUsed && colorsUsed <= 256) {
    offset += colorsUsed * 4 // an optional palette that only helps 8-bit displays
  }

  const stride = Math.floor((width * bpp + 31) / 32) * 4
  const pixelBytes = stride * height
  // Some apps put the three masks after a V4/V5 header as well.
  if (masks && headerSize > 40 && dib.length - offset === pixelBytes + 12) offset += 12
  if (offset + pixelBytes > dib.length) return null

  const rgba = Buffer.allocUnsafe(width * height * 4)
  // 32-bit with the usual byte layout (BGRA): read bytes, not masks.
  const plain32 =
    bpp === 32 &&
    (!masks || (masks[0] === 0xff0000 && masks[1] === 0xff00 && masks[2] === 0xff && (masks[3] === 0 || masks[3] === 0xff000000)))
  const alpha32 = plain32 && masks?.[3] === 0xff000000
  const ch = masks && !plain32 ? masks.map(channel) : null
  const hasAlpha = alpha32 || !!ch?.[3]
  let anyAlpha = false
  let opaque = true

  for (let y = 0; y < height; y++) {
    const row = offset + (topDown ? y : height - 1 - y) * stride
    let o = y * width * 4
    for (let x = 0; x < width; x++, o += 4) {
      let r: number, g: number, b: number
      let a = 255
      if (plain32) {
        const i = row + x * 4
        b = dib[i]!
        g = dib[i + 1]!
        r = dib[i + 2]!
        if (alpha32) a = dib[i + 3]! // BI_RGB: the 4th byte is unused
      } else if (bpp === 24) {
        const i = row + x * 3
        b = dib[i]!
        g = dib[i + 1]!
        r = dib[i + 2]!
      } else if (ch) {
        const v = bpp === 32 ? dib.readUInt32LE(row + x * 4) : dib.readUInt16LE(row + x * 2)
        const [cr, cg, cb, ca] = ch
        r = cr ? scale((v >>> cr.shift) & cr.max, cr.max) : 0
        g = cg ? scale((v >>> cg.shift) & cg.max, cg.max) : 0
        b = cb ? scale((v >>> cb.shift) & cb.max, cb.max) : 0
        if (ca) a = scale((v >>> ca.shift) & ca.max, ca.max)
      } else {
        const bit = x * bpp
        const byte = dib[row + (bit >> 3)]!
        const p = ((byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1)) * 4
        if (p + 2 >= palette!.length) return null
        b = palette![p]!
        g = palette![p + 1]!
        r = palette![p + 2]!
      }
      rgba[o] = r
      rgba[o + 1] = g
      rgba[o + 2] = b
      rgba[o + 3] = a
      if (a) anyAlpha = true
      if (a !== 255) opaque = false
    }
  }

  // An alpha mask with every alpha at 0 means the writer did not use it: the picture is opaque.
  if (hasAlpha && !anyAlpha) {
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
    opaque = true
  }
  return { width, height, rgba, opaque }
}

// ---- pixels → PNG ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(parts: Buffer[]): number {
  let c = 0xffffffff
  for (const b of parts) for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32([head.subarray(4), data]), 0)
  return Buffer.concat([head, data, crc])
}

/**
 * PNG of the pixels (RGB when opaque, else RGBA; no row filters, fast compression): the Mac
 * clipboard decodes it right away, so speed matters more than size.
 */
export async function encodePng(p: Pixels): Promise<Buffer> {
  const channels = p.opaque ? 3 : 4
  const rowLen = p.width * channels + 1
  const raw = Buffer.allocUnsafe(rowLen * p.height)
  for (let y = 0; y < p.height; y++) {
    let o = y * rowLen
    raw[o++] = 0 // filter type: none
    let i = y * p.width * 4
    if (channels === 4) {
      p.rgba.copy(raw, o, i, i + p.width * 4)
      continue
    }
    for (let x = 0; x < p.width; x++, i += 4) {
      raw[o++] = p.rgba[i]!
      raw[o++] = p.rgba[i + 1]!
      raw[o++] = p.rgba[i + 2]!
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(p.width, 0)
  ihdr.writeUInt32BE(p.height, 4)
  ihdr[8] = 8 // bits per channel
  ihdr[9] = p.opaque ? 2 : 6 // color type: RGB / RGBA
  // compression, filter method, interlace: all 0
  const idat = await deflateAsync(raw, { level: 1 })
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}

// ---- Mac pixels → DIB ----

/** Bytes of the 24-bit DIB for a picture of this size. */
export function dibSize(width: number, height: number): number {
  return 40 + Math.ceil((width * 3) / 4) * 4 * height
}

/**
 * 24-bit bottom-up DIB from premultiplied BGRA rows (Chromium's pixel format, as
 * nativeImage.toBitmap() returns them). Transparent parts become white.
 */
export function bitmapToDib(width: number, height: number, bgra: Buffer): Buffer | null {
  if (width <= 0 || height <= 0 || width * height > MAX_PIXELS) return null
  const srcStride = Math.floor(bgra.length / height)
  if (srcStride < width * 4) return null
  const stride = Math.ceil((width * 3) / 4) * 4
  const out = Buffer.alloc(40 + stride * height)
  out.writeUInt32LE(40, 0) // header size
  out.writeInt32LE(width, 4)
  out.writeInt32LE(height, 8) // positive: bottom-up
  out.writeUInt16LE(1, 12) // planes
  out.writeUInt16LE(24, 14) // bits per pixel
  out.writeUInt32LE(BI_RGB, 16)
  out.writeUInt32LE(stride * height, 20)
  for (let y = 0; y < height; y++) {
    let i = y * srcStride
    let o = 40 + (height - 1 - y) * stride
    for (let x = 0; x < width; x++, i += 4) {
      const white = 255 - bgra[i + 3]! // premultiplied: color + (1 - alpha) × white
      out[o++] = Math.min(255, bgra[i]! + white)
      out[o++] = Math.min(255, bgra[i + 1]! + white)
      out[o++] = Math.min(255, bgra[i + 2]! + white)
    }
  }
  return out
}
