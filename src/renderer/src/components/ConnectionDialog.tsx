import { useEffect, useState } from 'react'
import type { ConnectionNode, TermTheme, GfxMode, PerfKey, ModKey, ModTarget, VpnMode, RdpScale } from '@shared/model'
import { PERF_KEYS, MOD_KEYS } from '@shared/model'
import type { VpnService } from '@shared/vpn'
import { resolveGfx } from '@shared/rdp'
import { useStore } from '../store'
import { Modal, Card, Row, SegTabs, InheritedSelect, Select } from './ui'
import { NodeIcon, EyeIcon, EyeOffIcon, CopyIcon } from '../icons'
import { useIconColor } from '../theme'
import { GFX_OPTIONS, PERF_LABEL, MOD_LABEL, MOD_OPTIONS, SCALE_OPTIONS } from './SettingsDialog'

type TabId = 'general' | 'login' | 'display' | 'keyboard' | 'vpn'

function termThemeLabel(t: TermTheme): string {
  return t === 'dark' ? 'Всегда тёмная' : t === 'light' ? 'Всегда светлая' : 'Как тема программы'
}

const gfxLabel = (g: GfxMode) => GFX_OPTIONS.find((o) => o.value === g)?.label ?? g
const modLabel = (m: ModTarget) => MOD_OPTIONS.find((o) => o.value === m)?.label ?? m

