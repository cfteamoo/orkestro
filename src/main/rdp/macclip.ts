// The Mac clipboard through Electron's clipboard API. Since Electron 44 it is asynchronous and
// modeled on the W3C Clipboard API: read() gives one ClipboardItem listing the MIME types on the
// pasteboard, write() takes ClipboardItems.
// - Files copied in Finder are text/uri-list (Electron turns the pasteboard's file URLs into
//   it); the older NSFilenamesPboardType plist is read too, for apps that only write that.
// - Images are image/png (Electron converts TIFF and other image types to PNG when reading).

import { clipboard, ClipboardItem, nativeImage } from 'electron'
import { parseFilenamesPlist, parseUriList, toUriList } from '@shared/clipfiles'

const TEXT = 'text/plain'
const URI_LIST = 'text/uri-list'
const PNG = 'image/png'
const FILENAMES = 'electron application/osclipboard;format="NSFilenamesPboardType"'

/** What the Mac clipboard holds, in the order it is offered: files, then text, then an image. */
export type MacClip =
  { kind: 'files'; paths: string[] } | { kind: 'text'; text: string } | { kind: 'image'; types: string } | { kind: 'empty' }

/** Decoded image: premultiplied BGRA rows, as Chromium keeps pixels. */
export interface Bitmap {
  width: number
  height: number
  bgra: Buffer
}

export interface MacClipboard {
  read(): Promise<MacClip>
  /** The clipboard image as PNG, or null when there is none. */
  readPng(): Promise<Buffer | null>
  writeText(text: string): Promise<void>
  writeFiles(paths: string[]): Promise<void>
  writePng(png: Buffer): Promise<void>
  decodePng(png: Buffer): Bitmap | null
}

async function bytes(item: Electron.ClipboardItem, type: string): Promise<Buffer> {
  const blob = (await item.getType(type)) as Blob
  return Buffer.from(await blob.arrayBuffer())
}

async function readFiles(item: Electron.ClipboardItem): Promise<string[]> {
  try {
    if (item.types.includes(URI_LIST)) {
      const paths = parseUriList((await bytes(item, URI_LIST)).toString('utf8'))
      if (paths.length) return paths
    }
    if (item.types.includes(FILENAMES)) return parseFilenamesPlist((await bytes(item, FILENAMES)).toString('utf8'))
  } catch {
    /* the clipboard changed while it was read */
  }
  return []
}

export const macClipboard: MacClipboard = {
  async read() {
    const [item] = await clipboard.read()
    if (!item) return { kind: 'empty' }
    const types = item.types
    const paths = await readFiles(item)
    if (paths.length) return { kind: 'files', paths }
    if (types.includes(TEXT)) {
      const text = await clipboard.readText()
      if (text) return { kind: 'text', text }
    }
    if (types.includes(PNG)) return { kind: 'image', types: types.join('\n') }
    return { kind: 'empty' }
  },

  async readPng() {
    const [item] = await clipboard.read()
    if (!item?.types.includes(PNG)) return null
    const png = await bytes(item, PNG)
    return png.length ? png : null
  },

  writeText: (text) => clipboard.writeText(text),

  writeFiles: (paths) => clipboard.write([new ClipboardItem({ [URI_LIST]: toUriList(paths) })]),

  writePng: (png) => clipboard.write([new ClipboardItem({ [PNG]: new Blob([new Uint8Array(png)], { type: PNG }) })]),

  decodePng(png) {
    const img = nativeImage.createFromBuffer(png)
    if (img.isEmpty()) return null
    const { width, height } = img.getSize()
    return { width, height, bgra: img.toBitmap() }
  }
}
