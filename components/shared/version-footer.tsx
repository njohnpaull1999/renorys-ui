'use client'

/**
 * Version footer for the homepage.
 *
 * The UI and the API are released separately, each with its own version, so different numbers are
 * normal. `NEXT_PUBLIC_APP_VERSION` is baked in at UI build time from `package.json`; the API's
 * version comes from `/health` on every load. Together they say exactly what an environment runs.
 */

import { getHealth, isApiConfigured } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'

const UI_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? 'unknown'

export function VersionFooter() {
  const { data: health } = useApi(getHealth)
  const apiVersion = health?.version

  return (
    <div className="mx-auto flex w-full max-w-7xl items-center justify-center gap-2 px-4 pb-6 text-xs text-muted-foreground md:px-6 lg:px-8">
      <span>RENORYS UI v{UI_VERSION}</span>
      {isApiConfigured && (
        <>
          <span aria-hidden>·</span>
          <span>API v{apiVersion ?? '…'}</span>
        </>
      )}
    </div>
  )
}
