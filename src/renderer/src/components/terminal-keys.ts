// Keys for the SSH terminal's "⌘ → Ctrl" mode (Settings → SSH → Keyboard).

/** What Ctrl + this key sends (⌘ → Ctrl mode); null = nothing. */
export function ctrlSequence(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return String.fromCharCode(code.charCodeAt(3) - 64)
  switch (code) {
    case 'BracketLeft':
      return '\x1b'
    case 'Backslash':
      return '\x1c'
    case 'BracketRight':
      return '\x1d'
    case 'Digit6':
      return '\x1e'
    case 'Slash':
      return '\x1f'
    case 'Space':
    case 'Digit2':
      return '\x00'
    case 'Backspace':
      return '\x08'
    case 'ArrowUp':
      return '\x1b[1;5A'
    case 'ArrowDown':
      return '\x1b[1;5B'
    case 'ArrowRight':
      return '\x1b[1;5C'
    case 'ArrowLeft':
      return '\x1b[1;5D'
    case 'Home':
      return '\x1b[1;5H'
    case 'End':
      return '\x1b[1;5F'
    default:
      return null
  }
}
