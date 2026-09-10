'use client'

import { CloudOff, Database, TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { API_BASE_URL, isApiConfigured } from '@/lib/api/client'

/**
 * States where the data on screen is not live, said plainly.
 *
 * A governance console that silently shows stale or invented numbers is worse
 * than one that shows none, so demo mode and a failing backend are both
 * visible rather than blended into the page.
 */
export function DataSourceBanner({ error }: { error?: string | null }) {
  if (!isApiConfigured) {
    return (
      <Banner
        tone="neutral"
        icon={<Database className="size-4" />}
        title="Demo data"
        detail="No governance service is configured, so this dashboard is showing sample data. Set NEXT_PUBLIC_POLARIS_API_URL to connect one."
      />
    )
  }
  if (error) {
    return (
      <Banner
        tone="risk"
        icon={<CloudOff className="size-4" />}
        title="Cannot reach the governance service"
        detail={`${error} Showing sample data instead. API: ${API_BASE_URL}`}
      />
    )
  }
  return null
}

function Banner({
  tone,
  icon,
  title,
  detail,
}: {
  tone: 'neutral' | 'risk'
  icon: React.ReactNode
  title: string
  detail: string
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3',
        tone === 'risk'
          ? 'border-destructive/20 bg-destructive/5'
          : 'border-border bg-muted/50',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg',
          tone === 'risk'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-background text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            'text-sm font-medium',
            tone === 'risk' ? 'text-destructive' : 'text-foreground',
          )}
        >
          {title}
        </span>
        <span className="text-xs break-words text-muted-foreground">{detail}</span>
      </div>
    </div>
  )
}

/** Inline marker for a single section that fell back to sample data. */
export function DemoNotice({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <TriangleAlert className="size-3 text-warning" />
      Showing sample data — the governance service did not respond.
    </p>
  )
}
