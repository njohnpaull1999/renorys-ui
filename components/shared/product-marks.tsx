import type * as React from 'react'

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

/** External collaboration: a solid handshake between two cuffs. */
export function HandshakeMark({ className, ...props }: MarkProps) {
  const line = { stroke: 'white', strokeWidth: 1.4, strokeLinecap: 'round', fill: 'none' } as const
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="External collaboration" {...props}>
      <path d="M1 12.5 5.5 9.5 11.5 20.5 7 23.5z" style={fill('orange-deep')} />
      <path d="M31 12.5 26.5 9.5 20.5 20.5 25 23.5z" style={fill('orange-deep')} />
      <path
        d="M7.5 12.5 13 9.2c1.8-1 3.9-1 5.7 0l6.3 3.4-5.2 9.4c-.9 1.5-2.7 1.9-4.1.9l-5.6-4.2z"
        style={fill('orange')}
      />
      <path d="M12.4 13.4 16 11.2l4.6 2.8" {...line} />
      <path d="M12.6 18.6l2.2 1.7M14.6 16.6l2.6 2M16.8 14.8l2.5 2" {...line} />
    </svg>
  )
}

/** GADD (Global Advisory) deal sites: the deal team, three people in rose. */
export function GaddMark({ className, ...props }: MarkProps) {
  const edge = { stroke: 'var(--card)', strokeWidth: 1.4 } as const
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Global Advisory deal site" {...props}>
      <circle cx="8" cy="10.5" r="3.6" style={fill('rose-light')} />
      <path d="M1.5 25.5a6.5 6 0 0 1 13 0V27h-13z" style={fill('rose-light')} />
      <circle cx="24" cy="10.5" r="3.6" style={fill('rose-light')} />
      <path d="M17.5 25.5a6.5 6 0 0 1 13 0V27h-13z" style={fill('rose-light')} />
      <circle cx="16" cy="12" r="4.6" style={{ ...fill('rose'), ...edge }} />
      <path d="M7.5 28.5a8.5 7.5 0 0 1 17 0V30h-17z" style={{ ...fill('rose'), ...edge }} />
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

/** The mark for a workspace type, by the catalogue's type name. */
export const workspaceTypeMarks: Record<string, (props: MarkProps) => React.JSX.Element> = {
  'SharePoint Site': SharePointLogo,
  'Microsoft Team': TeamsLogo,
  'External Collaboration': HandshakeMark,
  'GADD Deal Site': GaddMark,
  'Five Arrows Deal Site': FiveArrowsMark,
}

export function WorkspaceTypeMark({ type, ...props }: MarkProps & { type: string }) {
  const Mark = workspaceTypeMarks[type] ?? SharePointLogo
  return <Mark {...props} />
}
