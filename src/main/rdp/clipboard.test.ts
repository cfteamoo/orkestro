import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RdpFileEvent } from '@shared/ipc'
import { ClipboardSync, type ChangeWatch, type TransferPrefs } from './clipboard'
import { isPng } from './image'
import type { RdpManager } from './manager'
import type { Bitmap, MacClip, MacClipboard } from './macclip'

/** In-memory Mac clipboard. */
class FakeMac implements MacClipboard {
  clip: MacClip = { kind: 'empty' }
  png: Buffer | null = null
  bitmap: Bitmap | null = { width: 2, height: 1, bgra: Buffer.from([0, 0, 255, 255, 255, 0, 0, 255]) }
  writes = 0
  async read() {
    return this.clip
  }
  async readPng() {
    return this.clip.kind === 'image' ? this.png : null
  }
  async writeText(text: string) {
    this.writes++
    this.clip = { kind: 'text', text }
  }
  async writeFiles(paths: string[]) {
    this.writes++
    this.clip = { kind: 'files', paths }
  }
  async writePng(png: Buffer) {
    this.writes++
    this.png = png
    this.clip = { kind: 'image', types: 'image/png' }
  }
  decodePng() {
    return this.bitmap
  }
  /** Something copied in a Mac app. */
  copy(c: MacClip, png: Buffer | null = null) {
    this.clip = c
    this.png = png
  }
}

/** What the sync sent to each session. */
class FakeRdp {
  ready = new Set<string>()
  sent: Array<[string, string, unknown?]> = []
  get sessionIds() {
    return [...this.ready]
  }
  get count() {
    return this.ready.size
  }
  isReady(id: string) {
    return this.ready.has(id)
  }
  clipboard(id: string, text: string) {
    this.sent.push([id, 'text', text])
  }
  imageOffer(id: string) {
    this.sent.push([id, 'image'])
  }
  imageData(id: string, data: Buffer | null) {
    this.sent.push([id, 'imageData', data])
  }
  filesLocal(id: string, paths: string[]) {
    this.sent.push([id, 'files', paths])
  }
  downloads: string[] = []
  filesDownload(id: string) {
    this.downloads.push(id)
  }
  dismissed: string[] = []
  filesDismiss(id: string) {
    this.dismissed.push(id)
  }
  take() {
    const s = this.sent
    this.sent = []
    return s
  }
}

class FakeWatch implements ChangeWatch {
  started = false
  stopped = false
  constructor(
    public onChange: () => void,
    public onFail: (reason: string) => void
  ) {}
  start() {
    this.started = true
  }
  stop() {
    this.stopped = true
  }
}

/** A 2×1 24-bit DIB (red, blue). */
function smallDib(): Buffer {
  const d = Buffer.alloc(40 + 8)
  d.writeUInt32LE(40, 0)
  d.writeInt32LE(2, 4)
  d.writeInt32LE(1, 8)
  d.writeUInt16LE(1, 12)
  d.writeUInt16LE(24, 14)
  d.set([0, 0, 255, 255, 0, 0], 40)
  return d
}

let temp: string
let mac: FakeMac
let rdp: FakeRdp
let events: RdpFileEvent[]
let watch: FakeWatch | null
let sync: ClipboardSync
let prefs: TransferPrefs

function setup(withWatch = true) {
  prefs = { card: 'all', autoDownloadMb: 10 }
  mac = new FakeMac()
  rdp = new FakeRdp()
  events = []
  watch = null
  sync = new ClipboardSync(
    rdp as unknown as RdpManager,
    mac,
    (e) => events.push(e),
    join(temp, 'downloads'),
    withWatch
      ? (onChange, onFail) => {
          watch = new FakeWatch(onChange, onFail)
          return watch
        }
      : null,
    () => prefs
  )
  rdp.ready.add('A').add('B')
  sync.start()
}

