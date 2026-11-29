// File tab sessions (SFTP and FTP): browsing, folder-aware transfers, open and edit in a local app.
// Transfers of a session run one after another; progress goes to the renderer as events.

import { promises as fs, watch, type FSWatcher } from 'node:fs'
import { join, basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Backend } from './backends'
import type { RemoteEntry } from '@shared/files'
import { joinPath, isDirLike, freeName } from '@shared/files'
import type { FilesTransferEvent, FilesResult } from '@shared/ipc'

interface Item {
  remote: string
  local: string
  size: number
}

interface Job {
  id: string
  run: () => Promise<void>
  cancel: () => void
}

interface Session {
  backend: Backend
  queue: Job[]
  running: Set<Job>
  watchers: FSWatcher[]
  tmp: string
}

export interface FilesHooks {
  transfer(e: FilesTransferEvent): void
  lost(sessionId: string, message?: string): void
  /** Open a local file: in the default app, or in the default text editor for editing. */
  openLocal(path: string, edit: boolean): Promise<string | null>
  /** How many transfers of a session may run at the same time. */
  parallel(): number
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export class FilesManager {
  private sessions = new Map<string, Session>()

  constructor(
    private hooks: FilesHooks,
    private tmpRoot: string
  ) {}

  add(sessionId: string, backend: Backend): void {
    this.close(sessionId)
    const tmp = join(this.tmpRoot, sessionId)
    this.sessions.set(sessionId, { backend, queue: [], running: new Set(), watchers: [], tmp })
    backend.onLost((m) => {
      if (this.sessions.get(sessionId)?.backend === backend) this.hooks.lost(sessionId, m)
    })
  }

  get count(): number {
    return this.sessions.size
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId)
  }

  private get(sessionId: string): Session {
    const s = this.sessions.get(sessionId)
    if (!s) throw new Error('session closed')
    return s
  }

  private async call<T>(sessionId: string, fn: (b: Backend) => Promise<T>): Promise<FilesResult<T>> {
    try {
      return { ok: true, value: await fn(this.get(sessionId).backend) }
    } catch (e) {
      return { ok: false, error: errText(e) }
    }
  }

  home = (id: string) => this.call(id, (b) => b.home())
  list = (id: string, path: string) => this.call(id, (b) => b.list(path))
  mkdir = (id: string, path: string) => this.call(id, (b) => b.mkdir(path))
  rename = (id: string, from: string, to: string) => this.call(id, (b) => b.rename(from, to))
  chmod = (id: string, path: string, mode: number) => this.call(id, (b) => b.chmod(path, mode))

  /** Delete files and folders (folders with everything inside). */
  remove(id: string, paths: { path: string; dir: boolean }[]): Promise<FilesResult<void>> {
    return this.call(id, async (b) => {
      const rm = async (path: string, dir: boolean): Promise<void> => {
        if (dir) for (const e of await b.list(path)) await rm(joinPath(path, e.name), e.type === 'dir')
        await b.remove(path, dir)
      }
      for (const p of paths) await rm(p.path, p.dir)
    })
  }

  // ─── transfers ─────────────────────────────────────────────────────────────

  private enqueue(sessionId: string, job: Job): void {
    const s = this.get(sessionId)
    s.queue.push(job)
    this.pump(sessionId)
  }

  private pump(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    const limit = Math.min(4, Math.max(1, this.hooks.parallel()))
    while (s.running.size < limit) {
      const job = s.queue.shift()
      if (!job) return
      s.running.add(job)
      void job.run().finally(() => {
        s.running.delete(job)
        if (this.sessions.get(sessionId) === s) this.pump(sessionId)
      })
    }
  }

  /** Names among `names` that already exist in the remote folder. */
  async existing(sessionId: string, names: string[], remoteDir: string): Promise<string[]> {
    const there = new Set((await this.get(sessionId).backend.list(remoteDir)).map((e) => e.name))
    return names.filter((n) => there.has(n))
  }

  cancel(sessionId: string, transferId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    const running = [...s.running].find((j) => j.id === transferId)
    if (running) return running.cancel()
    const i = s.queue.findIndex((j) => j.id === transferId)
    if (i >= 0) {
      const [job] = s.queue.splice(i, 1)
      job!.cancel()
    }
  }

  /**
   * One transfer row: a file or a whole folder. `plan` lists the files (creating folders on the
   * way); then they are copied one by one with combined progress.
   */
  private transfer(
    sessionId: string,
    base: Omit<FilesTransferEvent, 'id' | 'sessionId' | 'done' | 'total' | 'state'>,
    plan: (b: Backend) => Promise<Item[]>,
    copy: (b: Backend, it: Item, onBytes: (n: number) => void) => ReturnType<Backend['download']>,
    /** Called once at the end: no argument on success, the error text otherwise. */
    after?: (error?: string) => void
  ): string {
    const id = randomUUID()
    let canceled = false
    let cancelCurrent: (() => void) | null = null
    let done = 0
    let total = 0
    let last = 0
    const emit = (state: FilesTransferEvent['state'], error?: string) =>
      this.hooks.transfer({ ...base, sessionId, id, done, total, state, error })
    emit('queued')
    this.enqueue(sessionId, {
      id,
      cancel: () => {
        canceled = true
        if (cancelCurrent) return cancelCurrent()
        emit('canceled')
        after?.('canceled')
      },
      run: async () => {
        if (canceled) return
        const b = this.sessions.get(sessionId)?.backend
        if (!b) return after?.('session closed')
        const started = Date.now()
        try {
          const items = await plan(b)
          total = items.reduce((n, it) => n + it.size, 0)
          emit('running')
          for (const it of items) {
            if (canceled) throw new Error('canceled')
            const before = done
            const t = copy(b, it, (n) => {
              done = before + n
              const now = Date.now()
              if (now - last > 200) {
                last = now
                this.hooks.transfer({ ...base, sessionId, id, done, total, state: 'running', startedAt: started })
              }
            })
            cancelCurrent = t.cancel
            await t.done
            cancelCurrent = null
            done = before + it.size
          }
          emit('done')
          after?.()
        } catch (e) {
          emit(canceled ? 'canceled' : 'error', canceled ? undefined : errText(e))
          after?.(canceled ? 'canceled' : errText(e))
        }
      }
    })
    return id
  }

