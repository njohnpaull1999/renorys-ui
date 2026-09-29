// Polaris Classic: the origin/master version of components/shared/sharepoint-logo.tsx, kept for the Classic theme.
import type * as React from 'react'

/**
 * The SharePoint product mark, in the style of Microsoft's SharePoint icon: a
 * letter tile over three overlapping circles.
 *
 * Drawn inline rather than taken from a package (the project has no Fluent
 * icon set, and Fluent's UI icons don't include product logos). Colours come
 * from the `teal` theme token, which is close to SharePoint's own teal, so the
 * design system's no-raw-colour rule holds.
 */
export function SharePointLogo({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  const shade = (pct: number) => `color-mix(in oklch, var(--teal) ${pct}%, white)`
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="SharePoint" {...props}>
      <circle cx="18" cy="10.5" r="9.5" style={{ fill: 'var(--teal)' }} />
      <circle cx="22.5" cy="18.5" r="8" style={{ fill: shade(75) }} />
      <circle cx="18.5" cy="25.5" r="6.5" style={{ fill: shade(50) }} />
      <rect x="1" y="7.5" width="17" height="17" rx="2" style={{ fill: 'color-mix(in oklch, var(--teal) 80%, black)' }} />
      <text
        x="9.5"
        y="20.6"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fontFamily="inherit"
        style={{ fill: 'white' }}
      >
        S
      </text>
    </svg>
  )
}
