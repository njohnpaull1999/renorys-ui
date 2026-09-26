'use client'

/**
 * Version footer for the homepage.
 *
 * UI and API ship together under one version tag (see
 * `services/api/app/version.py`). `NEXT_PUBLIC_APP_VERSION` is baked in at UI
 * build time from `package.json`; the API's own version comes from `/health`
 * on every load. Showing both — and flagging it when they disagree — makes a
 * half-deployed release (new UI talking to an old API, or vice versa)
 * visible instead of a silent source of "it works on my machine".
 */

import { TriangleAlert } from 'lucide-react'

import { getHealth, isApiConfigured } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'
import { cn } from '@/lib/utils'

const UI_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? 'unknown'

export function VersionFooter() {
  const { data: health } = useApi(getHealth)
  const apiVersion = health?.version
  const mismatched = Boolean(apiVersion && apiVersion !== UI_VERSION)

  return (
    <div className="mx-auto flex w-full max-w-7xl items-center justify-center gap-2 px-4 pb-6 text-xs text-muted-foreground md:px-6 lg:px-8">
      <span>PolarisX UI v{UI_VERSION}</span>
      {isApiConfigured && (
        <>
          <span aria-hidden>·</span>
          <span>API v{apiVersion ?? '…'}</span>
        </>
      )}
      {mismatched && (
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border border-warning-muted bg-warning-muted/50 px-2 py-0.5 text-warning-foreground',
          )}
          title={`UI (v${UI_VERSION}) and API (v${apiVersion}) are on different releases`}
        >
          <TriangleAlert className="size-3.5" />
          version mismatch
        </span>
      )}
    </div>
  )
}
