// Polaris Classic: the origin/master version of components/shared/stat.tsx, kept for the Classic theme.
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { Tone } from '@/components/classic/shared/status'

const valueTone: Partial<Record<Tone, string>> = {
  danger: 'text-destructive',
  warning: 'text-warning-foreground',
}

/**
 * A metric: label, number, optional hint. No icon tile — the label says what
 * the number is. Tone only when the number itself is a status.
 */
export function Stat({
  label,
  value,
  hint,
  tone,
  className,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <Card size="sm" className={className}>
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span
          className={cn(
            'text-2xl leading-none font-semibold tracking-tight tabular-nums text-foreground',
            tone && valueTone[tone],
          )}
        >
          {value}
        </span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </CardContent>
    </Card>
  )
}
