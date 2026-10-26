'use client'

import { useCallback, useEffect, useState } from 'react'
import { FlaskConical, Info } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DataSourceBanner } from '@/components/shared/data-source'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import { getPowerPlatformOverview, type EnvironmentStatus, type EnvironmentType } from '@/lib/api/power-platform'
import { useApi } from '@/hooks/use-api'

export const ADMIN_NOTE = 'Power Platform admin connection: not configured — environment creation is simulated.'

/** Page frame: title, one-line description, optional actions. */
export function PpPage({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

/** The standing notice that nothing here talks to a real Power Platform tenant yet (hidden once it does). */
export function SimulatedNotice({ compact = false }: { compact?: boolean }) {
  const { data } = useApi(getPowerPlatformOverview)
  if (data?.adminConnectionConfigured) return null
  return (
    <Alert className="border-warning/40" data-testid="pp-simulated-notice">
      <Info className="size-4" />
      <AlertTitle>{ADMIN_NOTE}</AlertTitle>
      {!compact && (
        <AlertDescription>
          Environments, apps and flows shown are demo data for your account. Requests you submit are real governed
          records — validated, approved where required and audited — but no environment is created in Power Platform.
        </AlertDescription>
      )}
    </Alert>
  )
}

/** Marks a value or row as demo data. */
export function DemoBadge({ what = 'Demo data from the Power Platform demo provider' }: { what?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="outline" className="h-5 gap-1 px-1.5 text-xs text-muted-foreground" />}>
        <FlaskConical className="size-3.5" aria-hidden />
        demo
      </TooltipTrigger>
      <TooltipContent>{what}</TooltipContent>
    </Tooltip>
  )
}

/** A short label with an explanatory tooltip, for column headers. */
export function HeaderHint({ label, hint }: { label: string; hint: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="cursor-help underline decoration-dotted underline-offset-4" />}>
        {label}
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{hint}</TooltipContent>
    </Tooltip>
  )
}

export const envStatusTone: Record<EnvironmentStatus, Tone> = {
  'Pending approval': 'warning',
  Provisioning: 'info',
  Active: 'success',
  Rejected: 'danger',
  Failed: 'danger',
}

export const envStatusHint: Record<EnvironmentStatus, string> = {
  'Pending approval': 'Production environments need approval from someone other than the requester.',
  Provisioning: 'Being created in Power Platform (simulated when the admin connection is off).',
  Active: 'Ready to use.',
  Rejected: 'The request was rejected; see the reason in the details.',
  Failed: 'Power Platform could not create it; the details say why.',
}

export const envTypeHint: Record<EnvironmentType, string> = {
  Developer: 'A personal environment for building and learning. Only its creator uses it.',
  Sandbox: 'A non-production environment for a team to build and test solutions. Created without approval.',
  Trial:
    'For trying things out, Copilot Studio included. Expires after 30 days (extendable once). Needs no database capacity. Created without approval.',
  Production: 'For apps and flows the business relies on. Needs approval and must be restricted to a security group.',
}

export function EnvStatusBadge({ status }: { status: EnvironmentStatus }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        <ToneBadge tone={envStatusTone[status]}>{status}</ToneBadge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{envStatusHint[status]}</TooltipContent>
    </Tooltip>
  )
}

export function DlpBadge({ compliant, problem }: { compliant: boolean; problem: string | null }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        <ToneBadge tone={compliant ? 'success' : 'danger'}>{compliant ? 'Compliant' : 'Violation'}</ToneBadge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {compliant ? 'Its connectors are allowed by the environment’s data (DLP) policy.' : problem}
      </TooltipContent>
    </Tooltip>
  )
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return 'Never'
  const ms = Date.now() - new Date(iso).getTime()
  const mins = Math.round(ms / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} d ago`
  return formatDate(iso)
}

/** Load once (and on `reload`), with loading and error state. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    setLoading(true)
    load(ctrl.signal)
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return
        setError(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, loading, reload, setData }
}

export function LoadProblem({ error }: { error: string | null }) {
  return <DataSourceBanner error={error} />
}
