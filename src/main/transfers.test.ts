import { describe, expect, it } from 'vitest'
import type { FilesTransferEvent } from '@shared/ipc'
import { TransferWatch } from './transfers'

function make(focused = false) {
  const dock: number[] = []
  const notes: string[] = []
  const prefs = { notifyDownloads: true, dockProgress: true }
  const w = new TransferWatch({
    progress: (f) => dock.push(f),
    notify: (b) => notes.push(b),
    focused: () => focused,
    prefs: () => prefs,
    files: (n) => `${n} files`
  })
  return { w, dock, notes, prefs }
}

const job = (id: string, state: FilesTransferEvent['state'], done = 0, extra: Partial<FilesTransferEvent> = {}) =>
  ({ sessionId: 'S', id, dir: 'down', name: `${id}.txt`, target: '/tmp', done, total: 100, state, ...extra }) as FilesTransferEvent

describe('TransferWatch', () => {
  it('shows RDP progress on the Dock and notifies when the download finishes in the background', () => {
    const { w, dock, notes } = make()
    w.rdp({ sessionId: 'A', kind: 'progress', direction: 'download', label: 'a.zip', done: 50, total: 200 })
    w.rdp({ sessionId: 'A', kind: 'done', direction: 'download', label: 'a.zip', done: 200, total: 200 })
    expect(dock).toEqual([0.25, -1])
    expect(notes).toEqual(['a.zip'])
  })

  it('no notification while Orkestro is in front, nor for uploads', () => {
    const { w, notes } = make(true)
    w.rdp({ sessionId: 'A', kind: 'done', direction: 'download', label: 'a.zip', done: 1, total: 1 })
    const b = make()
    b.w.rdp({ sessionId: 'A', kind: 'done', direction: 'upload', label: 'b.zip', done: 1, total: 1 })
    expect([...notes, ...b.notes]).toEqual([])
  })

  it('a file tab notifies once, when its last download is done', () => {
    const { w, dock, notes } = make()
    w.files(job('a', 'queued'))
    w.files(job('b', 'queued'))
    w.files(job('a', 'running', 100))
    w.files(job('a', 'done', 100))
    expect(notes).toEqual([])
    w.files(job('b', 'done', 100))
    expect(notes).toEqual(['2 files'])
    expect(dock.at(-1)).toBe(-1)
  })

  it('files opened in an app give no notification', () => {
    const { w, notes } = make()
    w.files(job('a', 'done', 100, { purpose: 'open' }))
    expect(notes).toEqual([])
  })

  it('follows the settings and forgets closed sessions', () => {
    const { w, dock, notes, prefs } = make()
    prefs.dockProgress = false
    prefs.notifyDownloads = false
    w.files(job('a', 'running', 10))
    w.files(job('a', 'done', 100))
    expect(dock).toEqual([])
    expect(notes).toEqual([])
    prefs.dockProgress = true
    w.files(job('c', 'running', 10))
    expect(dock).toEqual([0.1])
    w.end('S')
    expect(dock).toEqual([0.1, -1])
  })
})
