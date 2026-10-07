'use client'

import { useId } from 'react'

import { cn } from '@/lib/utils'

/**
 * Microsoft 365 product-style icons for RenOrisX feature cards and navigation:
 * Fluent-like shapes in each product's colours, drawn as SVG so they stay
 * sharp at any size. They stand for the Microsoft product a feature governs;
 * RenOrisX's own marks (logo, star) are elsewhere and unchanged.
 */

type IconProps = { className?: string; title?: string }

function Svg({ className, title, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  )
}

/** SharePoint: three overlapping circles behind a green "S" tile. */
export function SharePointIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b6a5f" />
          <stop offset="1" stopColor="#03787c" />
        </linearGradient>
      </defs>
      <circle cx="28" cy="16" r="12" fill="#036c70" />
      <circle cx="34" cy="27" r="10" fill="#1a9ba1" />
      <circle cx="27" cy="36" r="8" fill="#37c6d0" />
      <rect x="4" y="13" width="22" height="22" rx="4" fill={`url(#${id}a)`} />
      <path
        d="M11.3 28.4c.9.7 2.1 1.1 3.4 1.1 1.4 0 2.2-.6 2.2-1.5 0-.8-.6-1.2-2.2-1.8-2.2-.8-3.4-1.8-3.4-3.6 0-2.1 1.8-3.6 4.4-3.6 1.3 0 2.4.3 3.1.7l-.6 1.9c-.5-.3-1.4-.7-2.6-.7-1.3 0-1.9.7-1.9 1.4 0 .9.7 1.2 2.4 1.9 2.3.9 3.3 2 3.3 3.7 0 2.1-1.6 3.8-4.8 3.8-1.4 0-2.8-.4-3.5-.8z"
        fill="#fff"
      />
    </Svg>
  )
}

/** Microsoft Teams: purple "T" tile with its two people. */
export function TeamsIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5a62c3" />
          <stop offset="1" stopColor="#3d44a8" />
        </linearGradient>
      </defs>
      <circle cx="35" cy="12" r="5" fill="#7b83eb" />
      <rect x="28" y="19" width="16" height="17" rx="5" fill="#7b83eb" />
      <circle cx="24" cy="10" r="6" fill="#5059c9" />
      <rect x="15" y="17" width="20" height="23" rx="6" fill="#5059c9" />
      <rect x="4" y="13" width="22" height="22" rx="4" fill={`url(#${id}a)`} />
      <path d="M9.5 18.5h11v2.6h-4.1V30h-2.8v-8.9H9.5z" fill="#fff" />
    </Svg>
  )
}

/** Power Platform: the magenta-to-purple folded diamond. */
export function PowerPlatformIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e84a8a" />
          <stop offset="1" stopColor="#b02fa8" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8a2fbf" />
          <stop offset="1" stopColor="#4b1f9e" />
        </linearGradient>
      </defs>
      <path d="M17 4h21a3 3 0 0 1 2.6 4.5L32 24H11.4a3 3 0 0 1-2.6-4.5l5.6-14A3 3 0 0 1 17 4z" fill={`url(#${id}a)`} />
      <path d="M11.4 24H32l-8.6 15.5A3 3 0 0 1 20.8 41H10a3 3 0 0 1-2.6-4.5z" fill={`url(#${id}b)`} />
    </Svg>
  )
}

/** Microsoft Copilot: the multicolour ribbon. */
export function CopilotIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f6cbd" />
          <stop offset=".45" stopColor="#1fa5e8" />
          <stop offset="1" stopColor="#38c88a" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffb02e" />
          <stop offset=".45" stopColor="#f2457f" />
          <stop offset="1" stopColor="#8c4be0" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b8def" stopOpacity=".9" />
          <stop offset="1" stopColor="#c04ad6" stopOpacity=".9" />
        </linearGradient>
      </defs>
      <path d="M17.2 4h13c3.4 0 6.2 2.2 7 5.4l4.3 16.9c.3 1.3-.6 2.5-1.9 2.5H25.4c-3.4 0-6.3-2.3-7.1-5.6L12.9 8.6C12.3 6.2 14.6 4 17.2 4z" fill={`url(#${id}a)`} />
      <path d="M30.8 44h-13c-3.4 0-6.2-2.2-7-5.4L6.5 21.7c-.3-1.3.6-2.5 1.9-2.5h14.2c3.4 0 6.3 2.3 7.1 5.6l5.4 14.6c.6 2.4-1.7 4.6-4.3 4.6z" fill={`url(#${id}b)`} />
      <path d="M18.6 19.2h4c3.4 0 6.3 2.3 7.1 5.6l.7 1.9c-1.4 1.3-3.2 2.1-5 2.1-3.4 0-6.3-2.3-7.1-5.6z" fill={`url(#${id}c)`} />
    </Svg>
  )
}

