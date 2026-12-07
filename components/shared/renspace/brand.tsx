import { cn } from '@/lib/utils'
import { RENSPACE } from '@/lib/renspace'

/**
 * The RenSpace name as lettering: "Ren" in the surface's text colour, "Space"
 * in the brand accent. On dark surfaces the accent is Cyan (8:1 or better on
 * the navies); on light surfaces cyan is under 2:1, so it is Primary Blue.
 * One text node per half, so it is read and copied as "RenSpace".
 */
export function RenSpaceLettering({ tone, className }: { tone: 'light' | 'dark'; className?: string }) {
  return (
    <span className={cn('font-semibold tracking-tight', className)} aria-label={RENSPACE.name}>
      <span aria-hidden>Ren</span>
      <span aria-hidden className={tone === 'dark' ? 'text-rs-cyan' : 'text-primary'}>
        Space
      </span>
    </span>
  )
}

/**
 * The RenSpace mark for the navigation: two overlapping workspaces on Secondary
 * Navy. Decorative; the name is always beside it or in a tooltip.
 */
export function RenSpaceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn('size-6 shrink-0', className)}>
      <rect width="24" height="24" rx="5" style={{ fill: 'var(--rs-navy-secondary)' }} />
      <rect x="5" y="5" width="9.5" height="9.5" rx="2" fill="none" strokeWidth="1.6" style={{ stroke: 'var(--rs-cyan)' }} opacity="0.55" />
      <rect x="9.5" y="9.5" width="9.5" height="9.5" rx="2" strokeWidth="1.6" style={{ stroke: 'var(--rs-cyan)', fill: 'var(--rs-navy-secondary)' }} />
    </svg>
  )
}

/** "Powered by RENORYS" and the strapline: RenSpace is a RENORYS service, never a product of its own. */
export function RenSpaceFooter({ className }: { className?: string }) {
  return (
    <p className={cn('text-center text-xs text-muted-foreground', className)} data-testid="renspace-footer">
      {RENSPACE.attribution} <span aria-hidden>·</span> {RENSPACE.strapline}
    </p>
  )
}
