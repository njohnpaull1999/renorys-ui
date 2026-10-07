import type * as React from 'react'

import { cn } from '@/lib/utils'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'

/**
 * Full-colour marks for workspace types and migration sources, drawn inline
 * like `SharePointLogo` (the project has no filled icon set). Colours come
 * from the `--mark-*` tokens in app/globals.css, which stay the same in dark
 * mode, as logos do.
 *
 * These are recognisable pictures, not UI icons: use them where a type or a
 * source is chosen, never as buttons or status.
 */

type MarkProps = React.SVGProps<SVGSVGElement>

const fill = (token: string) => ({ fill: `var(--mark-${token})` })

/** Microsoft Teams, in the style of its product icon: a "T" tile before two people. */
export function TeamsLogo({ className, ...props }: MarkProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Microsoft Teams" {...props}>
      <circle cx="27" cy="8.5" r="3.2" style={fill('indigo-light')} />
      <rect x="22.5" y="13" width="9" height="11" rx="3.5" style={fill('indigo-light')} />
      <circle cx="18.5" cy="6.5" r="4.5" style={fill('indigo')} />
      <rect x="11" y="12.5" width="15" height="15" rx="4" style={fill('indigo')} />
      <rect x="1" y="8" width="17" height="17" rx="2.5" style={fill('indigo-deep')} />
      <path d="M5 12.2h9v2.4h-3.3V21H8.3v-6.4H5z" style={{ fill: 'white' }} />
    </svg>
  )
}

/**
 * External collaboration: a handshake in blue, the arms in a deeper blue.
 * Based on the Lucide handshake outline (the app's icon set), drawn bold and
 * cropped to fill the same square as the other marks.
 */
export function HandshakeMark({ className, ...props }: MarkProps) {
  const stroke = (token: string) =>
    ({
      fill: 'none',
      stroke: `var(--mark-${token})`,
      strokeWidth: 2.2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }) as const
  return (
    <svg viewBox="1 1.5 22 21" className={className} role="img" aria-label="External collaboration" {...props}>
      <path d="m21 3 1 11h-2" style={stroke('blue-deep')} />
      <path d="M3 4h8" style={stroke('blue-deep')} />
      <path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" style={stroke('blue')} />
      <path d="m11 17 2 2a1 1 0 1 0 3-3" style={stroke('blue')} />
      <path
        d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"
        style={stroke('blue')}
      />
    </svg>
  )
}

/** GADD (Global Advisory) deal sites: the deal team, two people in blue. */
export function GaddMark({ className, ...props }: MarkProps) {
  const edge = { stroke: 'var(--card)', strokeWidth: 1.4 } as const
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Global Advisory deal site" {...props}>
      <circle cx="22" cy="10" r="4.6" style={fill('blue-deep')} />
      <path d="M13 26a9 8 0 0 1 18 0v2H13z" style={fill('blue-deep')} />
      <circle cx="11.5" cy="11.5" r="5.4" style={{ ...fill('blue'), ...edge }} />
      <path d="M1 28.5a10.5 9.5 0 0 1 21 0V30H1z" style={{ ...fill('blue'), ...edge }} />
    </svg>
  )
}

/** Five Arrows deal sites: an investment chart, three bars in blue. */
export function FiveArrowsMark({ className, ...props }: MarkProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Five Arrows deal site" {...props}>
      <rect x="4.5" y="14" width="6" height="14" rx="1.6" style={fill('blue-light')} />
      <rect x="13" y="4" width="6" height="24" rx="1.6" style={fill('blue')} />
      <rect x="21.5" y="10" width="6" height="18" rx="1.6" style={fill('blue')} />
      <rect x="2.5" y="28.6" width="27" height="1.6" rx=".8" style={fill('slate')} opacity={0.35} />
    </svg>
  )
}

