import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Log, formatEntry } from './log'

describe('program log', () => {
  it('one line per entry, errors with their message', () => {
    const line = formatEntry('ERROR', ['rdp failed', new Error('boom')], new Date(2026, 10, 30, 4, 5, 6, 7))
    expect(line.startsWith('2026-11-30 04:05:06.007 ERROR rdp failed boom')).toBe(true)
  })

  it('writes entries made before init, in order', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orklog-'))
    const l = new Log()
    l.info('first')
    await l.init(dir)
    l.warn('second')
    await l.flush()
    const text = readFileSync(join(dir, 'orkestro-classic.log'), 'utf8')
    expect(text.indexOf('first')).toBeLessThan(text.indexOf('second'))
  })

  it('rotates at 5 MB and keeps three files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orklog-'))
    writeFileSync(join(dir, 'orkestro-classic.log'), 'x'.repeat(5 * 1024 * 1024 - 10))
    writeFileSync(join(dir, 'orkestro-classic.1.log'), 'old1')
    writeFileSync(join(dir, 'orkestro-classic.2.log'), 'old2')
    const l = new Log()
    await l.init(dir)
    l.info('after the limit')
    await l.flush()
    expect(readdirSync(dir).sort()).toEqual(['orkestro-classic.1.log', 'orkestro-classic.2.log', 'orkestro-classic.log'])
    expect(readFileSync(join(dir, 'orkestro-classic.log'), 'utf8')).toContain('after the limit')
    expect(readFileSync(join(dir, 'orkestro-classic.2.log'), 'utf8')).toBe('old1')
  })
})