/** Copilot Studio / AI agents: overlapping blue rounded tiles. */
export function AgentIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3ea2ff" />
          <stop offset="1" stopColor="#0f5fd6" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1fc5e6" />
          <stop offset="1" stopColor="#1478d4" />
        </linearGradient>
      </defs>
      <rect x="18" y="5" width="24" height="22" rx="7" fill={`url(#${id}b)`} />
      <rect x="6" y="17" width="26" height="25" rx="8" fill={`url(#${id}a)`} />
      <circle cx="14.5" cy="29" r="2.4" fill="#fff" />
      <circle cx="23.5" cy="29" r="2.4" fill="#fff" />
    </Svg>
  )
}

/** Azure Storage: a blue stacked cylinder. */
export function AzureStorageIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0f6cd8" />
          <stop offset="1" stopColor="#3b97f0" />
        </linearGradient>
      </defs>
      <path d="M8 11c0-3.3 7.2-6 16-6s16 2.7 16 6v26c0 3.3-7.2 6-16 6S8 40.3 8 37z" fill={`url(#${id}a)`} />
      <ellipse cx="24" cy="11" rx="16" ry="6" fill="#7cc0ff" />
      <path d="M8 20c0 3.3 7.2 6 16 6s16-2.7 16-6M8 29c0 3.3 7.2 6 16 6s16-2.7 16-6" fill="none" stroke="#cfe7ff" strokeWidth="2.2" />
    </Svg>
  )
}

/** Migration: two opposing blue arrows. */
export function MigrationIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 15h27l-6-6 2.8-2.8L42.6 17 31.8 27.8 29 25l6-6H8z" fill="#1673e6" />
      <path d="M40 33H13l6 6-2.8 2.8L5.4 31l10.8-10.8L19 23l-6 6h27z" fill="#3b97f0" />
    </Svg>
  )
}

/** OneDrive: the blue cloud (banner imagery). */
export function OneDriveIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#28a8ea" />
          <stop offset="1" stopColor="#0364b8" />
        </linearGradient>
      </defs>
      <path d="M19 15a11 11 0 0 1 19.6 5.2A8.5 8.5 0 0 1 38 37H12a9 9 0 0 1-1.5-17.9A11 11 0 0 1 19 15z" fill={`url(#${id}a)`} />
    </Svg>
  )
}

/** Power Platform environment: green stacked layers. */
export function EnvironmentIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M24 6 42 14.5 24 23 6 14.5z" fill="#2fb36b" />
      <path d="M6 22.5 24 31l18-8.5-5.2-2.4L24 26.2 11.2 20.1z" fill="#1f9d57" />
      <path d="M6 30.5 24 39l18-8.5-5.2-2.4L24 34.2 11.2 28.1z" fill="#16804a" />
    </Svg>
  )
}

/** Power Apps: a magenta-to-purple app window. */
export function AppsIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e84a8a" />
          <stop offset="1" stopColor="#8a2fbf" />
        </linearGradient>
      </defs>
      <rect x="5" y="7" width="38" height="34" rx="7" fill={`url(#${id}a)`} />
      <rect x="10" y="17" width="28" height="19" rx="3" fill="#fff" opacity=".92" />
      <circle cx="11.5" cy="12" r="1.8" fill="#fff" />
      <circle cx="17" cy="12" r="1.8" fill="#fff" />
    </Svg>
  )
}

/** Power Automate flows: two blue chevrons. */
export function FlowsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 8h16l12 16-12 16H6l12-16z" fill="#0f6cbd" />
      <path d="M22 8h12l10 16-10 16H22l12-16z" fill="#4aa3f0" />
    </Svg>
  )
}