  /** Download files/folders into a local folder (names that exist get " (2)"). */
  download(sessionId: string, entries: { path: string; entry: RemoteEntry }[], destDir: string): void {
    for (const { path, entry } of entries) {
      const base: Omit<FilesTransferEvent, 'id' | 'sessionId' | 'done' | 'total' | 'state'> = {
        dir: 'down',
        name: entry.name,
        target: destDir
      }
      this.transfer(
        sessionId,
        base,
        async (b) => {
          const local = join(destDir, await freeLocal(destDir, entry.name))
          base.local = local
          const items: Item[] = []
          const walk = async (remote: string, localPath: string, e: RemoteEntry) => {
            if (isDirLike(e)) {
              await fs.mkdir(localPath, { recursive: true })
              for (const c of await b.list(remote))
                await walk(joinPath(remote, c.name), join(localPath, safeLocalName(c.name)), c)
            } else items.push({ remote, local: localPath, size: e.size })
          }
          await walk(path, local, entry)
          return items
        },
        (b, it, onBytes) => b.download(it.remote, it.local, onBytes)
      )
    }
  }

  /** Upload local files/folders into a remote folder (existing files are replaced). */
  upload(sessionId: string, localPaths: string[], remoteDir: string, onDone?: (error?: string) => void): void {
    for (const lp of localPaths) {
      this.transfer(
        sessionId,
        { dir: 'up', name: basename(lp), target: remoteDir },
        async (b) => {
          const items: Item[] = []
          const walk = async (local: string, remote: string) => {
            const st = await fs.stat(local)
            if (st.isDirectory()) {
              if ((await b.stat(remote)) !== 'dir') await b.mkdir(remote)
              for (const n of await fs.readdir(local)) await walk(join(local, n), joinPath(remote, n))
            } else items.push({ local, remote, size: st.size })
          }
          await walk(lp, joinPath(remoteDir, basename(lp)))
          return items
        },
        (b, it, onBytes) => b.upload(it.local, it.remote, onBytes),
        onDone
      )
    }
  }

  /**
   * Download to a temporary folder and open it. For editing, every save in the editor uploads
   * the file back (until the tab is closed).
   */
  async openRemote(sessionId: string, remote: string, entry: RemoteEntry, edit: boolean): Promise<FilesResult<void>> {
    const s = this.sessions.get(sessionId)
    if (!s) return { ok: false, error: 'session closed' }
    const dir = join(s.tmp, randomUUID())
    await fs.mkdir(dir, { recursive: true })
    const local = join(dir, safeLocalName(entry.name))
    return new Promise((resolve) => {
      this.transfer(
        sessionId,
        { dir: 'down', name: entry.name, target: '', purpose: edit ? 'edit' : 'open' },
        async () => [{ remote, local, size: entry.size }],
        (b, it, onBytes) => b.download(it.remote, it.local, onBytes),
        (failed) => {
          if (failed) return resolve({ ok: false, error: failed })
          void this.hooks.openLocal(local, edit).then((err) => {
            if (err) return resolve({ ok: false, error: err })
            if (edit) this.watchEdits(sessionId, local, remote, entry.name)
            resolve({ ok: true, value: undefined })
          })
        }
      )
    })
  }

  private watchEdits(sessionId: string, local: string, remote: string, name: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    let lastMtime = 0
    let timer: NodeJS.Timeout | null = null
    void fs.stat(local).then((st) => (lastMtime = st.mtimeMs))
    // Watch the folder: many editors save by replacing the file.
    const w = watch(join(local, '..'), (_ev, file) => {
      if (file && file.toString() !== basename(local)) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(async () => {
        try {
          const st = await fs.stat(local)
          if (st.mtimeMs === lastMtime) return
          lastMtime = st.mtimeMs
          if (!this.sessions.has(sessionId)) return
          this.transfer(
            sessionId,
            { dir: 'up', name, target: remote, purpose: 'edit' },
            async () => [{ local, remote, size: st.size }],
            (b, it, onBytes) => b.upload(it.local, it.remote, onBytes)
          )
        } catch {
          /* file gone (editor's temp swap) — the next event will catch the new one */
        }
      }, 600)
    })
    s.watchers.push(w)
  }

  close(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    this.sessions.delete(sessionId)
    for (const j of s.running) j.cancel()
    for (const j of s.queue) j.cancel()
    for (const w of s.watchers) w.close()
    s.backend.close()
    void fs.rm(s.tmp, { recursive: true, force: true })
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }
}

/** Remote names can't contain '/', but keep local paths safe anyway (and Windows-friendly). */
function safeLocalName(name: string): string {
  const n = name.replace(/[/\\:*?"<>|\0]/g, '_')
  return n === '.' || n === '..' || !n ? '_' : n
}

async function freeLocal(dir: string, name: string): Promise<string> {
  const existing = new Set(await fs.readdir(dir).catch(() => [] as string[]))
  return freeName(safeLocalName(name), (n) => existing.has(n))
}