/** The watcher reports a change and the check finishes. */
async function changed() {
  watch!.onChange()
  await sync.check()
}

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'ork-clip-'))
})
afterEach(() => {
  sync?.stop()
  vi.useRealTimers()
  rmSync(temp, { recursive: true, force: true })
})

describe('ClipboardSync', () => {
  it('sends Mac text to every session once per copy', async () => {
    setup()
    mac.copy({ kind: 'text', text: 'hello' })
    await changed()
    expect(rdp.take()).toEqual([
      ['A', 'text', 'hello'],
      ['B', 'text', 'hello']
    ])
    await changed() // same text again: nothing new
    expect(rdp.take()).toEqual([])
  })

  it('passes server text to the Mac and the other sessions, not back', async () => {
    setup()
    sync.fromRemote('A', 'from A')
    await Promise.resolve()
    expect(mac.clip).toEqual({ kind: 'text', text: 'from A' })
    expect(rdp.take()).toEqual([['B', 'text', 'from A']])
    await changed() // the watcher sees Orkestro's own write
    expect(rdp.take()).toEqual([])
    // Later the same text copied on the Mac again goes to everyone.
    mac.copy({ kind: 'image', types: 'image/png' }, Buffer.from('png'))
    await changed()
    rdp.take()
    mac.copy({ kind: 'text', text: 'from A' })
    await changed()
    expect(rdp.take()).toEqual([
      ['A', 'text', 'from A'],
      ['B', 'text', 'from A']
    ])
  })

  it('puts a server image on the Mac as PNG and offers it to the other sessions', async () => {
    setup()
    await sync.remoteImage('A', 'dib', smallDib())
    expect(mac.clip.kind).toBe('image')
    expect(isPng(mac.png!)).toBe(true)
    expect(rdp.take()).toEqual([['B', 'image']])
    await changed() // own write: not offered back to A
    expect(rdp.take()).toEqual([])

    await sync.remoteImage('A', 'dib', Buffer.from('broken'))
    expect(events.at(-1)).toEqual({ sessionId: 'A', kind: 'error', message: 'image-unreadable' })
  })

  it('does not let a slow image overwrite newer text from the server', async () => {
    setup()
    const image = sync.remoteImage('A', 'dib', smallDib()) // converting…
    sync.fromRemote('A', 'newer')
    await image
    expect(mac.clip).toEqual({ kind: 'text', text: 'newer' })
  })

  it('offers a Mac image and serves it as PNG or DIB, in order', async () => {
    setup()
    const png = Buffer.from('\x89PNG\r\n\x1a\nrest', 'latin1')
    mac.copy({ kind: 'image', types: 'image/png' }, png)
    await changed()
    expect(rdp.take()).toEqual([
      ['A', 'image'],
      ['B', 'image']
    ])
    sync.imageRequest('B', 'dib')
    sync.imageRequest('B', 'png')
    await vi.waitFor(() => expect(rdp.sent).toHaveLength(2))
    const [dib, raw] = rdp.take()
    expect(dib![1]).toBe('imageData')
    const d = dib![2] as Buffer
    expect([d.readUInt32LE(0), d.readInt32LE(4), d.readInt32LE(8), d.readUInt16LE(14)]).toEqual([40, 2, 1, 24])
    expect(raw).toEqual(['B', 'imageData', png])

    // Too large for a DIB: refused, and the user is told.
    mac.bitmap = { width: 5000, height: 3000, bgra: Buffer.alloc(0) }
    sync.imageRequest('A', 'dib')
    await vi.waitFor(() => expect(rdp.sent).toHaveLength(1))
    expect(rdp.take()).toEqual([['A', 'imageData', null]])
    expect(events.at(-1)).toEqual({ sessionId: 'A', kind: 'error', message: 'image-too-large' })

    // The clipboard holds text by now: the request is refused quietly.
    mac.copy({ kind: 'text', text: 'x' })
    const before = events.length
    sync.imageRequest('A', 'png')
    await vi.waitFor(() => expect(rdp.sent.filter((s) => s[1] === 'imageData')).toHaveLength(1))
    expect(rdp.sent.find((s) => s[1] === 'imageData')).toEqual(['A', 'imageData', null])
    expect(events.length).toBe(before)
  })

  it('tells images apart by watcher changes, so a second screenshot is offered too', async () => {
    setup()
    mac.copy({ kind: 'image', types: 'image/png' }, Buffer.from('one'))
    await changed()
    mac.copy({ kind: 'image', types: 'image/png' }, Buffer.from('two'))
    await changed()
    expect(rdp.take().filter((s) => s[1] === 'image')).toHaveLength(4)
  })

  it('gives a copied password only to its session and takes it back', async () => {
    setup()
    sync.restrictSecret('pw', 'A')
    mac.copy({ kind: 'text', text: 'pw' })
    await changed()
    expect(rdp.take()).toEqual([['A', 'text', 'pw']])
    rdp.ready.add('C')
    await sync.sessionReady('C')
    expect(rdp.take()).toEqual([])
    sync.secretCleared('pw')
    expect(rdp.take()).toEqual([['A', 'text', '']])
  })

  it('gives a session that connects the current Mac clipboard', async () => {
    setup()
    mac.copy({ kind: 'image', types: 'image/png' }, Buffer.from('png'))
    rdp.ready.add('C')
    await sync.sessionReady('C')
    expect(rdp.take()).toEqual([['C', 'image']])
  })

  it('puts downloaded server files on the Mac and offers them to the other sessions', async () => {
    setup()
    const dir = join(temp, 'dl')
    mkdirSync(dir)
    writeFileSync(join(dir, 'a.txt'), 'a')
    sync.remoteFiles('A', '0\t1\ta.txt\n') // small: downloaded at once
    await sync.downloaded('A', dir)
    expect(mac.clip).toEqual({ kind: 'files', paths: [join(dir, 'a.txt')] })
    expect(rdp.take()).toEqual([['B', 'files', [join(dir, 'a.txt')]]])
    await changed()
    expect(rdp.take()).toEqual([])
  })

  it('does not download the same set again while it is still on the Mac clipboard', async () => {
    setup()
    const list = '0\t1\ta.txt\n'
    const dir = join(temp, 'again')
    mkdirSync(dir)
    writeFileSync(join(dir, 'a.txt'), 'a')
    sync.remoteFiles('A', list)
    await sync.downloaded('A', dir)
    await changed() // the watcher sees Orkestro's own write
    events = []
    sync.remoteFiles('A', list) // Windows announces it again when its tab is shown again
    expect(events).toEqual([])
    expect(rdp.downloads).toEqual(['A'])
    expect(rdp.dismissed).toEqual(['A'])
    // Something else copied on the Mac: the same set is downloaded again.
    mac.copy({ kind: 'text', text: 'x' })
    await changed()
    sync.remoteFiles('A', list)
    expect(rdp.downloads).toEqual(['A', 'A'])
  })

  it('shows a card for any files out of the box', async () => {
    setup()
    const dir = join(temp, 'any')
    mkdirSync(dir)
    writeFileSync(join(dir, 'a.txt'), 'a')
    sync.remoteFiles('A', '0\t1\ta.txt\n')
    await sync.downloaded('A', dir)
    expect(events.map((e) => e.kind)).toEqual(['progress', 'done'])
    events = []
    sync.progress('A', { direction: 'upload', index: 0, count: 1, done: 500, total: 500 })
    expect(events.map((e) => e.kind)).toEqual(['done'])
  })

  it('never shows a card when set so, except errors and sets waiting for Download', async () => {
    setup()
    prefs.card = 'never'
    sync.remoteFiles('A', `0\t${20 * 1024 * 1024}\tbig.bin\n`) // over 10 MB: asks
    expect(events.map((e) => e.kind)).toEqual(['offer'])
    events = []
    sync.progress('B', { direction: 'upload', index: 0, count: 1, done: 3 * 1024 * 1024, total: 3 * 1024 * 1024 })
    sync.failed('A', 'not-downloaded')
    expect(events.map((e) => e.kind)).toEqual(['error'])
  })

  it('downloads right away up to the chosen size, or always asks', () => {
    setup()
    prefs.autoDownloadMb = 1
    sync.remoteFiles('A', `0\t${2 * 1024 * 1024}\tb.bin\n`)
    expect(events.map((e) => e.kind)).toEqual(['offer'])
    expect(rdp.downloads).toEqual([])
    prefs.autoDownloadMb = 0
    events = []
    sync.remoteFiles('A', '0\t1\ta.txt\n')
    expect(events.map((e) => e.kind)).toEqual(['offer'])
    prefs.autoDownloadMb = 100
    events = []
    sync.remoteFiles('A', `0\t${50 * 1024 * 1024}\tc.bin\n`)
    expect(events.map((e) => e.kind)).toEqual(['progress'])
  })

  it('with "over 1 MB" shows no card for smaller files either way, but does for larger ones and for errors', async () => {
    setup()
    prefs.card = 'large'
    const dir = join(temp, 'small')
    mkdirSync(dir)
    writeFileSync(join(dir, 'a.txt'), 'a')
    sync.remoteFiles('A', '0\t1\ta.txt\n')
    sync.progress('A', { direction: 'download', index: 0, count: 1, done: 1, total: 1 })
    await sync.downloaded('A', dir)
    expect(mac.clip).toEqual({ kind: 'files', paths: [join(dir, 'a.txt')] })
    expect(events.map((e) => e.kind)).toEqual(['clear']) // an older card would no longer be true

    events = []
    const big = join(temp, 'big')
    mkdirSync(big)
    writeFileSync(join(big, 'b.bin'), 'b')
    sync.remoteFiles('A', `0\t${2 * 1024 * 1024}\tb.bin\n`) // 2 MB: still downloaded at once
    await sync.downloaded('A', big)
    expect(events.map((e) => e.kind)).toEqual(['progress', 'done'])

    events = []
    sync.remoteFiles('A', '0\t1\tc.txt\n')
    await sync.downloaded('A', join(temp, 'missing')) // nothing arrived
    expect(events.map((e) => e.kind)).toEqual(['clear', 'error'])

    events = []
    sync.progress('A', { direction: 'upload', index: 0, count: 1, done: 500, total: 500 })
    expect(events).toEqual([])
    sync.progress('B', { direction: 'upload', index: 0, count: 1, done: 3 * 1024 * 1024, total: 3 * 1024 * 1024 })
    expect(events.map((e) => [e.sessionId, e.kind])).toEqual([['B', 'done']])
  })

  it('polls when the watcher fails or misses a write', async () => {
    vi.useFakeTimers()
    setup()
    expect(watch!.started).toBe(true)
    sync.fromRemote('A', 'x') // the watcher never reports it
    await vi.advanceTimersByTimeAsync(3000)
    expect(watch!.stopped).toBe(true)
    rdp.take()
    mac.copy({ kind: 'text', text: 'polled' })
    await vi.advanceTimersByTimeAsync(1100)
    expect(rdp.take()).toEqual([
      ['A', 'text', 'polled'],
      ['B', 'text', 'polled']
    ])

    setup()
    const w = watch!
    w.onFail('exit 1')
    mac.copy({ kind: 'text', text: 'after failure' })
    await vi.advanceTimersByTimeAsync(1100)
    expect(rdp.take()).toContainEqual(['A', 'text', 'after failure'])
  })

  it('stops when the last session closes', async () => {
    setup()
    rdp.ready.clear()
    sync.sessionClosed('A')
    expect(watch!.stopped).toBe(true)
  })

  it('reports image errors without dropping a file offer', () => {
    setup()
    sync.failed('A', 'image-too-large')
    expect(events).toEqual([{ sessionId: 'A', kind: 'error', message: 'image-too-large' }])
  })
})
