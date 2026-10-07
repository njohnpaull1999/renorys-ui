'use client'

import { useId } from 'react'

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
          <stop offset="0" stopColor="#1e8fff" />
          <stop offset=".55" stopColor="#3cc6a8" />
          <stop offset="1" stopColor="#7fd34f" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff8c3b" />
          <stop offset=".5" stopColor="#f2457f" />
          <stop offset="1" stopColor="#8c4be0" />
        </linearGradient>
      </defs>
      <path d="M16.5 5H30c3.2 0 5.8 2.1 6.6 5.2L41 27H24.6c-3.2 0-5.9-2.1-6.7-5.2L13.6 9C13 6.9 14.4 5 16.5 5z" fill={`url(#${id}a)`} />
      <path d="M31.5 43H18c-3.2 0-5.8-2.1-6.6-5.2L7 21h16.4c3.2 0 5.9 2.1 6.7 5.2L34.4 39c.6 2.1-.8 4-2.9 4z" fill={`url(#${id}b)`} opacity=".95" />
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
