import { useState } from 'react'
import type { ConnectionNode } from '@shared/model'
import { useStore } from '../store'
import { Modal, Card, Row, SegTabs, InheritedSelect } from './ui'
import type { TermTheme } from '@shared/model'
import { NodeIcon } from '../icons'
import { useIconColor } from '../theme'

type TabId = 'general' | 'login'

function termThemeLabel(t: TermTheme): string {
  return t === 'dark' ? 'Всегда тёмная' : t === 'light' ? 'Всегда светлая' : 'Как тема программы'
}

/** Свойства подключения. Высота одинаковая на всех вкладках. */
export function ConnectionDialog({ node }: { node: ConnectionNode }) {
  const { updateNode, commitDraft, cancelDraft, openEditor } = useStore.getState()
  const isDraft = useStore((s) => s.draftId === node.id)
  const iconColor = useIconColor()
  const appTermTheme = useStore((s) => s.settings.terminalTheme)
  const [tab, setTab] = useState<TabId>('general')
  const [draft, setDraft] = useState<ConnectionNode>(node)
  const [newPassword, setNewPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [saving, setSaving] = useState(false)

  const set = (k: string, v: unknown) => setDraft((d) => ({ ...d, [k]: v }) as ConnectionNode)

  const close = () => (isDraft ? cancelDraft() : openEditor(null))

  async function save() {
    setSaving(true)
    let password = draft.password
    if (clearPassword) password = null
    if (newPassword) password = await window.orkestro.vault.encrypt(newPassword)
    const name = draft.name.trim() || draft.host.trim() || (draft.kind === 'rdp' ? 'RDP' : 'SSH')
    updateNode({ ...draft, name, password } as ConnectionNode)
    if (isDraft) commitDraft()
    else openEditor(null)
  }

  const portDefault = draft.kind === 'rdp' ? 3389 : 22

  return (
    <Modal width={560} height={440} onClose={close}>
      <div className="flex items-center gap-3 px-5 pb-3 pt-4">
        <NodeIcon kind={draft.kind} size={28} color={iconColor} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">
            {isDraft ? (draft.kind === 'rdp' ? 'Новое RDP-подключение' : 'Новое SSH-подключение') : draft.name}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-2)' }}>
            {draft.kind === 'rdp' ? 'Remote Desktop' : 'SSH'}
          </div>
        </div>
        <SegTabs<TabId>
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'general', label: 'Общие' },
            { value: 'login', label: 'Вход' }
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1">
        {tab === 'general' && (
          <Card>
            <Row label="Имя">
              <input
                autoFocus
                className="mac-field w-[260px]"
                value={draft.name}
                placeholder="По адресу"
                onChange={(e) => set('name', e.target.value)}
              />
            </Row>
            <Row label="Адрес" hint="Имя компьютера или IP">
              <input
                className="mac-field w-[260px]"
                value={draft.host}
                placeholder="server.local"
                onChange={(e) => set('host', e.target.value.trim())}
              />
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
                  inheritedLabel={termThemeLabel(appTermTheme)}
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
                className="mac-field w-[260px]"
                value={draft.username}
                placeholder={draft.kind === 'rdp' ? 'DOMAIN\\user или user' : 'root'}
                onChange={(e) => set('username', e.target.value)}
              />
            </Row>
            {draft.kind === 'rdp' && (
              <Row label="Домен" hint="Можно оставить пустым и писать DOMAIN\user">
                <input
                  className="mac-field w-[260px]"
                  value={draft.domain}
                  onChange={(e) => set('domain', e.target.value)}
                />
              </Row>
            )}
            <Row label="Пароль" hint={draft.password && !clearPassword ? 'Сохранён (зашифрован)' : 'Не сохранён'}>
              {draft.password && !clearPassword && !newPassword && (
                <button className="mac-button" onClick={() => setClearPassword(true)}>
                  Удалить
                </button>
              )}
              <input
                type="password"
                className="mac-field w-[180px]"
                value={newPassword}
                placeholder={draft.password && !clearPassword ? '••••••••' : ''}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </Row>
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
