// Interface language in the main process (menu, dialogs, error messages).
// The language is a vault setting; it is also remembered in userData so that messages shown
// before the vault is open (e.g. unlock errors) use it too.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strings, type Lang, type Strings } from '@shared/i18n'

// No electron import here: this module is also loaded by unit tests.
let lang: Lang = 'en'
let file: string | null = null

/** Language remembered from the last run (userDataDir: app.getPath('userData')). */
export function loadLang(userDataDir: string): void {
  file = join(userDataDir, 'language')
  try {
    lang = readFileSync(file, 'utf8').trim() === 'ru' ? 'ru' : 'en'
  } catch {
    lang = 'en'
  }
}

/** Returns true when the language changed. */
export function setLang(next: Lang | undefined): boolean {
  const l: Lang = next === 'ru' ? 'ru' : 'en'
  if (l === lang) return false
  lang = l
  try {
    if (file) writeFileSync(file, lang)
  } catch {
    /* not critical */
  }
  return true
}

export function T(): Strings {
  return strings(lang)
}
