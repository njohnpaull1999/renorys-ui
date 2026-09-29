import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

/**
 * Status vocabulary (docs/design-system.md → Status). A status is a coloured
 * dot for scanning and a word for meaning — never colour alone.
 *
 * - `success` healthy, active, completed
 * - `warning` pending, needs attention soon
 * - `danger` a genuine policy, security or error state
 * - `info` in progress, informational
 * - `governance` certification and recertification (purple)
 * - `neutral` not applicable, draft
 */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'governance' | 'neutral'

const dot: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-primary',
  governance: 'bg-governance',
  neutral: 'bg-muted-foreground/60',
}

const text: Record<Tone, string> = {
  success: 'text-foreground',
  warning: 'text-foreground',
  danger: 'text-destructive',
  info: 'text-foreground',
  governance: 'text-governance',
  neutral: 'text-muted-foreground',
}

/** A status in a bordered badge, for headers and detail panels. */
export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone
  children: React.ReactNode
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn('h-6 gap-1.5 bg-card px-2', text[tone], className)}>
      <span className={cn('size-1.5 shrink-0 rounded-full', dot[tone])} aria-hidden />
      {children}
    </Badge>
  )
}

/**
 * A status without a border: dot and word. The default for table cells and
 * dense lists, where a badge per row is visual noise.
 */
const pillTint: Record<Tone, string> = {
  success: 'bg-success-muted',
  warning: 'bg-warning-muted',
  danger: 'bg-destructive-muted',
  info: 'bg-brand-muted',
  governance: 'bg-governance-muted',
  neutral: 'bg-muted',
}

export function StatusIndicator({
  tone,
  children,
  pill = false,
  className,
}: {
  tone: Tone
  children: React.ReactNode
  /** A restrained tinted pill, for tables where the status must stand out. */
  pill?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[13px] leading-none whitespace-nowrap',
        pill && 'h-6 rounded-full px-2.5 text-xs font-medium',
        pill && pillTint[tone],
        text[tone],
        className,
      )}
    >
      <span className={cn('size-2 shrink-0 rounded-full', dot[tone])} aria-hidden />
      {children}
    </span>
  )
}

/** Just the dot, for dense rows where the word sits elsewhere. */
export function ToneDot({ tone, className }: { tone: Tone; className?: string }) {
  return <span className={cn('inline-block size-1.5 shrink-0 rounded-full', dot[tone], className)} aria-hidden />
}
