// Polaris Classic: the origin/master version of components/shared/status.tsx, kept for the Classic theme.
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

/**
 * Status vocabulary (docs/design-system.md → Status). A status is an outline
 * badge: a coloured dot for scanning and a word for meaning — never colour
 * alone.
 */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

const dot: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-primary',
  neutral: 'bg-muted-foreground/60',
}

const text: Record<Tone, string> = {
  success: 'text-foreground',
  warning: 'text-foreground',
  danger: 'text-destructive',
  info: 'text-foreground',
  neutral: 'text-muted-foreground',
}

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

/** Just the dot, for dense rows where the word sits elsewhere. */
export function ToneDot({ tone, className }: { tone: Tone; className?: string }) {
  return <span className={cn('inline-block size-1.5 shrink-0 rounded-full', dot[tone], className)} aria-hidden />
}
