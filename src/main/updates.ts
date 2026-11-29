// Update check: the latest release in this repository's GitHub Releases.
// Version comparison is a pure function for tests.

import type { UpdateInfo } from '@shared/ipc'
import { REPO_OWNER, REPO_NAME, REPO_URL } from '@shared/ipc'

/** Parse "v1.10" / "1.2.0" into numbers. */
export function parseVersion(v: string): number[] {
  return v
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((p) => Number.parseInt(p, 10))
    .map((n) => (Number.isFinite(n) ? n : 0))
}

/** > 0 if a is newer than b. 1.10 is newer than 1.9. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Display version: "1.0.0" → "1.0", "1.10.0" → "1.10". */
export function displayVersion(v: string): string {
  const [maj = 0, min = 0, patch = 0] = parseVersion(v)
  return patch ? `${maj}.${min}.${patch}` : `${maj}.${min}`
}

export async function checkForUpdates(current: string): Promise<UpdateInfo> {
  const api = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`
  try {
    const res = await fetch(api, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Orkestro' }
    })
    if (res.status === 404) {
      return {
        ok: false,
        current,
        error: 'Релизы не найдены (репозиторий приватный или релизов ещё нет).',
        url: `${REPO_URL}/releases`
      }
    }
    if (!res.ok) return { ok: false, current, error: `GitHub ответил ${res.status}` }
    const data = (await res.json()) as { tag_name?: string; html_url?: string }
    const latest = data.tag_name ?? ''
    return {
      ok: true,
      current,
      latest: displayVersion(latest),
      newer: compareVersions(latest, current) > 0,
      url: data.html_url ?? `${REPO_URL}/releases`
    }
  } catch (e) {
    return { ok: false, current, error: `Нет связи с GitHub: ${(e as Error).message}` }
  }
}
