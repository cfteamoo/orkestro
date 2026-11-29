import { useState } from 'react'
import type { ToolbarButton, Theme, IconWeight, Density, Contrast, SortMode, TermTheme, GfxMode, ModTarget, ScrollSpeed, PerfKey, ModKey, RdpScale } from '@shared/model'
import { PERF_KEYS, MOD_KEYS } from '@shared/model'
import { ALL_TOOLBAR_BUTTONS } from '@shared/model'
import type { UpdateInfo } from '@shared/ipc'
import { useStore } from '../store'
import { Modal, Card, Row, Toggle, Select } from './ui'
import { ICON_PALETTE } from '../icons'
import { TOOLBAR_META } from './Sidebar'

type Section = 'appearance' | 'list' | 'rdp' | 'terminal' | 'vpn' | 'toolbar' | 'security' | 'updates'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'appearance', label: 'Внешний вид' },
  { id: 'list', label: 'Список подключений' },
  { id: 'rdp', label: 'RDP' },
  { id: 'terminal', label: 'Терминал' },
  { id: 'vpn', label: 'VPN' },
  { id: 'toolbar', label: 'Панель инструментов' },
  { id: 'security', label: 'Безопасность' },
  { id: 'updates', label: 'Обновления' }
]

export function SettingsDialog() {
  const [section, setSection] = useState<Section>('appearance')
  const close = () => useStore.getState().setSettingsOpen(false)

  return (
    <Modal width={720} height={520} onClose={close}>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[190px] shrink-0 px-2 pt-4" style={{ background: 'var(--sidebar)' }}>
          {SECTIONS.map((s) => (
            <div
              key={s.id}
              onClick={() => setSection(s.id)}
              className="mb-[1px] flex h-[26px] items-center rounded-[5px] px-2"
              style={{
                background: section === s.id ? 'var(--accent)' : undefined,
                color: section === s.id ? '#fff' : undefined
              }}
            >
              {s.label}
            </div>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5">
          <h2 className="mb-4 text-[17px] font-semibold">{SECTIONS.find((s) => s.id === section)?.label}</h2>
          {section === 'appearance' && <Appearance />}
          {section === 'list' && <ListSettings />}
          {section === 'rdp' && <RdpSettings />}
          {section === 'terminal' && <TerminalSettings />}
          {section === 'vpn' && <VpnSettings />}
          {section === 'toolbar' && <ToolbarSettings />}
          {section === 'security' && <Security />}
          {section === 'updates' && <Updates />}
        </div>
      </div>
      <div className="flex justify-end px-5 py-3" style={{ borderTop: '1px solid var(--separator)' }}>
        <button className="mac-button primary" onClick={close}>
          Готово
        </button>
      </div>
    </Modal>
  )
}

function Appearance() {
  const s = useStore((st) => st.settings)
  const accent = useStore((st) => st.accent)
  const update = useStore.getState().updateSettings
  return (
    <>
      <Card>
        <Row label="Тема">
          <Select<Theme>
            value={s.theme}
            onChange={(theme) => update({ theme })}
            options={[
              { value: 'system', label: 'Как в системе' },
              { value: 'light', label: 'Светлая' },
              { value: 'dark', label: 'Тёмная' }
            ]}
          />
        </Row>
      </Card>
      <Card title="Иконки" hint="Цвет и толщина иконок в списке подключений.">
        <Row label="Цвет">
          <div className="flex gap-[7px]">
            {[{ name: 'Системный', color: accent }, ...ICON_PALETTE].map((c, i) => {
              const idx = i - 1
              const on = s.iconColor === idx
              return (
                <button
                  key={c.name}
                  title={c.name}
                  onClick={() => update({ iconColor: idx })}
                  className="h-[18px] w-[18px] rounded-full"
                  style={{
                    background:
                      idx === -1
                        ? 'conic-gradient(#ff5257,#f7821b,#ffc600,#62ba46,#007aff,#a550a7,#ff5257)'
                        : c.color,
                    boxShadow: on ? '0 0 0 2px var(--card), 0 0 0 4px rgba(128,128,128,0.6)' : undefined
                  }}
                />
              )
            })}
          </div>
        </Row>
        <Row label="Толщина">
          <Select<IconWeight>
            value={s.iconWeight}
            onChange={(iconWeight) => update({ iconWeight })}
            options={[
              { value: 'regular', label: 'Regular' },
              { value: 'bold', label: 'Bold' },
              { value: 'heavy', label: 'Heavy' }
            ]}
          />
        </Row>
      </Card>
    </>
  )
}

function ListSettings() {
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <Card>
      <Row label="Порядок" hint="Вручную — перетаскиванием.">
        <Select<SortMode>
          value={s.sort}
          onChange={(sort) => update({ sort })}
          options={[
            { value: 'az', label: 'A–Z (папки, RDP, SSH)' },
            { value: 'manual', label: 'Вручную' }
          ]}
        />
      </Row>
      <Row label="Интервал">
        <Select<Density>
          value={s.density}
          onChange={(density) => update({ density })}
          options={[
            { value: 'compact', label: 'Плотный' },
            { value: 'regular', label: 'Обычный' }
          ]}
        />
      </Row>
      <Row label="Контраст текста">
        <Select<Contrast>
          value={s.contrast}
          onChange={(contrast) => update({ contrast })}
          options={[
            { value: 'high', label: 'Высокий' },
            { value: 'normal', label: 'Обычный' }
          ]}
        />
      </Row>
    </Card>
  )
}

export const GFX_OPTIONS: { value: GfxMode; label: string }[] = [
  { value: 'auto', label: 'Auto (GFX + H.264)' },
  { value: 'noh264', label: 'Без H.264 (GFX + RemoteFX)' },
  { value: 'classic', label: 'Classic (без GFX)' }
]

export const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: '100', label: '100%' },
  { value: '150', label: '150%' },
  { value: '200', label: '200%' }
]

