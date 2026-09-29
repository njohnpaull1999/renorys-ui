import type * as React from 'react'

/**
 * Spot illustrations for the archive forms, drawn inline so they stay sharp
 * and take their colours from the theme. Decorative: hidden from assistive
 * technology.
 */

type Props = React.SVGProps<SVGSVGElement>

/** Microsoft 365 Archive: a document going into a blue archive box, on a soft cloud. */
export function ArchiveBoxIllustration({ className, ...props }: Props) {
  return (
    <svg viewBox="0 0 200 170" className={className} aria-hidden {...props}>
      <ellipse cx="100" cy="92" rx="88" ry="70" style={{ fill: 'var(--brand-muted)' }} />
      <circle cx="46" cy="70" r="30" style={{ fill: 'var(--brand-muted)' }} />
      <circle cx="154" cy="60" r="26" style={{ fill: 'var(--brand-muted)' }} />
      <path d="M36 44l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" style={{ fill: 'var(--mark-blue-light)' }} />
      <path d="M40 124l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" style={{ fill: 'var(--mark-blue-light)' }} />
      {/* The document, rising out of the box. */}
      <rect x="72" y="30" width="52" height="64" rx="6" style={{ fill: 'var(--card)', stroke: 'var(--mark-blue-light)', strokeWidth: 2 }} />
      <path d="M112 30v12h12" style={{ fill: 'none', stroke: 'var(--mark-blue-light)', strokeWidth: 2 }} />
      {[48, 58, 68].map((y) => (
        <rect key={y} x="82" y={y} width={y === 68 ? 22 : 32} height="5" rx="2.5" style={{ fill: 'var(--mark-blue-light)' }} />
      ))}
      {/* The box. */}
      <path d="M58 82h84l-6 64a8 8 0 0 1-8 7H72a8 8 0 0 1-8-7z" style={{ fill: 'var(--mark-blue)' }} />
      <rect x="54" y="74" width="92" height="16" rx="5" style={{ fill: 'var(--primary)' }} />
      <rect x="84" y="106" width="32" height="12" rx="6" style={{ fill: 'none', stroke: 'white', strokeWidth: 4 }} />
      <ellipse cx="100" cy="160" rx="46" ry="4" style={{ fill: 'var(--foreground)' }} opacity={0.06} />
    </svg>
  )
}

/** Azure Blob storage: a blue "BLOB" cylinder with a document and an upward arrow. */
export function BlobIllustration({ className, ...props }: Props) {
  return (
    <svg viewBox="0 0 200 170" className={className} aria-hidden {...props}>
      <ellipse cx="100" cy="100" rx="90" ry="62" style={{ fill: 'var(--brand-muted)' }} />
      <circle cx="40" cy="96" r="22" style={{ fill: 'var(--brand-muted)' }} />
      <circle cx="162" cy="92" r="24" style={{ fill: 'var(--brand-muted)' }} />
      {/* The arrow: content going up into storage. */}
      <path d="M118 44V16" style={{ stroke: 'var(--mark-blue)', strokeWidth: 9, strokeLinecap: 'round' }} />
      <path d="M103 30l15-17 15 17z" style={{ fill: 'var(--mark-blue)' }} />
      {/* The cylinder. */}
      <path d="M58 70v70c0 9 19 16 42 16s42-7 42-16V70z" style={{ fill: 'var(--mark-blue)' }} />
      <ellipse cx="100" cy="70" rx="42" ry="13" style={{ fill: 'var(--mark-blue-light)' }} />
      <text
        x="100"
        y="128"
        textAnchor="middle"
        fontSize="18"
        fontWeight="800"
        fontFamily="var(--font-sans)"
        letterSpacing="1"
        style={{ fill: 'white' }}
      >
        BLOB
      </text>
      {/* The document, going in. */}
      <rect x="80" y="36" width="34" height="42" rx="4" style={{ fill: 'var(--card)', stroke: 'var(--mark-blue-light)', strokeWidth: 2 }} />
      {[46, 54, 62].map((y) => (
        <rect key={y} x="86" y={y} width={y === 62 ? 14 : 22} height="4" rx="2" style={{ fill: 'var(--mark-blue-light)' }} />
      ))}
    </svg>
  )
}
