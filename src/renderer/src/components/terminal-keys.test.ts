import { describe, expect, it } from 'vitest'
import { ctrlSequence } from './terminal-keys'

describe('⌘ → Ctrl in the terminal', () => {
  it('letters and the usual punctuation become control characters', () => {
    expect(ctrlSequence('KeyC')).toBe('\x03')
    expect(ctrlSequence('KeyA')).toBe('\x01')
    expect(ctrlSequence('KeyZ')).toBe('\x1a')
    expect(ctrlSequence('BracketLeft')).toBe('\x1b')
    expect(ctrlSequence('Space')).toBe('\x00')
  })

  it('arrows move by word as Ctrl+arrow does; other keys send nothing', () => {
    expect(ctrlSequence('ArrowLeft')).toBe('\x1b[1;5D')
    expect(ctrlSequence('ArrowRight')).toBe('\x1b[1;5C')
    expect(ctrlSequence('Digit1')).toBeNull()
    expect(ctrlSequence('F5')).toBeNull()
  })
})
