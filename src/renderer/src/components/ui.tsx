// System Settings-style elements: grouped cards, rows with controls on the right, hints.
import { useEffect } from 'react'
import { ResetIcon } from '../icons'
import { useT } from '../i18n'

export function Modal({
  width,
  height,
  onClose,
  children
}: {
  width: number
  height?: number
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.25)' }}>
      <div
        className="flex flex-col overflow-hidden rounded-[12px] shadow-2xl"
        style={{
          width,
          height,
          maxHeight: 'calc(100vh - 40px)',
          background: 'var(--group-bg)',
          border: '0.5px solid var(--card-border)'
        }}
      >
        {children}
      </div>
    </div>
  )
}

export function Card({ title, hint, children }: { title?: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      {title && <h3 className="mb-[2px] px-1 text-[13px] font-semibold">{title}</h3>}
      {hint && (
        <p className="mb-2 px-1 text-[11px]" style={{ color: 'var(--text-2)' }}>
          {hint}
        </p>
      )}
      <div
        className="overflow-hidden rounded-[9px]"
        style={{ background: 'var(--card)', border: '0.5px solid var(--card-border)' }}
      >
        {children}
      </div>
    </section>
  )
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div
      className="flex min-h-[38px] items-center justify-between gap-4 px-3 py-[6px] [&+&]:border-t"
      style={{ borderColor: 'var(--separator)' }}
    >
      <div className="min-w-0">
        <div>{label}</div>
        {hint && (
          <div className="text-[11px]" style={{ color: 'var(--text-2)' }}>
            {hint}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="relative h-[22px] w-[38px] rounded-full transition-colors"
      style={{ background: value ? 'var(--accent)' : 'rgba(120,120,128,0.32)' }}
    >
      <span
        className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition-[left]"
        style={{ left: value ? 18 : 2 }}
      />
    </button>
  )
}

export function Select<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="mac-field !pr-6"
      style={{ minWidth: 140 }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/**
 * An inherited value shows as grey "Default (…)"; an own value gets a ↺ reset button.
 * Used in connection and folder settings.
 */
export function InheritedSelect<T extends string>({
  value,
  inheritedLabel,
  options,
  onChange
}: {
  value: T | 'default'
  inheritedLabel: string
  options: { value: T; label: string }[]
  onChange: (v: T | 'default') => void
}) {
  const isDefault = value === 'default'
  const L = useT()
  return (
    <>
      {!isDefault && (
        <button title={L.common.resetToDefault} onClick={() => onChange('default')} style={{ color: 'var(--text-2)' }}>
          <ResetIcon size={14} />
        </button>
      )}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T | 'default')}
        className="mac-field !pr-6"
        style={{ minWidth: 160, color: isDefault ? 'var(--text-2)' : undefined }}
      >
        <option value="default">{L.common.default(inheritedLabel)}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  )
}

export function SegTabs<T extends string>({
  value,
  tabs,
  onChange
}: {
  value: T
  tabs: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex rounded-[7px] p-[2px]" style={{ background: 'rgba(120,120,128,0.14)' }}>
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className="h-[22px] rounded-[5px] px-3"
          style={{
            background: value === t.value ? 'var(--card)' : undefined,
            boxShadow: value === t.value ? '0 1px 2px rgba(0,0,0,0.12)' : undefined
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