/** An Azure file share: a folder with a cloud. */
export function FileShareMark({ className, ...props }: MarkProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Azure file share" {...props}>
      <path d="M2 7.5a2 2 0 0 1 2-2h7.2l3 3H28a2 2 0 0 1 2 2V23a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" style={fill('amber-deep')} />
      <path d="M2 12h28v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" style={fill('amber')} />
      <path
        d="M19.5 30h8.2a3.6 3.6 0 0 0 .5-7.2 5 5 0 0 0-9.5 1.5 2.9 2.9 0 0 0 .8 5.7z"
        style={{ ...fill('blue'), stroke: 'var(--card)', strokeWidth: 1.6 }}
      />
    </svg>
  )
}

/** On-premises: a server rack with status lights. */
export function OnPremisesMark({ className, ...props }: MarkProps) {
  const slot = { stroke: 'white', strokeWidth: 1.6, strokeLinecap: 'round' } as const
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="On-premises server" {...props}>
      <rect x="4" y="3" width="24" height="11.5" rx="2.5" style={fill('slate')} />
      <rect x="4" y="17.5" width="24" height="11.5" rx="2.5" style={fill('slate')} />
      <circle cx="9.5" cy="8.75" r="1.8" style={{ fill: 'var(--success)' }} />
      <circle cx="9.5" cy="23.25" r="1.8" style={fill('blue-light')} />
      <path d="M15 8.75h8M15 23.25h8" {...slot} />
    </svg>
  )
}

/** DMS workspace: a stack of governed documents. */
function DmsMark(props: MarkProps) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden {...props}>
      <rect x="10" y="3.5" width="17" height="21" rx="2.5" fill="var(--color-primary)" opacity="0.35" />
      <rect x="5.5" y="7.5" width="17" height="21" rx="2.5" fill="var(--color-primary)" />
      <path d="M9.5 14h9M9.5 18h9M9.5 22h5.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** The mark for a workspace type, by the catalogue's type name. */
export const workspaceTypeMarks: Record<string, (props: MarkProps) => React.JSX.Element> = {
  'SharePoint Site': SharePointLogo,
  'Microsoft Team': TeamsLogo,
  'External Collaboration': HandshakeMark,
  'GADD Deal Site': GaddMark,
  'Five Arrows Deal Site': FiveArrowsMark,
  'DMS Workspace': DmsMark,
}

export function WorkspaceTypeMark({ type, ...props }: MarkProps & { type: string }) {
  const Mark = workspaceTypeMarks[type] ?? SharePointLogo
  return <Mark {...props} />
}

/** Each workspace type's short label and chip tint, for Type columns and fields. */
const typeChip: Record<string, { label: string; tint: string }> = {
  'SharePoint Site': { label: 'SharePoint', tint: 'bg-teal-muted text-teal' },
  'Microsoft Team': { label: 'Teams', tint: 'bg-governance-muted text-governance' },
  'External Collaboration': { label: 'External', tint: 'bg-brand-muted text-primary' },
  'GADD Deal Site': { label: 'GADD', tint: 'bg-brand-muted text-primary' },
  'Five Arrows Deal Site': { label: 'Five Arrows', tint: 'bg-brand-muted text-primary' },
  'DMS Workspace': { label: 'DMS', tint: 'bg-brand-muted text-primary' },
}

export const workspaceTypeLabel = (type: string) => typeChip[type]?.label ?? type

/**
 * The one place a row identifies its workspace type: the type's mark and a
 * short label, on a soft tint. Never shown beside the workspace name as well.
 */
export function WorkspaceTypeChip({
  type,
  size = 'md',
  full = false,
}: {
  type: string
  size?: 'sm' | 'md'
  /** The full type name instead of the short label, for detail fields. */
  full?: boolean
}) {
  const view = typeChip[type] ?? { label: type, tint: 'bg-muted text-foreground/85' }
  return (
    <span
      title={type}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-md font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-5 px-1.5 text-[11px]' : 'h-7 px-2.5 text-[13px]',
        view.tint,
      )}
    >
      <WorkspaceTypeMark type={type} className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden />
      {full ? type : view.label}
    </span>
  )
}
