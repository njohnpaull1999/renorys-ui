import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import type { Tone } from '@/components/shared/status'

/**
 * Semantic treatment of a metric's icon. The icon names what is counted; its
 * colour is the metric's meaning (blue a count, red a risk, amber waiting,
 * purple certification), not decoration.
 */
const iconTone: Record<Tone, string> = {
  info: 'bg-brand-muted text-primary',
  danger: 'bg-destructive-muted text-destructive',
  warning: 'bg-warning-muted text-warning',
  governance: 'bg-governance-muted text-governance',
  success: 'bg-success-muted text-success',
  neutral: 'bg-muted text-muted-foreground',
}

/**
 * A compact KPI: small semantic icon, value, label, hint. Shows a skeleton
 * while loading and a dash when the service didn't provide the number — it
 * never invents one.
 */
export function MetricTile({
  icon: Icon,
  tone,
  label,
  value,
  hint,
  hintTone,
  loading = false,
  onSelect,
  testId,
}: {
  icon: LucideIcon
  tone: Tone
  label: string
  value: number | null
  hint?: string
  /** `success` for a positive trend, e.g. "↑ 3 this month". */
  hintTone?: 'success'
  loading?: boolean
  /** Opens the page behind the metric, when there is one. */
  onSelect?: () => void
  testId?: string
}) {
  const body = (
    <>
      <span
        className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', iconTone[tone])} // design-ok: semantic metric icon (docs/design-system.md → Metrics)
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col justify-center">
        {loading ? (
          <Skeleton className="my-0.5 h-5 w-8" />
        ) : (
          <span className="text-xl leading-6 font-semibold tracking-tight tabular-nums text-foreground">
            {value ?? '—'}
          </span>
        )}
        <span className="truncate text-xs font-medium text-foreground">{label}</span>
        {hint && (
          <span
            className={cn(
              'truncate text-[11px]',
              hintTone === 'success' ? 'font-medium text-success' : 'text-muted-foreground',
            )}
          >
            {hint}
          </span>
        )}
      </span>
    </>
  )

  const className =
    'flex items-center gap-3 rounded-lg border border-border/70 bg-card px-3.5 py-2.5 text-left shadow-xs'

  if (onSelect) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onSelect}
        className={cn(
          className,
          'transition-colors duration-150 hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
        )}
      >
        {body}
      </button>
    )
  }
  return (
    <div data-testid={testId} className={className}>
      {body}
    </div>
  )
}