/** Governance: a blue shield with a check. */
export function GovernanceIcon(props: IconProps) {
  const id = useId()
  return (
    <Svg {...props}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4aa3f0" />
          <stop offset="1" stopColor="#1f5fd6" />
        </linearGradient>
      </defs>
      <path d="M24 4 40 10v12c0 10.5-6.8 18.4-16 22-9.2-3.6-16-11.5-16-22V10z" fill={`url(#${id}a)`} />
      <path d="m16.5 24 5 5 10-10" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

/** Workspaces: a blue tile grid. */
export function WorkspacesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="6" y="6" width="16" height="16" rx="4" fill="#0f6cbd" />
      <rect x="26" y="6" width="16" height="16" rx="4" fill="#4aa3f0" />
      <rect x="6" y="26" width="16" height="16" rx="4" fill="#4aa3f0" />
      <rect x="26" y="26" width="16" height="16" rx="4" fill="#038387" />
    </Svg>
  )
}

/** Administration: a slate gear. */
export function AdminIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M27.5 4l1.2 5a15 15 0 0 1 4 2.3l4.9-1.6 3.5 6.1-3.8 3.4a15 15 0 0 1 0 4.6l3.8 3.4-3.5 6.1-4.9-1.6a15 15 0 0 1-4 2.3l-1.2 5h-7l-1.2-5a15 15 0 0 1-4-2.3l-4.9 1.6-3.5-6.1 3.8-3.4a15 15 0 0 1 0-4.6L6.9 19.8l3.5-6.1 4.9 1.6a15 15 0 0 1 4-2.3l1.2-5z"
        fill="#7c8ba1"
      />
      <circle cx="24" cy="24" r="6.5" fill="#fff" />
    </Svg>
  )
}

/**
 * The supplied Microsoft 365 product artwork (public/brand/renorisx), cut from
 * the approved icon sheet. Used wherever an exact product icon is wanted.
 */
export type BrandArt =
  | 'copilot'
  | 'power-platform'
  | 'agent'
  | 'apps'
  | 'flows'
  | 'azure-storage'
  | 'sharepoint-365'
  | 'teams-365'
  | 'onedrive'
  | 'migration'

export function brandIcon(name: BrandArt) {
  function BrandIcon({ className }: { className?: string }) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static brand asset
      <img
        src={`/brand/renorisx/${name}.png`}
        alt=""
        aria-hidden
        className={cn('size-[18px] shrink-0 object-contain', className)}
      />
    )
  }
  BrandIcon.displayName = `BrandIcon(${name})`
  return BrandIcon
}

export const CopilotArt = brandIcon('copilot')
export const PowerPlatformArt = brandIcon('power-platform')
export const AgentArt = brandIcon('agent')
export const AppsArt = brandIcon('apps')
export const FlowsArt = brandIcon('flows')
export const AzureStorageArt = brandIcon('azure-storage')
export const SharePointArt = brandIcon('sharepoint-365')
export const TeamsArt = brandIcon('teams-365')
export const OneDriveArt = brandIcon('onedrive')

/** Operations: two blue sync arrows (heading mark, distinct from the Migrations item). */
export function OperationsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M38.5 18A15 15 0 0 0 11.3 13l-3-3V20h10l-3.9-3.9A10.5 10.5 0 0 1 33.9 18z" fill="#0f6cbd" />
      <path d="M9.5 30a15 15 0 0 0 27.2 5l3 3V28h-10l3.9 3.9A10.5 10.5 0 0 1 14.1 30z" fill="#4aa3f0" />
    </Svg>
  )
}

/** Administration: a slate building (heading mark, distinct from the Settings gear). */
export function AdministrationIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M24 5 42 14v4H6v-4z" fill="#8796ad" />
      <rect x="9" y="20" width="5" height="16" rx="1.5" fill="#7c8ba1" />
      <rect x="18" y="20" width="5" height="16" rx="1.5" fill="#7c8ba1" />
      <rect x="27" y="20" width="5" height="16" rx="1.5" fill="#7c8ba1" />
      <rect x="36" y="20" width="5" height="16" rx="1.5" fill="#7c8ba1" />
      <rect x="6" y="38" width="36" height="5" rx="1.5" fill="#8796ad" />
    </Svg>
  )
}
