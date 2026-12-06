// Orkestro Classic for Windows: the ☰ menu is drawn by the window (like the context menus), from
// the app menu the main process builds. These are the items as the window gets them.

export type AppMenuEntry =
  | 'separator'
  | {
      /** Path in the menu, e.g. "3.1": what the window sends back when the item is chosen. */
      id: string
      label: string
      /** As shown at the right, e.g. "Ctrl+Shift+N". */
      shortcut?: string
      enabled: boolean
      submenu?: AppMenuEntry[]
    }

/** An Electron accelerator as Windows shows it: CmdOrCtrl → Ctrl, Plus → +. */
export function formatAccelerator(acc: string | undefined | null): string | undefined {
  if (!acc) return undefined
  return acc
    .split('+')
    .map((k) => (/^(CmdOrCtrl|CommandOrControl|Ctrl|Control)$/i.test(k) ? 'Ctrl' : k === 'Plus' ? '+' : k))
    .join('+')
}
