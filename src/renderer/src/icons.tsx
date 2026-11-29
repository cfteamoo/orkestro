// Icons are drawn as SVG so their weight can be controlled: Regular / Bold / Heavy.
import type { IconWeight } from '@shared/model'

/** Palette like macOS Accent color. -1 = system accent. */
export const ICON_PALETTE = [
  { name: 'Blue', color: '#007aff' },
  { name: 'Purple', color: '#a550a7' },
  { name: 'Pink', color: '#f74f9e' },
  { name: 'Red', color: '#ff5257' },
  { name: 'Orange', color: '#f7821b' },
  { name: 'Yellow', color: '#ffc600' },
  { name: 'Green', color: '#62ba46' },
  { name: 'Graphite', color: '#8c8c8c' }
]

const STROKE: Record<IconWeight, number> = { regular: 1.5, bold: 2, heavy: 2.6 }

interface P {
  size?: number
  weight?: IconWeight
  color?: string
  className?: string
}

function Svg({ size = 18, weight = 'regular', color = 'currentColor', className, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={STROKE[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  )
}

export const FolderIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.3l2 2h8.7A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </Svg>
)

export const RdpIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="12" rx="1.5" />
    <path d="M9 20h6M12 16.5V20" />
  </Svg>
)

export const SshIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="15" rx="2" />
    <path d="m7.5 10 2.5 2-2.5 2M12.5 15h4" />
  </Svg>
)

export const PlusIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const TrashIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 7h15M10 7V5h4v2M6.5 7l1 12.5h9l1-12.5" />
  </Svg>
)

export const GearIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2" />
    <circle cx="12" cy="12" r="7" />
  </Svg>
)

export const SortIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 5v14M4 16l3 3 3-3M14 6h6M14 11h4.5M14 16h3" />
  </Svg>
)

export const ChevronIcon = ({ open, ...p }: P & { open: boolean }) => (
  <Svg {...p}>
    <path d={open ? 'm7 10 5 5 5-5' : 'm10 7 5 5-5 5'} />
  </Svg>
)

export const SearchIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6" />
    <path d="m20 20-4.5-4.5" />
  </Svg>
)

export const HomeIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 11 12 4l8 7M6 9.5V20h12V9.5" />
  </Svg>
)

export const CloseIcon = (p: P) => (
  <Svg {...p}>
    <path d="m7 7 10 10M17 7 7 17" />
  </Svg>
)

export const ResetIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
  </Svg>
)

export const UserIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 19.5c1.2-3.3 3.9-5 7-5s5.8 1.7 7 5" />
  </Svg>
)

export const KeyIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="15" r="3.5" />
    <path d="m10.5 12.5 8-8M15.5 7.5l2 2M13.5 9.5l1.5 1.5" />
  </Svg>
)

export const InfoIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5M12 7.8v.2" />
  </Svg>
)

export const MoreIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={3} />
  </Svg>
)

export function NodeIcon({ kind, ...p }: P & { kind: 'folder' | 'rdp' | 'ssh' }) {
  if (kind === 'folder') return <FolderIcon {...p} />
  if (kind === 'rdp') return <RdpIcon {...p} />
  return <SshIcon {...p} />
}
