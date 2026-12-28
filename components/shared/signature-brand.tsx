import { cn } from '@/lib/utils'
import { RenorysMark } from '@/components/shared/polaris-mark'

/**
 * The RENORYS brand block, the same in all four themes (28 Dec 2026, branding refinement):
 * - the original blue RENORYS shield (`mark-dark`, the official artwork, unchanged), in every theme, the
 *   Signature themes included (the golden shield is no longer used);
 * - "RENORYS" in the clean Signature typography, then the chevron in the theme's accent: blue in Classic and
 *   Modern, golden in Signature Light and Dark (`--brand-accent`, app/globals.css);
 * - the tagline CREATE. GOVERN. PROTECT. in the same accent.
 * One size and spacing everywhere: a 40 px shield, 22 px letters, the tagline beneath. Collapsed to icons,
 * the shield alone, centred. All four themes have a navy navigation rail, so the letters are white.
 */
export function RenorysBrand({ className }: { className?: string }) {
  return (
    <div
      className={cn('flex items-center gap-2 group-data-[collapsible=icon]:justify-center', className)}
      data-testid="renorys-brand"
    >
      <RenorysMark tone="dark" className="size-10 shrink-0 group-data-[collapsible=icon]:size-9" />
      <div className="grid min-w-0 flex-1 gap-1 leading-none group-data-[collapsible=icon]:hidden">
        <span className="flex items-center gap-1.5 text-[22px] font-extrabold tracking-[-0.01em] text-white">
          RENORYS
          <Chevron className="h-[13px] w-auto" />
        </span>
        <span className="truncate text-[9.5px] font-bold tracking-[0.06em]" style={{ color: 'var(--brand-accent)' }}>
          CREATE. GOVERN. PROTECT.
        </span>
      </div>
    </div>
  )
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 10 16" aria-hidden className={className} style={{ color: 'var(--brand-accent)' }}>
      <path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The Signature themes' name for the brand block, kept for existing callers. */
export const SignatureBrand = RenorysBrand

/**
 * The lettering inline in a heading ("Welcome to RENORYS"), in every theme: the letters in the text colour and
 * the chevron in the theme's accent, sized by the heading's font.
 */
export function RenorysWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-[0.12em] font-extrabold tracking-[-0.01em]', className)}>
      RENORYS
      <Chevron className="h-[0.62em] w-auto self-center" />
    </span>
  )
}

/** Kept for existing callers. */
export const SignatureWordmark = RenorysWordmark
