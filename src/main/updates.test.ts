import { describe, it, expect } from 'vitest'
import { compareVersions, displayVersion } from './updates'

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
