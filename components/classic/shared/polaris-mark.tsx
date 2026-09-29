// Polaris Classic: the origin/master version of components/shared/polaris-mark.tsx, kept for the Classic theme.
import { cn } from '@/lib/utils'

/**
 * The Polaris mark — the same four-point star as the browser tab icon
 * (`app/icon.svg`). Identifies the product and its assistant; replaces the
 * generic "AI sparkle" (docs/design-system.md → Icons, rule 6).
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
      <svg viewBox="0 0 24 24" className="size-[62%]" fill="currentColor">
        <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
      </svg>
    </span>
  )
}
