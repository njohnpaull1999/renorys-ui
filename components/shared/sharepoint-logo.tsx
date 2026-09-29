import type * as React from 'react'

/**
 * The SharePoint product mark, in the style of Microsoft's SharePoint icon: a
 * letter tile over three overlapping circles.
 *
 * Drawn inline rather than taken from a package (the project has no Fluent
 * icon set, and Fluent's UI icons don't include product logos). Colours come
 * from the `--mark-sp-*` tokens (app/globals.css), SharePoint's own deep teal, teal and
 * light teal, so the design system's
 * no-raw-colour rule holds.
 */
export function SharePointLogo({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="SharePoint" {...props}>
      <circle cx="18" cy="10.5" r="9.5" style={{ fill: 'var(--mark-sp-dark)' }} />
      <circle cx="22.5" cy="18.5" r="8" style={{ fill: 'var(--mark-sp-mid)' }} />
      <circle cx="18.5" cy="25.5" r="6.5" style={{ fill: 'var(--mark-sp-light)' }} />
      <rect x="1" y="7.5" width="17" height="17" rx="2.5" style={{ fill: 'var(--mark-sp-tile)' }} />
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
