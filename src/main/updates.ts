// Update check: the latest release in this repository's GitHub Releases. The macOS app looks at
// the latest release (v1.N); Orkestro for Windows at its own pre-releases (win-v0.N).
// Version comparison is a pure function for tests.

import type { UpdateInfo } from '@shared/ipc'
import { REPO_OWNER, REPO_NAME, REPO_URL } from '@shared/ipc'
import { T } from './i18n'

/** Parse "v1.10" / "win-v0.2" / "1.2.0" into numbers. */
export function parseVersion(v: string): number[] {
  return v
    .trim()
    .replace(/^(win-)?v/i, '')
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

interface ReleaseAsset {
  name?: string
  browser_download_url?: string
}

/** Direct link to the release's .dmg (the Apple Silicon one if there are several). */
export function pickDmg(assets: ReleaseAsset[] | undefined): string | undefined {
  const dmgs = (assets ?? []).filter((a) => a.name?.toLowerCase().endsWith('.dmg') && a.browser_download_url)
  const best = dmgs.find((a) => /arm64|aarch64|apple/i.test(a.name!)) ?? dmgs[0]
  return best?.browser_download_url
}

interface Release {
  tag_name?: string
  html_url?: string
  draft?: boolean
  assets?: ReleaseAsset[]
}

/** The newest Orkestro for Windows release (tag win-v0.N) among the repository's releases. */
export function pickWindowsRelease(list: Release[]): Release | undefined {
  return list
    .filter((r) => !r.draft && /^win-v\d/i.test(r.tag_name ?? ''))
    .sort((a, b) => compareVersions(b.tag_name!, a.tag_name!))[0]
}

/** Direct link to the release's Windows installer. */
export function pickExe(assets: ReleaseAsset[] | undefined): string | undefined {
  return (assets ?? []).find((a) => a.name?.toLowerCase().endsWith('.exe') && a.browser_download_url)?.browser_download_url
}

export async function checkForUpdates(current: string, windows = process.platform === 'win32'): Promise<UpdateInfo> {
  if (windows) return checkWindows(current)
  const api = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`
  try {
    const res = await fetch(api, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Orkestro Classic' }
    })
    if (res.status === 404) {
      return {
        ok: false,
        current,
        error: T().updates.noReleases,
        url: `${REPO_URL}/releases`
      }
    }
    if (!res.ok) return { ok: false, current, error: T().updates.githubStatus(res.status) }
    const data = (await res.json()) as { tag_name?: string; html_url?: string; assets?: ReleaseAsset[] }
    const latest = data.tag_name ?? ''
    return {
      ok: true,
      current,
      latest: displayVersion(latest),
      newer: compareVersions(latest, current) > 0,
      url: data.html_url ?? `${REPO_URL}/releases`,
      download: pickDmg(data.assets)
    }
  } catch (e) {
    return { ok: false, current, error: T().updates.noConnection((e as Error).message) }
  }
}

async function checkWindows(current: string): Promise<UpdateInfo> {
  const api = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=50`
  try {
    const res = await fetch(api, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Orkestro Classic' } })
    if (!res.ok) return { ok: false, current, error: T().updates.githubStatus(res.status) }
    const r = pickWindowsRelease((await res.json()) as Release[])
    if (!r) return { ok: false, current, error: T().updates.noReleases, url: `${REPO_URL}/releases` }
    return {
      ok: true,
      current,
      latest: displayVersion(r.tag_name!),
      newer: compareVersions(r.tag_name!, current) > 0,
      url: r.html_url ?? `${REPO_URL}/releases`,
      download: pickExe(r.assets)
    }
  } catch (e) {
    return { ok: false, current, error: T().updates.noConnection((e as Error).message) }
  }
}
