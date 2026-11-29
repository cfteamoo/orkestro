import { useState } from 'react'
import type { ToolbarButton, Theme, IconWeight, Density, Contrast, SortMode, TermTheme, GfxMode, ModTarget, ScrollSpeed, PerfKey, ModKey, RdpScale } from '@shared/model'
import { PERF_KEYS, MOD_KEYS } from '@shared/model'
import { ALL_TOOLBAR_BUTTONS } from '@shared/model'
import type { UpdateInfo } from '@shared/ipc'
import { LANGUAGES, type Lang, type Strings } from '@shared/i18n'
import { useStore } from '../store'
import { useT } from '../i18n'
import { Modal, Card, Row, Toggle, Select } from './ui'
import { ICON_PALETTE } from '../icons'

type Section = 'general' | 'appearance' | 'list' | 'rdp' | 'terminal' | 'vpn' | 'toolbar' | 'security' | 'updates'

const SECTIONS: Section[] = ['general', 'appearance', 'list', 'rdp', 'terminal', 'vpn', 'toolbar', 'security', 'updates']

export function SettingsDialog() {
  const L = useT()
  const [section, setSection] = useState<Section>('general')
  const close = () => useStore.getState().setSettingsOpen(false)

  return (
    <Modal width={720} height={520} onClose={close}>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[190px] shrink-0 px-2 pt-4" style={{ background: 'var(--sidebar)' }}>
          {SECTIONS.map((id) => (
            <div
              key={id}
              onClick={() => setSection(id)}
              className="mb-[1px] flex h-[26px] items-center rounded-[5px] px-2"
              style={{
                background: section === id ? 'var(--accent)' : undefined,
                color: section === id ? '#fff' : undefined
              }}
            >
              {L.settings.sections[id]}
            </div>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5">
          <h2 className="mb-4 text-[17px] font-semibold">{L.settings.sections[section]}</h2>
          {section === 'general' && <General />}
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
          {L.common.done}
        </button>
      </div>
    </Modal>
  )
}

function General() {
  const L = useT()
  const language = useStore((st) => st.settings.language)
  const update = useStore.getState().updateSettings
  return (
    <Card hint={L.settings.languageHint}>
      <Row label={L.settings.language}>
        <Select<Lang> value={language} onChange={(language) => update({ language })} options={LANGUAGES} />
      </Row>
    </Card>
  )
}

function Appearance() {
  const L = useT()
  const s = useStore((st) => st.settings)
  const accent = useStore((st) => st.accent)
  const update = useStore.getState().updateSettings
  return (
    <>
      <Card>
        <Row label={L.settings.theme}>
          <Select<Theme>
            value={s.theme}
            onChange={(theme) => update({ theme })}
            options={[
              { value: 'system', label: L.settings.themes.system },
              { value: 'light', label: L.settings.themes.light },
              { value: 'dark', label: L.settings.themes.dark }
            ]}
          />
        </Row>
      </Card>
      <Card title={L.settings.icons} hint={L.settings.iconsHint}>
        <Row label={L.settings.color}>
          <div className="flex gap-[7px]">
            {[{ name: L.settings.systemColor, color: accent }, ...ICON_PALETTE].map((c, i) => {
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
        <Row label={L.settings.weight}>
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
  const L = useT()
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <Card>
      <Row label={L.settings.order} hint={L.settings.orderHint}>
        <Select<SortMode>
          value={s.sort}
          onChange={(sort) => update({ sort })}
          options={[
            { value: 'az', label: L.settings.sortAz },
            { value: 'manual', label: L.settings.sortManual }
          ]}
        />
      </Row>
      <Row label={L.settings.density}>
        <Select<Density>
          value={s.density}
          onChange={(density) => update({ density })}
          options={[
            { value: 'compact', label: L.settings.compact },
            { value: 'regular', label: L.settings.regular }
          ]}
        />
      </Row>
      <Row label={L.settings.contrast}>
        <Select<Contrast>
          value={s.contrast}
          onChange={(contrast) => update({ contrast })}
          options={[
            { value: 'high', label: L.settings.high },
            { value: 'normal', label: L.settings.normal }
          ]}
        />
      </Row>
    </Card>
  )
}

export const gfxOptions = (L: Strings): { value: GfxMode; label: string }[] =>
  (['auto', 'noh264', 'classic'] as const).map((value) => ({ value, label: L.settings.gfx[value] }))

export const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: '100', label: '100%' },
  { value: '150', label: '150%' },
  { value: '200', label: '200%' }
]

export const perfLabel = (L: Strings, k: PerfKey): string => L.settings.perf[k]

export const MOD_LABEL: Record<ModKey, string> = { shift: '⇧ Shift', ctrl: '⌃ Control', alt: '⌥ Option', cmd: '⌘ Command' }

export const modOptions = (L: Strings): { value: ModTarget; label: string }[] => [
  { value: 'shift', label: 'Shift' },
  { value: 'ctrl', label: 'Ctrl' },
  { value: 'alt', label: 'Alt' },
  { value: 'win', label: 'Win' },
  { value: 'none', label: L.settings.modNone }
]

function RdpSettings() {
  const L = useT()
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <>
      <Card title={L.settings.graphics} hint={L.settings.graphicsHint}>
        <Row label={L.settings.graphicsMode}>
          <Select<GfxMode> value={s.rdpGfx} onChange={(rdpGfx) => update({ rdpGfx })} options={gfxOptions(L)} />
        </Row>
      </Card>
      <Card title="Retina" hint={L.settings.retinaHint}>
        <Row label="High DPI (Retina)">
          <Toggle value={s.rdpHighDpi} onChange={(rdpHighDpi) => update({ rdpHighDpi })} />
        </Row>
        {/* Always shown (also when High DPI is off, then dimmed): connections inherit it. */}
        <div className="border-t" style={{ borderColor: 'var(--separator)', opacity: s.rdpHighDpi ? 1 : 0.5 }}>
          <Row label={L.settings.windowsScale} hint={s.rdpHighDpi ? undefined : L.settings.windowsScaleOff}>
            <Select<string>
              value={String(s.rdpScale)}
              onChange={(v) => update({ rdpScale: Number(v) as RdpScale })}
              options={SCALE_OPTIONS}
            />
          </Row>
        </div>
      </Card>
      <Card title={L.settings.performance} hint={L.settings.performanceHint}>
        {PERF_KEYS.map((k) => (
          <Row key={k} label={perfLabel(L, k)}>
            <Toggle value={s.rdpPerf[k]} onChange={(v) => update({ rdpPerf: { ...s.rdpPerf, [k]: v } })} />
          </Row>
        ))}
      </Card>
      <Card title={L.settings.modifiers} hint={L.settings.modifiersHint}>
        {MOD_KEYS.map((k) => (
          <Row key={k} label={MOD_LABEL[k]}>
            <Select<ModTarget> value={s.rdpMods[k]} onChange={(v) => update({ rdpMods: { ...s.rdpMods, [k]: v } })} options={modOptions(L)} />
          </Row>
        ))}
      </Card>
      <Card title={L.settings.scrolling} hint={L.settings.scrollingHint}>
        <Row label={L.settings.speed}>
          <Select<ScrollSpeed>
            value={s.scrollSpeed}
            onChange={(scrollSpeed) => update({ scrollSpeed })}
            options={[
              { value: 'slow', label: L.settings.speeds.slow },
              { value: 'normal', label: L.settings.speeds.normal },
              { value: 'fast', label: L.settings.speeds.fast }
            ]}
          />
        </Row>
      </Card>
    </>
  )
}

function VpnSettings() {
  const L = useT()
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  return (
    <Card hint={L.settings.vpnHint}>
      <Row label={L.settings.vpnAfterLast}>
        <Toggle value={s.vpnDisconnectAfterLast} onChange={(vpnDisconnectAfterLast) => update({ vpnDisconnectAfterLast })} />
      </Row>
      <Row label={L.settings.vpnOnQuit}>
        <Toggle value={s.vpnDisconnectOnQuit} onChange={(vpnDisconnectOnQuit) => update({ vpnDisconnectOnQuit })} />
      </Row>
    </Card>
  )
}

function TerminalSettings() {
  const L = useT()
  const theme = useStore((st) => st.settings.terminalTheme)
  const update = useStore.getState().updateSettings
  return (
    <Card hint={L.settings.terminalHint}>
      <Row label={L.settings.theme}>
        <Select<TermTheme>
          value={theme}
          onChange={(terminalTheme) => update({ terminalTheme })}
          options={[
            { value: 'app', label: L.settings.termThemes.app },
            { value: 'dark', label: L.settings.termThemes.dark },
            { value: 'light', label: L.settings.termThemes.light }
          ]}
        />
      </Row>
    </Card>
  )
}

function ToolbarSettings() {
  const L = useT()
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
    <Card hint={L.settings.toolbarHint}>
      {all.map((b) => {
        const shown = toolbar.includes(b)
        const i = toolbar.indexOf(b)
        return (
          <Row key={b} label={L.toolbar[b]}>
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
  const L = useT()
  const enabled = useStore((st) => st.settings.masterPassword)
  const vaultPath = useStore((st) => st.vault?.path ?? '')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function enable() {
    if (pw.length < 4) return setMsg(L.settings.tooShort)
    if (pw !== pw2) return setMsg(L.settings.mismatch)
    setBusy(true)
    await window.orkestro.vault.enableMasterPassword(pw)
    useStore.setState((s) => ({ settings: { ...s.settings, masterPassword: true } }))
    setPw('')
    setPw2('')
    setMsg(L.settings.masterOn)
    setBusy(false)
  }

  async function disable() {
    if (!window.confirm(L.settings.masterOffConfirm)) return
    setBusy(true)
    await window.orkestro.vault.disableMasterPassword()
    useStore.setState((s) => ({ settings: { ...s.settings, masterPassword: false } }))
    setMsg(L.settings.masterOff)
    setBusy(false)
  }

  return (
    <>
      <Card title={L.app.masterPassword} hint={L.settings.masterHint}>
        {enabled ? (
          <Row label={L.settings.enabled}>
            <button className="mac-button" disabled={busy} onClick={disable}>
              {L.settings.turnOff}
            </button>
          </Row>
        ) : (
          <>
            <Row label={L.settings.password}>
              <input type="password" className="mac-field w-[200px]" value={pw} onChange={(e) => setPw(e.target.value)} />
            </Row>
            <Row label={L.settings.again}>
              <input type="password" className="mac-field w-[200px]" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </Row>
            <Row label="">
              <button className="mac-button primary" disabled={busy || !pw} onClick={enable}>
                {L.settings.turnOn}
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
      <Card title={L.settings.vaultFile}>
        <Row label={L.settings.location} hint={vaultPath}>
          <button className="mac-button" onClick={() => window.orkestro.app.showVaultInFinder()}>
            {L.settings.showInFinder}
          </button>
        </Row>
      </Card>
    </>
  )
}

function Updates() {
  const L = useT()
  const s = useStore((st) => st.settings)
  const update = useStore.getState().updateSettings
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Card hint={L.settings.updatesHint}>
      <Row label={L.settings.checkOnLaunch}>
        <Toggle value={s.checkUpdates} onChange={(checkUpdates) => update({ checkUpdates })} />
      </Row>
      <Row label={L.settings.checkNow} hint={info ? describeUpdate(info, L) : undefined}>
        {info?.newer && info.url && (
          <button className="mac-button primary" onClick={() => window.orkestro.app.openExternal(info.url!)}>
            {L.common.download}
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
          {L.settings.check}
        </button>
      </Row>
    </Card>
  )
}

export function describeUpdate(info: UpdateInfo, L: Strings): string {
  if (!info.ok) return info.error ?? L.settings.checkFailed
  if (info.newer) return L.app.updateAvailable(info.latest ?? '')
  return L.settings.upToDate
}