export const PERF_LABEL: Record<PerfKey, string> = {
  font: 'Сглаживание шрифтов',
  comp: 'Композиция рабочего стола',
  themes: 'Визуальные стили',
  wallpaper: 'Фон рабочего стола',
  menuanim: 'Анимация меню',
  fulldrag: 'Содержимое окна при перетаскивании'
}

export const MOD_LABEL: Record<ModKey, string> = { shift: '⇧ Shift', ctrl: '⌃ Control', alt: '⌥ Option', cmd: '⌘ Command' }

export const MOD_OPTIONS: { value: ModTarget; label: string }[] = [
  { value: 'shift', label: 'Shift' },
  { value: 'ctrl', label: 'Ctrl' },
  { value: 'alt', label: 'Alt' },
  { value: 'win', label: 'Win' },
  { value: 'none', label: 'Ничего' }
]

function RdpSettings() {
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <>
      <Card title="Графика" hint="Для серверов с полосами и «застывшими» кусками (например, Windows Server 2012 R2) — «Без H.264» или «Classic». Папка и подключение могут переопределить.">
        <Row label="Режим графики">
          <Select<GfxMode> value={s.rdpGfx} onChange={(rdpGfx) => update({ rdpGfx })} options={GFX_OPTIONS} />
        </Row>
      </Card>
      <Card
        title="Retina"
        hint="High DPI: сервер получает полное разрешение Retina и масштаб Windows — текст тонкий и резкий, как в приложениях Mac. Нагрузка на сеть выше (пикселей в 4 раза больше). Выключено: картинка чёткая, но крупнее."
      >
        <Row label="High DPI (Retina)">
          <Toggle value={s.rdpHighDpi} onChange={(rdpHighDpi) => update({ rdpHighDpi })} />
        </Row>
        {/* Always shown (also when High DPI is off, then dimmed): connections inherit it. */}
        <div className="border-t" style={{ borderColor: 'var(--separator)', opacity: s.rdpHighDpi ? 1 : 0.5 }}>
          <Row label="Масштаб Windows" hint={s.rdpHighDpi ? undefined : 'Работает при включённом High DPI'}>
            <Select<string>
              value={String(s.rdpScale)}
              onChange={(v) => update({ rdpScale: Number(v) as RdpScale })}
              options={SCALE_OPTIONS}
            />
          </Row>
        </div>
      </Card>
      <Card title="Производительность" hint="Тип подключения LAN — иначе Windows игнорирует эти флаги. На подключении можно задать своё.">
        {PERF_KEYS.map((k) => (
          <Row key={k} label={PERF_LABEL[k]}>
            <Toggle value={s.rdpPerf[k]} onChange={(v) => update({ rdpPerf: { ...s.rdpPerf, [k]: v } })} />
          </Row>
        ))}
      </Card>
      <Card title="Клавиши-модификаторы" hint="Что отправляется на сервер. По умолчанию ⌘ работает как Ctrl (⌘C, ⌘V…). На подключении можно переопределить.">
        {MOD_KEYS.map((k) => (
          <Row key={k} label={MOD_LABEL[k]}>
            <Select<ModTarget> value={s.rdpMods[k]} onChange={(v) => update({ rdpMods: { ...s.rdpMods, [k]: v } })} options={MOD_OPTIONS} />
          </Row>
        ))}
      </Card>
      <Card title="Прокрутка трекпадом" hint="Движение трекпада складывается в целые «щелчки» колеса, без разгона. Обычное колесо — один шаг на щелчок.">
        <Row label="Скорость">
          <Select<ScrollSpeed>
            value={s.scrollSpeed}
            onChange={(scrollSpeed) => update({ scrollSpeed })}
            options={[
              { value: 'slow', label: 'Медленно' },
              { value: 'normal', label: 'Нормально' },
              { value: 'fast', label: 'Быстро' }
            ]}
          />
        </Row>
      </Card>
    </>
  )
}

