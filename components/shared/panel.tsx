import { cn } from '@/lib/utils'

/**
 * A titled section on a page: one subtle border, 8px radius, no shadow. The
 * body is flush (`flush`) when it holds a table or list that draws its own
 * row separators, so nothing ends up boxed twice.
 */
export function Panel({
  title,
  description,
  action,
  flush = false,
  className,
  children,
  testId,
}: {
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  flush?: boolean
  className?: string
  children: React.ReactNode
  testId?: string
}) {
  return (
    <section
      data-testid={testId}
      aria-label={title}
      className={cn('flex min-w-0 flex-col rounded-lg border border-border/70 bg-card shadow-xs', className)}
    >
      <header className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </header>
      <div className={cn('flex min-w-0 flex-1 flex-col', !flush && 'px-4 pb-4')}>{children}</div>
    </section>
  )
}