/** Connection properties. Same height on every tab. */
export function ConnectionDialog({ node }: { node: ConnectionNode }) {
  const { updateNode, commitDraft, cancelDraft, openEditor } = useStore.getState()
  const isDraft = useStore((s) => s.draftId === node.id)
  const nodes = useStore((s) => s.nodes)
  const settings = useStore((s) => s.settings)
  const iconColor = useIconColor()
  const [tab, setTab] = useState<TabId>('general')
  const [draft, setDraft] = useState<ConnectionNode>(node)
  const [newPassword, setNewPassword] = useState('')
  /** The password field was edited or revealed: its content is what gets saved (empty = no password). */
  const [pwTouched, setPwTouched] = useState(false)
  const [pwVisible, setPwVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [vpns, setVpns] = useState<VpnService[] | null>(null)

  useEffect(() => {
    void window.orkestro.vpn.list().then(setVpns).catch(() => setVpns([]))
  }, [])

  const set = (k: string, v: unknown) => setDraft((d) => ({ ...d, [k]: v }) as ConnectionNode)

  const close = () => (isDraft ? cancelDraft() : openEditor(null))

  async function save() {
    setSaving(true)
    let password = draft.password
    if (pwTouched) password = newPassword ? await window.orkestro.vault.encrypt(newPassword) : null
    const name = draft.name.trim() || draft.host.trim() || (draft.kind === 'rdp' ? 'RDP' : 'SSH')
    updateNode({ ...draft, name, password } as ConnectionNode)
    if (isDraft) commitDraft()
    else openEditor(null)
  }

  const portDefault = draft.kind === 'rdp' ? 3389 : 22

  const copy = (text: string, what: string) => {
    if (!text) return useStore.getState().showToast(`${what}: пусто`)
    void window.orkestro.app.copyText(text).then(() => useStore.getState().showToast(`${what} скопирован`))
  }

  const currentPassword = async (): Promise<string> => {
    if (pwTouched) return newPassword
    if (!draft.password) return ''
    return (await window.orkestro.vault.reveal(draft.password)) ?? ''
  }

  const toggleReveal = async () => {
    if (!pwVisible && !pwTouched && draft.password) {
      setNewPassword(await currentPassword())
      setPwTouched(true)
    }
    setPwVisible((v) => !v)
  }

  // Inherited values for "Default (…)".
  const inheritedGfx = draft.parentId ? resolveGfx(nodes, draft.parentId, settings).value : settings.rdpGfx
  const folderVpn = (() => {
    let pid = draft.parentId
    while (pid) {
      const f = nodes.find((n) => n.id === pid)
      if (!f) break
      if (f.kind === 'folder' && f.vpn) return f.vpn
      pid = f.parentId
    }
    return null
  })()

  const tabs: { value: TabId; label: string }[] = [
    { value: 'general', label: 'Общие' },
    { value: 'login', label: 'Вход' },
    ...(draft.kind === 'rdp'
      ? ([
          { value: 'display', label: 'Дисплей' },
          { value: 'keyboard', label: 'Клавиатура' }
        ] as const)
      : []),
    { value: 'vpn', label: 'VPN' }
  ]

  return (
    <Modal width={600} height={540} onClose={close}>
      <div className="flex items-center gap-3 px-5 pb-3 pt-4">
        <NodeIcon kind={draft.kind} size={28} color={iconColor} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">
            {isDraft ? (draft.kind === 'rdp' ? 'Новое RDP-подключение' : 'Новое SSH-подключение') : draft.name}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-2)' }}>
            {draft.kind === 'rdp' ? 'Remote Desktop' : 'SSH'}
          </div>
        </div>
      </div>
      <div className="flex justify-center px-5 pb-3">
        <SegTabs<TabId> value={tab} onChange={setTab} tabs={tabs} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1">
        {tab === 'general' && (
          <Card>
            <Row label="Имя">
              <input autoFocus className="mac-field w-[280px]" value={draft.name} placeholder="По адресу" onChange={(e) => set('name', e.target.value)} />
            </Row>
            <Row label="Адрес" hint="Имя компьютера или IP">
              <input className="mac-field w-[252px]" value={draft.host} placeholder="server.local" onChange={(e) => set('host', e.target.value.trim())} />
              <IconButton title="Скопировать адрес" onClick={() => copy(draft.host, 'Адрес')}>
                <CopyIcon size={14} />
              </IconButton>
            </Row>
            <Row label="Порт">
              <input
                className="mac-field w-[90px] text-right"
                inputMode="numeric"
                value={draft.port}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value.replace(/\D/g, ''), 10)
                  set('port', Number.isFinite(v) ? Math.min(v, 65535) : portDefault)
                }}
              />
            </Row>
            {draft.kind === 'ssh' && (
              <Row label="Тема терминала">
                <InheritedSelect<TermTheme>
                  value={draft.termTheme ?? 'default'}
                  inheritedLabel={termThemeLabel(settings.terminalTheme)}
                  onChange={(v) => set('termTheme', v)}
                  options={[
                    { value: 'app', label: 'Как тема программы' },
                    { value: 'dark', label: 'Всегда тёмная' },
                    { value: 'light', label: 'Всегда светлая' }
                  ]}
                />
              </Row>
            )}
          </Card>
        )}

        {tab === 'login' && (
          <Card hint="Если логин или пароль не заданы, Orkestro спросит их при подключении.">
            <Row label="Пользователь">
              <input
                className="mac-field w-[252px]"
                value={draft.username}
                placeholder={draft.kind === 'rdp' ? 'DOMAIN\\user или user' : 'root'}
                onChange={(e) => set('username', e.target.value)}
              />
              <IconButton title="Скопировать пользователя" onClick={() => copy(draft.username, 'Пользователь')}>
                <CopyIcon size={14} />
              </IconButton>
            </Row>
            {draft.kind === 'rdp' && (
              <Row label="Домен" hint="Можно оставить пустым и писать DOMAIN\user">
                <input className="mac-field w-[280px]" value={draft.domain} onChange={(e) => set('domain', e.target.value)} />
              </Row>
            )}
            <Row label="Пароль" hint={pwTouched ? (newPassword ? undefined : 'Будет удалён при сохранении') : draft.password ? 'Сохранён (зашифрован)' : 'Не сохранён'}>
              <input
                type={pwVisible ? 'text' : 'password'}
                className="mac-field w-[224px]"
                value={newPassword}
                placeholder={!pwTouched && draft.password ? '••••••••' : ''}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  setPwTouched(true)
                }}
              />
              <IconButton title={pwVisible ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => void toggleReveal()}>
                {pwVisible ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
              </IconButton>
              <IconButton title="Скопировать пароль" onClick={() => void currentPassword().then((p) => copy(p, 'Пароль'))}>
                <CopyIcon size={14} />
              </IconButton>
            </Row>
          </Card>
        )}

        {tab === 'display' && draft.kind === 'rdp' && (
          <>
            <Card title="Графика">
              <Row label="Режим графики">
                <InheritedSelect<GfxMode>
                  value={draft.gfx ?? 'default'}
                  inheritedLabel={gfxLabel(inheritedGfx)}
                  onChange={(v) => set('gfx', v)}
                  options={GFX_OPTIONS}
                />
              </Row>
            </Card>
            <Card title="Retina">
              <Row label="High DPI (Retina)">
                <InheritedSelect<'on' | 'off'>
                  value={draft.highDpi ?? 'default'}
                  inheritedLabel={settings.rdpHighDpi ? 'On' : 'Off'}
                  onChange={(v) => set('highDpi', v === 'default' ? undefined : v)}
                  options={[
                    { value: 'on', label: 'On' },
                    { value: 'off', label: 'Off' }
                  ]}
                />
              </Row>
              <Row label="Масштаб Windows" hint="Для режима High DPI">
                <InheritedSelect<string>
                  value={draft.scale ? String(draft.scale) : 'default'}
                  inheritedLabel={`${settings.rdpScale}%`}
                  onChange={(v) => set('scale', v === 'default' ? undefined : (Number(v) as RdpScale))}
                  options={SCALE_OPTIONS}
                />
              </Row>
            </Card>
            <Card title="Производительность">
              {PERF_KEYS.map((k: PerfKey) => (
                <Row key={k} label={PERF_LABEL[k]}>
                  <InheritedSelect<'on' | 'off'>
                    value={draft.perf?.[k] ?? 'default'}
                    inheritedLabel={settings.rdpPerf[k] ? 'On' : 'Off'}
                    onChange={(v) => {
                      const perf = { ...(draft.perf ?? {}) }
                      if (v === 'default') delete perf[k]
                      else perf[k] = v
                      set('perf', perf)
                    }}
                    options={[
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' }
                    ]}
                  />
                </Row>
              ))}
            </Card>
          </>
        )}

        {tab === 'keyboard' && draft.kind === 'rdp' && (
          <Card hint="Что отправляется на сервер при нажатии клавиш-модификаторов Mac.">
            {MOD_KEYS.map((k: ModKey) => (
              <Row key={k} label={MOD_LABEL[k]}>
                <InheritedSelect<ModTarget>
                  value={draft.mods?.[k] ?? 'default'}
                  inheritedLabel={modLabel(settings.rdpMods[k])}
                  onChange={(v) => {
                    const mods = { ...(draft.mods ?? {}) }
                    if (v === 'default') delete mods[k]
                    else mods[k] = v
                    set('mods', mods)
                  }}
                  options={MOD_OPTIONS}
                />
              </Row>
            ))}
          </Card>
        )}

        {tab === 'vpn' && (
          <Card hint="Перед подключением Orkestro поднимет этот VPN и дождётся соединения. VPN задаётся у папки; здесь можно отказаться от него или выбрать другой.">
            <Row label="VPN">
              <Select<VpnMode>
                value={draft.vpnMode ?? 'folder'}
                onChange={(v) => set('vpnMode', v)}
                options={[
                  { value: 'folder', label: `Как у папки${folderVpn ? ` (${folderVpn})` : ' (нет)'}` },
                  { value: 'none', label: 'Без VPN' },
                  { value: 'custom', label: 'Другой VPN' }
                ]}
              />
            </Row>
            {draft.vpnMode === 'custom' && (
              <Row label="Служба VPN" hint={vpns && vpns.length === 0 ? 'В Системных настройках нет VPN' : undefined}>
                <VpnSelect services={vpns} value={draft.vpn ?? ''} onChange={(v) => set('vpn', v || undefined)} />
              </Row>
            )}
          </Card>
        )}
      </div>

      <div className="flex justify-end gap-2 px-5 py-4">
        <button className="mac-button" onClick={close}>
          Отмена
        </button>
        <button className="mac-button primary" disabled={saving || !draft.host.trim()} onClick={save}>
          Сохранить
        </button>
      </div>
    </Modal>
  )
}

export function VpnSelect({
  services,
  value,
  onChange,
  emptyLabel = 'Выберите…'
}: {
  services: VpnService[] | null
  value: string
  onChange: (v: string) => void
  emptyLabel?: string
}) {
  const names = services?.map((s) => s.name) ?? []
  const missing = value && !names.includes(value)
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="mac-field !pr-6" style={{ minWidth: 220 }}>
      <option value="">{services === null ? 'Загрузка…' : emptyLabel}</option>
      {missing && <option value={value}>{value} (не найден)</option>}
      {names.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  )
}

function IconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] hover:bg-[var(--hover)]"
      style={{ color: 'var(--text-2)' }}
    >
      {children}
    </button>
  )
}