function VpnSettings() {
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <Card hint="VPN задаётся у папки (Свойства папки). Здесь — что делать с VPN, который подняла программа.">
      <Row label="Отключать после последней сессии">
        <Toggle value={s.vpnDisconnectAfterLast} onChange={(vpnDisconnectAfterLast) => update({ vpnDisconnectAfterLast })} />
      </Row>
      <Row label="Отключать при выходе из Orkestro">
        <Toggle value={s.vpnDisconnectOnQuit} onChange={(vpnDisconnectOnQuit) => update({ vpnDisconnectOnQuit })} />
      </Row>
    </Card>
  )
}

function TerminalSettings() {
  const theme = useStore((st) => st.settings.terminalTheme)
  const update = useStore.getState().updateSettings
  return (
    <Card hint="Цвета терминала SSH. На отдельном подключении можно задать свой вариант в его свойствах.">
      <Row label="Тема">
        <Select<TermTheme>
          value={theme}
          onChange={(terminalTheme) => update({ terminalTheme })}
          options={[
            { value: 'app', label: 'Как тема программы' },
            { value: 'dark', label: 'Всегда тёмная' },
            { value: 'light', label: 'Всегда светлая' }
          ]}
        />
      </Row>
    </Card>
  )
}

function ToolbarSettings() {
  const toolbar = useStore((st) => st.settings.toolbar)
  const update = useStore.getState().updateSettings
  const hidden = ALL_TOOLBAR_BUTTONS.filter((b) => !toolbar.includes(b))
  const moveBtn = (b: ToolbarButton, dir: -1 | 1) => {
    const i = toolbar.indexOf(b)
    const j = i + dir
    if (j < 0 || j >= toolbar.length) return
    const next = [...toolbar]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    update({ toolbar: next })
  }
  const all = [...toolbar, ...hidden]
  return (
    <Card hint="Какие кнопки показывать над списком и в каком порядке.">
      {all.map((b) => {
        const shown = toolbar.includes(b)
        const i = toolbar.indexOf(b)
        return (
          <Row key={b} label={TOOLBAR_META[b].label}>
            {shown && (
              <>
                <button className="mac-button !px-2" disabled={i === 0} onClick={() => moveBtn(b, -1)}>
                  ↑
                </button>
                <button className="mac-button !px-2" disabled={i === toolbar.length - 1} onClick={() => moveBtn(b, 1)}>
                  ↓
                </button>
              </>
            )}
            <Toggle
              value={shown}
              onChange={(v) => update({ toolbar: v ? [...toolbar, b] : toolbar.filter((x) => x !== b) })}
            />
          </Row>
        )
      })}
    </Card>
  )
}

