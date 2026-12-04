import { describe, it, expect } from 'vitest'
import { compareVersions, displayVersion, pickDmg, pickWindowsRelease, pickExe } from './updates'

describe('versions', () => {
  it('1.10 is newer than 1.9', () => {
    expect(compareVersions('v1.10', '1.9.0')).toBeGreaterThan(0)
  })
  it('equal', () => {
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
  })
  it('older', () => {
    expect(compareVersions('1.1', '1.2')).toBeLessThan(0)
  })
  it('display', () => {
    expect(displayVersion('1.0.0')).toBe('1.0')
    expect(displayVersion('v1.10.0')).toBe('1.10')
  })
})

describe('download link', () => {
  const url = (n: string) => `https://github.com/o/r/releases/download/v1.16/${n}`
  it('takes the .dmg, preferring Apple Silicon', () => {
    const assets = [
      { name: 'latest-mac.yml', browser_download_url: url('latest-mac.yml') },
      { name: 'Orkestro-1.16.0.dmg', browser_download_url: url('Orkestro-1.16.0.dmg') },
      { name: 'Orkestro-1.16.0-arm64.dmg', browser_download_url: url('Orkestro-1.16.0-arm64.dmg') }
    ]
    expect(pickDmg(assets)).toBe(url('Orkestro-1.16.0-arm64.dmg'))
    expect(pickDmg(assets.slice(0, 2))).toBe(url('Orkestro-1.16.0.dmg'))
  })
  it('nothing when the release has no .dmg yet', () => {
    expect(pickDmg([])).toBeUndefined()
    expect(pickDmg(undefined)).toBeUndefined()
  })
})

describe('Orkestro for Windows', () => {
  it('takes the newest win-v release and ignores the macOS ones', () => {
    const list = [
      { tag_name: 'v1.26', html_url: 'm' },
      { tag_name: 'win-v0.9', html_url: 'a' },
      { tag_name: 'win-v0.10', html_url: 'b' },
      { tag_name: 'win-v0.11', html_url: 'c', draft: true }
    ]
    expect(pickWindowsRelease(list)?.html_url).toBe('b')
    expect(pickWindowsRelease([{ tag_name: 'v1.26' }])).toBeUndefined()
  })
  it('links the installer', () => {
    expect(pickExe([{ name: 'a.blockmap', browser_download_url: 'x' }, { name: 'Orkestro-Setup-0.1.0-x64.exe', browser_download_url: 'y' }])).toBe('y')
  })
})
