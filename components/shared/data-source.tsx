'use client'

import { CloudOff, Plug, TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
        detail="Set NEXT_PUBLIC_POLARIS_API_URL to the PolarisX API and redeploy — Next.js inlines it at build time, so adding it without rebuilding changes nothing. Until then there is nothing to show."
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
    <Alert variant={tone === 'risk' ? 'destructive' : 'default'} className={cn(tone === 'warning' && 'border-warning/40')}>
      {icon}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <span className="break-words">{detail}</span>
        <Link
          href="/diagnostics"
          className="w-fit font-medium text-primary underline-offset-2 hover:underline"
        >
          Run connectivity checks
        </Link>
      </AlertDescription>
    </Alert>
  )
}

/** Inline marker for a section that has nothing to show. */
export function EmptySection({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-1.5 py-6 text-sm text-muted-foreground">
      <TriangleAlert className="size-4 text-warning" aria-hidden />
      {message}
    </p>
  )
}