function Security() {
  const enabled = useStore((st) => st.settings.masterPassword)
  const vaultPath = useStore((st) => st.vault?.path ?? '')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function enable() {
    if (pw.length < 4) return setMsg('Слишком короткий пароль')
    if (pw !== pw2) return setMsg('Пароли не совпадают')
    setBusy(true)
    await window.orkestro.vault.enableMasterPassword(pw)
    useStore.setState((s) => ({ settings: { ...s.settings, masterPassword: true } }))
    setPw('')
    setPw2('')
    setMsg('Мастер-пароль включён. Он будет спрошен при следующем запуске.')
    setBusy(false)
  }

  async function disable() {
    if (!window.confirm('Выключить мастер-пароль? Файл будет открываться без пароля на этом Mac.')) return
    setBusy(true)
    await window.orkestro.vault.disableMasterPassword()
    useStore.setState((s) => ({ settings: { ...s.settings, masterPassword: false } }))
    setMsg('Мастер-пароль выключен.')
    setBusy(false)
  }

  return (
    <>
      <Card
        title="Мастер-пароль"
        hint="Пароли в файле зашифрованы всегда. Без мастер-пароля ключ хранится на этом Mac; с ним — файл можно открыть на другом Mac, зная пароль."
      >
        {enabled ? (
          <Row label="Включён">
            <button className="mac-button" disabled={busy} onClick={disable}>
              Выключить
            </button>
          </Row>
        ) : (
          <>
            <Row label="Пароль">
              <input type="password" className="mac-field w-[200px]" value={pw} onChange={(e) => setPw(e.target.value)} />
            </Row>
            <Row label="Ещё раз">
              <input type="password" className="mac-field w-[200px]" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </Row>
            <Row label="">
              <button className="mac-button primary" disabled={busy || !pw} onClick={enable}>
                Включить
              </button>
            </Row>
          </>
        )}
      </Card>
      {msg && (
        <p className="-mt-3 mb-4 px-1 text-[12px]" style={{ color: 'var(--text-2)' }}>
          {msg}
        </p>
      )}
      <Card title="Файл подключений">
        <Row label="Расположение" hint={vaultPath}>
          <button className="mac-button" onClick={() => window.orkestro.app.showVaultInFinder()}>
            Показать в Finder
          </button>
        </Row>
      </Card>
    </>
  )
}

function Updates() {
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Card hint="Новые версии публикуются в GitHub Releases. Установка — скачать .dmg и перетащить в Программы.">
      <Row label="Проверять при запуске">
        <Toggle value={s.checkUpdates} onChange={(checkUpdates) => update({ checkUpdates })} />
      </Row>
      <Row label="Проверить сейчас" hint={info ? describeUpdate(info) : undefined}>
        {info?.newer && info.url && (
          <button className="mac-button primary" onClick={() => window.orkestro.app.openExternal(info.url!)}>
            Скачать
          </button>
        )}
        <button
          className="mac-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setInfo(await window.orkestro.updates.check())
            setBusy(false)
          }}
        >
          Проверить
        </button>
      </Row>
    </Card>
  )
}

export function describeUpdate(info: UpdateInfo): string {
  if (!info.ok) return info.error ?? 'Не удалось проверить'
  if (info.newer) return `Доступна версия ${info.latest}`
  return `У вас последняя версия`
}
