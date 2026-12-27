import { cn } from '@/lib/utils'
import { RenorysMark } from '@/components/shared/polaris-mark'

/**
 * The Signature themes' brand block (docs/design/signature-themes.md): the official RENORYS shield,
 * unchanged, beside the Signature lettering ("RENORYS" in the Signature typeface with a golden
 * chevron) and the tagline. Only shown while Signature Light or Signature Dark is chosen; the
 * Classic and Modern logos are untouched.
 *
 * The navigation rail is deep navy in both Signature themes. The shield is the official artwork in gold
 * (`mark-gold`, the dark-background shield recoloured, shape unchanged; requested 27 Dec 2026), matching
 * the golden chevron and tagline. Collapsed to icons, the shield alone, centred.
 */
export function SignatureBrand({ className }: { className?: string }) {
  return (
    <div
      className={cn('flex items-center gap-2 group-data-[collapsible=icon]:justify-center', className)}
      data-testid="signature-brand"
    >
      <RenorysMark tone="gold" className="size-10 group-data-[collapsible=icon]:size-9" />
      <div className="grid min-w-0 flex-1 gap-1 leading-none group-data-[collapsible=icon]:hidden">
        <span className="flex items-center gap-1.5 text-[22px] font-extrabold tracking-[-0.01em] text-white">
          RENORYS
          <svg viewBox="0 0 10 16" aria-hidden className="h-[13px] w-auto" style={{ color: 'var(--sig-gold)' }}>
            <path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="truncate text-[9.5px] font-bold tracking-[0.06em]" style={{ color: 'var(--sig-gold)' }}>
          CREATE. GOVERN. PROTECT.
        </span>
      </div>
    </div>
  )
}

/**
 * The Signature lettering inline in a heading ("Welcome to RENORYS"): the letters in the text colour
 * and the golden chevron, sized by the heading's font.
 */
export function SignatureWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-[0.12em] font-extrabold tracking-[-0.01em]', className)}>
      RENORYS
      <svg viewBox="0 0 10 16" aria-hidden className="h-[0.62em] w-auto self-center" style={{ color: 'var(--sig-gold)' }}>
        <path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}
