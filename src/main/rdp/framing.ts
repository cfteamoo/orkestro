// Messages from the RDP helper: [u8 type][u32 len, big-endian][payload].
//
// Pipe data arrives in chunks of up to 64 KB, while a full-screen tile can be tens of megabytes.
// Chunks are kept in a list and copied once, when a whole message is there — not glued together
// on every chunk (that was quadratic: a 22 MB tile meant gigabytes of copying).

export interface HelperMessage {
  type: number
  payload: Buffer
}

export class FrameReader {
  private chunks: Buffer[] = []
  private size = 0

  push(chunk: Buffer): void {
    if (!chunk.length) return
    this.chunks.push(chunk)
    this.size += chunk.length
  }

  /** The next complete message, or null until more data arrives. */
  next(): HelperMessage | null {
    if (this.size < 5) return null
    const first = this.chunks[0]!
    const head = first.length >= 5 ? first : Buffer.concat(this.chunks, 5)
    const len = head.readUInt32BE(1)
    if (this.size < 5 + len) return null
    const type = head.readUInt8(0)
    this.take(5)
    return { type, payload: this.take(len) }
  }

  /** Bytes waiting (for tests). */
  get buffered(): number {
    return this.size
  }

  /** Remove n bytes from the front: a view when they sit in one chunk, else one copy. */
  private take(n: number): Buffer {
    if (n === 0) return Buffer.alloc(0)
    const first = this.chunks[0]!
    if (first.length >= n) {
      const out = first.subarray(0, n)
      if (first.length === n) this.chunks.shift()
      else this.chunks[0] = first.subarray(n)
      this.size -= n
      return out
    }
    const out = Buffer.allocUnsafe(n)
    let off = 0
    while (off < n) {
      const c = this.chunks[0]!
      const k = Math.min(c.length, n - off)
      c.copy(out, off, 0, k)
      off += k
      if (k === c.length) this.chunks.shift()
      else this.chunks[0] = c.subarray(k)
    }
    this.size -= n
    return out
  }
}
