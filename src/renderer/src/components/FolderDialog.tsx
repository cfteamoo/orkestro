import { useEffect, useState } from 'react'
import type { FolderNode, GfxMode } from '@shared/model'
import type { VpnService } from '@shared/vpn'
import { resolveGfx } from '@shared/rdp'
import { useStore } from '../store'
import { Modal, Card, Row, InheritedSelect } from './ui'
import { FolderIcon } from '../icons'
import { useIconColor } from '../theme'
import { GFX_OPTIONS } from './SettingsDialog'
import { VpnSelect } from './ConnectionDialog'

/** Folder properties: graphics mode for RDP connections below it, and the folder's VPN. */
export function FolderDialog({ node }: { node: FolderNode }) {
  const nodes = useStore((s) => s.nodes)
  const settings = useStore((s) => s.settings)
  const iconColor = useIconColor()
  const [draft, setDraft] = useState<FolderNode>(node)
  const [vpns, setVpns] = useState<VpnService[] | null>(null)

  useEffect(() => {
    void window.orkestro.vpn.list().then(setVpns).catch(() => setVpns([]))
  }, [])

  const close = () => useStore.getState().openEditor(null)
  const save = () => {
    useStore.getState().updateNode({ ...draft, name: draft.name.trim() || node.name })
    close()
  }

  const inheritedGfx = draft.parentId ? resolveGfx(nodes, draft.parentId, settings).value : settings.rdpGfx
  const gfxLabel = GFX_OPTIONS.find((o) => o.value === inheritedGfx)?.label ?? inheritedGfx

  return (
    <Modal width={560} height={420} onClose={close}>
      <div className="flex items-center gap-3 px-5 pb-3 pt-4">
        <FolderIcon size={28} color={iconColor} />
        <div className="truncate text-[15px] font-semibold">{draft.name}</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1">
        <Card>
          <Row label="Имя">
            <input autoFocus className="mac-field w-[280px]" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Row>
        </Card>
        <Card title="RDP" hint="Для подключений внутри папки и во вложенных папках, если у них не задано своё.">
          <Row label="Режим графики">
            <InheritedSelect<GfxMode>
              value={draft.gfx ?? 'default'}
              inheritedLabel={gfxLabel}
              onChange={(gfx) => setDraft({ ...draft, gfx })}
              options={GFX_OPTIONS}
            />
          </Row>
        </Card>
        <Card title="VPN" hint="Подключения в этой папке сначала поднимают этот VPN и ждут соединения. Подключение может обойтись без VPN или выбрать другой.">
          <Row label="Служба VPN" hint={vpns && vpns.length === 0 ? 'В Системных настройках нет VPN' : undefined}>
            <VpnSelect services={vpns} value={draft.vpn ?? ''} emptyLabel="Без VPN" onChange={(v) => setDraft({ ...draft, vpn: v || undefined })} />
          </Row>
        </Card>
      </div>
      <div className="flex justify-end gap-2 px-5 py-4">
        <button className="mac-button" onClick={close}>
          Отмена
        </button>
        <button className="mac-button primary" onClick={save}>
          Сохранить
        </button>
      </div>
    </Modal>
  )
}
