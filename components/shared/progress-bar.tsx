import { cn } from '@/lib/utils'
import type { Tone } from '@/components/shared/status'

const fill: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-primary',
  governance: 'bg-governance',
  neutral: 'bg-muted-foreground/50',
}

/**
 * A thin progress bar for jobs (migrations, archive runs). Accessible as a
 * `progressbar`; the percentage is optional text beside it, never the only
 * signal.
 */
export function ProgressBar({
  value,
  tone = 'info',
  label,
  showValue = true,
  className,
}: {
  /** 0–100. Clamped. */
  value: number
  tone?: Tone
  /** What is progressing, for screen readers. */
  label: string
  showValue?: boolean
  className?: string
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-200', fill[tone])}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showValue && (
        <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {pct}%
        </span>
      )}
    </div>
  )
}
