import { cn } from '@/lib/utils'

/**
 * The governance-network illustration (design/brand/renorys-homepage), cropped
 * to its artwork: the embedded welcome text is masked out and the left edge
 * fades to transparent. Versioned folder, cached for a year (next.config.mjs).
 */
const HERO = '/brand/renorys/hero-v2/governance-network'
const heroSet = (ext: string) => [480, 720, 960, 1372].map((w) => `${HERO}-${w}.${ext} ${w}w`).join(', ')
/** Screens that don't show the artwork get a 1px GIF instead of downloading it. */
const BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
/**
 * Where the box is narrower than the artwork (`sizes`), the cropped left edge
 * fades too, over up to 6rem: nothing when uncropped, so the artwork's own soft
 * edge and the SharePoint icon stay as they are.
 */
const edgeFade = (sizes: string) => ({
  maskImage: `linear-gradient(to right, transparent, black clamp(0px, calc((${sizes} - 100%) * 3), 6rem))`,
})

/**
 * The artwork on the right of a welcome banner, absolutely positioned at the
 * banner's full height (2.92:1), so the banner's size and text don't move.
 * object-cover crops from the left rather than squash it, keeping the shield
 * and the icons right of it.
 *
 * - `hiddenBelow`: the media query under which there's no room (a GIF is served).
 * - `className`: shows it (`hidden …:block`) and sets its width, clear of the text.
 * - `sizes`: its full width at the banner's height, for picking a variant.
 */
export function GovernanceHeroArt({
  hiddenBelow,
  className,
  sizes = '29rem',
}: {
  hiddenBelow: string
  className: string
  sizes?: string
}) {
  return (
    <picture>
      <source media={hiddenBelow} srcSet={BLANK_GIF} />
      <source type="image/avif" srcSet={heroSet('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={heroSet('webp')} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand artwork, pre-sized variants */}
      <img
        src={`${HERO}-960.webp`}
        alt=""
        aria-hidden
        width={1372}
        height={470}
        fetchPriority="high"
        style={edgeFade(sizes)}
        className={cn('pointer-events-none absolute inset-y-0 right-0 h-full object-cover object-right', className)}
      />
    </picture>
  )
}
