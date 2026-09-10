'use client'

import { CloudOff, Plug, TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import { API_BASE_URL, isApiConfigured } from '@/lib/api/client'

/**
 * States where the dashboard has nothing real to show.
 *
 * The app holds no sample data, so when the service is unreachable the panels
 * are empty rather than plausible. This says why, which is the difference
 * between an obvious gap and a confusing one.
 */
export function DataSourceBanner({ error }: { error?: string | null }) {
  if (!isApiConfigured) {
    return (
      <Banner
        tone="warning"
        icon={<Plug className="size-4" />}
        title="No governance service configured"
        detail="Set NEXT_PUBLIC_POLARIS_API_URL to the Polaris API and redeploy — Next.js inlines it at build time, so adding it without rebuilding changes nothing. Until then there is nothing to show."
      />
    )
  }
  if (error) {
    return (
      <Banner
        tone="risk"
        icon={<CloudOff className="size-4" />}
        title="Cannot reach the governance service"
        detail={`${error} Nothing on this page is live. API: ${API_BASE_URL}`}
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
  tone: 'warning' | 'risk'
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
          : 'border-warning-muted bg-warning-muted/40',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg',
          tone === 'risk'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-background text-warning-foreground',
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span
          className={cn(
            'text-sm font-medium',
            tone === 'risk' ? 'text-destructive' : 'text-warning-foreground',
          )}
        >
          {title}
        </span>
        <span className="text-xs break-words text-muted-foreground">{detail}</span>
        <Link
          href="/diagnostics"
          className="w-fit text-xs font-medium text-primary underline-offset-2 hover:underline"
        >
          Run connectivity checks
        </Link>
      </div>
    </div>
  )
}

/** Inline marker for a section that has nothing to show. */
export function EmptySection({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-1.5 py-6 text-sm text-muted-foreground">
      <TriangleAlert className="size-3.5 text-warning" />
      {message}
    </p>
  )
}
