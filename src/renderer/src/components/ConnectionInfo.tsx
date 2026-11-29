import { useStore } from '../store'
import { Modal } from './ui'
import { rdpMetrics } from './RdpView'
import { resolveGfx } from '@shared/rdp'

const GFX_LABEL: Record<string, string> = {
  auto: 'Auto (GFX + H.264)',
  noh264: 'Без H.264 (GFX + RemoteFX)',
  classic: 'Classic (без GFX)'
}

function parseInfo(text: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of (text ?? '').split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1)
  }
  return out
}

const onOff = (v: string | undefined) => (v === '1' ? 'вкл' : v === '0' ? 'выкл' : '—')

/** What was actually negotiated for an RDP session, with a Copy button (for diagnosing). */
export function ConnectionInfoDialog() {
  const tabId = useStore((s) => s.infoTabId)
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.infoTabId))
  const nodes = useStore((s) => s.nodes)
  const settings = useStore((s) => s.settings)
  if (!tabId || !tab) return null

  const node = nodes.find((n) => n.id === tab.nodeId)
  const info = parseInfo(tab.info)
  const m = rdpMetrics.get(tab.id)
  const gfx = node ? resolveGfx(nodes, node.id, settings) : null
  const scale = m && m.remoteW ? m.viewW / m.remoteW : 0
  const connType = info.connectionType === '6' ? 'LAN' : info.connectionType === '7' ? 'Auto-detect' : info.connectionType ?? '—'

  const rows: [string, string][] = [
    ['Сервер', node && node.kind !== 'folder' ? `${node.host}:${node.port}` : '—'],
    ['Экран сервера', info.desktop ?? (m ? `${m.remoteW}×${m.remoteH}` : '—')],
    ['Окно (CSS px)', m ? `${m.viewW}×${m.viewH}` : '—'],
    ['Масштаб', m ? `${m.pixelExact ? '1:1 (пиксель в пиксель)' : `${(scale * 100).toFixed(0)}% (вписано)`}` : '—'],
    ['DPI', m ? `${Math.round(m.dpr * 96)} (Retina ×${m.dpr})` : '—'],
    ['High DPI', m ? (m.highDpi ? `вкл, масштаб Windows ${m.desktopScale}%` : 'выкл') : '—'],
    ['Масштаб на сервере (отправлено)', info.desktopScale ? `${info.desktopScale}% / device ${info.deviceScale}%` : '—'],
    ['Режим графики', gfx ? `${GFX_LABEL[gfx.value]}${gfx.source === 'global' ? ' — по умолчанию' : gfx.source === 'folder' ? ' — от папки' : ''}` : '—'],
    ['Графический конвейер', info.graphicsPipeline ?? '—'],
    ['H.264 предложен', onOff(info.h264Offered)],
    ['RemoteFX', onOff(info.remoteFx)],
    ['Тип подключения', `${connType}${info.retriedWithAutodetect === '1' ? ' (повтор с auto-detect)' : ''}`],
    ['Bandwidth auto-detect', onOff(info.networkAutoDetect)],
    ['Флаги производительности (отправлено)', info.performanceFlags ?? '—'],
    ['  Сглаживание шрифтов', onOff(info.fontSmoothing)],
    ['  Композиция', onOff(info.desktopComposition)],
    ['  Визуальные стили', onOff(info.visualStyles)],
    ['  Фон рабочего стола', onOff(info.wallpaper)],
    ['  Анимация меню', onOff(info.menuAnimations)],
    ['  Окно при перетаскивании', onOff(info.fullWindowDrag)],
    ['Глубина цвета', info.colorDepth ? `${info.colorDepth} бит` : '—']
  ]
  const text = rows.map(([k, v]) => `${k.trim()}: ${v}`).join('\n')

  return (
    <Modal width={520} onClose={() => useStore.getState().setInfoTab(null)}>
      <div className="px-6 pb-4 pt-5">
        <div className="mb-3 text-[15px] font-semibold">Connection info — {tab.title}</div>
        <div
          className="rounded-[9px] px-3 py-2 text-[12px]"
          style={{ background: 'var(--card)', border: '0.5px solid var(--card-border)', userSelect: 'text' }}
        >
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-[3px]">
              <span style={{ color: 'var(--text-2)', whiteSpace: 'pre' }}>{k}</span>
              <span className="text-right">{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="mac-button" onClick={() => void window.orkestro.app.copyText(text).then(() => useStore.getState().showToast('Скопировано'))}>
            Copy
          </button>
          <button className="mac-button primary" onClick={() => useStore.getState().setInfoTab(null)}>
            Закрыть
          </button>
        </div>
      </div>
    </Modal>
  )
}
