import { cn } from '@/lib/utils'

/**
 * The PolarisX mark: an eight-point compass star, four slim cardinal points
 * over four short diagonals. The vector source is
 * `public/brand/polarisx-mark.svg`; it is inlined here so it takes its colour
 * from `currentColor`.
 */
function MarkPaths() {
  return (
    <>
      <path d="M12 .75 13.5 10.5 23.25 12 13.5 13.5 12 23.25 10.5 13.5.75 12 10.5 10.5Z" />
      <path
        fillOpacity={0.5}
        d="M12 10.35 16.6 7.4 13.65 12 16.6 16.6 12 13.65 7.4 16.6 10.35 12 7.4 7.4Z"
      />
    </>
  )
}

/**
 * The full-colour logo star, for product identity (the navigation header,
 * expanded and collapsed), after the approved logo artwork: four long
 * cardinal points and four short diagonals, each split along its ridge into
 * a light and a deep facet.
 *
 * Fixed geometry, solid fills and no overlapping transparency, so it renders
 * crisply at small sizes. Colours: the `--mark-star-*` tokens. The raster cut
 * of the artwork (`public/brand/polarisx-star*.png`) is kept for the favicon.
 */
const STAR = {
  // Cardinal points, clockwise from the top: [light facet, deep facet].
  cardinal: [
    ['M12 .5 10.35 10.35 12 12Z', 'M12 .5 13.65 10.35 12 12Z'],
    ['M23.5 12 13.65 10.35 12 12Z', 'M23.5 12 13.65 13.65 12 12Z'],
    ['M12 23.5 13.65 13.65 12 12Z', 'M12 23.5 10.35 13.65 12 12Z'],
    ['M.5 12 10.35 13.65 12 12Z', 'M.5 12 10.35 10.35 12 12Z'],
  ],
  // Diagonals, behind, clockwise from the top right: [light, deep].
  diagonal: [
    ['M18.6 5.4 12.9 9.4 12 12Z', 'M18.6 5.4 14.6 11.1 12 12Z'],
    ['M18.6 18.6 14.6 12.9 12 12Z', 'M18.6 18.6 12.9 14.6 12 12Z'],
    ['M5.4 18.6 11.1 14.6 12 12Z', 'M5.4 18.6 9.4 12.9 12 12Z'],
    ['M5.4 5.4 9.4 11.1 12 12Z', 'M5.4 5.4 11.1 9.4 12 12Z'],
  ],
} as const

export function PolarisXMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      shapeRendering="geometricPrecision"
      className={cn('size-6 shrink-0', className)}
    >
      {STAR.diagonal.map(([light, deep]) => (
        <g key={light}>
          <path d={light} style={{ fill: 'var(--mark-star)' }} />
          <path d={deep} style={{ fill: 'var(--mark-star-deep)' }} />
        </g>
      ))}
      {STAR.cardinal.map(([light, deep]) => (
        <g key={light}>
          <path d={light} style={{ fill: 'var(--mark-star-glow)' }} />
          <path d={deep} style={{ fill: 'var(--mark-star)' }} />
        </g>
      ))}
    </svg>
  )
}

/**
 * The wordmark: "Polaris" in the surface's text colour and the "X" in
 * Polaris blue, solid so it stays sharp.
 */
export function PolarisXWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-bold tracking-tight', className)}>
      REN<span style={{ color: 'var(--mark-star-x)' }}>O</span>RYS
    </span>
  )
}

/**
 * The mark on a brand tile. Identifies the PolarisX assistant in the
 * conversational flows; replaces the generic "AI sparkle"
 * (docs/design-system.md → Icons, rule 6).
 */
export function PolarisMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground', // design-ok: brand mark, not an icon tile
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-[64%]" fill="currentColor">
        <MarkPaths />
      </svg>
    </span>
  )
}

/**
 * The agreed RENORYS logo (public/brand/renorys/, cut from the supplied
 * artwork): the shield, and "RENORYS" (blue O) followed by the chevron.
 *
 * - `RenorysMark`: the shield. `tone="dark"` (default) is from the dark-background
 *   artwork, for the navy sidebars; `tone="light"` is the favicon's shield (from
 *   the white-background artwork, highlights kept solid), for light surfaces.
 * - `RenorysLettering`: `tone="dark"` (white letters, for the navy sidebar,
 *   from the dark-background artwork) or `tone="light"` (navy letters, for light
 *   surfaces). The chevron and blue O extend beyond the capitals, so it is sized
 *   by its capitals (`capHeight`); `baseline` sits them on the text baseline.
 */
/** `gold`: the same shield artwork recoloured golden for the Signature themes (`mark-gold.webp`, from `mark-dark`). */
export function RenorysMark({ tone = 'dark', className }: { tone?: 'light' | 'dark' | 'gold'; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static, pre-sized brand asset (images are unoptimized in next.config)
    <img
      src={`/brand/renorys/mark-${tone}.webp`}
      alt=""
      aria-hidden
      width={144}
      height={144}
      decoding="async"
      className={cn('shrink-0 object-contain', className)}
    />
  )
}

/** Capitals' height and baseline as fractions of each lettering image's height. */
const RENORYS_GEOMETRY = {
  light: { caps: 0.625, baseline: 0.834, width: 624 },
  dark: { caps: 0.597, baseline: 0.793, width: 611 },
} as const

export function RenorysLettering({
  tone,
  capHeight,
  baseline = false,
  className,
}: {
  tone: 'light' | 'dark'
  /** CSS length of the capitals, e.g. "14px" or "0.7em". */
  capHeight: string
  /** Sit the capitals on the text baseline (inline in a heading). */
  baseline?: boolean
  className?: string
}) {
  const g = RENORYS_GEOMETRY[tone]
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static, pre-sized brand asset (images are unoptimized in next.config)
    <img
      src={`/brand/renorys/wordmark-${tone}.webp`}
      alt="RENORYS"
      width={g.width}
      height={120}
      decoding="async"
      style={{
        height: `calc(${capHeight} / ${g.caps})`,
        ...(baseline ? { verticalAlign: `calc(-${capHeight} / ${g.caps} * ${1 - g.baseline})` } : {}),
      }}
      className={cn('inline-block w-auto shrink-0', className)}
    />
  )
}
