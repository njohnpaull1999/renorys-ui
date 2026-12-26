'use client'

/**
 * Building blocks shared by the Governance and Administration pages
 * (Approvals, Policy Violations, Access Reviews, Access Governance, Audit,
 * Settings): the page frame, a loader hook, date formatting and the small
 * explanatory pieces each page repeats.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { CircleAlert, Info, RefreshCw } from 'lucide-react'

import { ApiError, isApiConfigured } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { PolicyError, isPolicyMessage } from '@/components/shared/governance/policy-message'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DataSourceBanner } from '@/components/shared/data-source'
import type { Tone } from '@/components/shared/status'

/** The frame every page here uses: title, one line of context, actions, body. */
/**
 * True inside a page that shows other pages as its tabs (My Tasks): each of those keeps its
 * own content and actions, without a second page heading or page padding.
 */
const EmbeddedPage = createContext(false)

export function EmbeddedPages({ children }: { children: React.ReactNode }) {
  return <EmbeddedPage.Provider value>{children}</EmbeddedPage.Provider>
}

export function GovernancePage({
  title,
  description,
  actions,
  error,
  testId,
  children,
}: {
  title: string
  description: string
  actions?: React.ReactNode
  /** A load failure; shown as the standard "cannot reach the service" banner. */
  error?: string | null
  testId?: string
  children: React.ReactNode
}) {
  const embedded = useContext(EmbeddedPage)
  if (embedded) {
    return (
      <section className="flex w-full flex-col gap-4" data-testid={testId} aria-label={title}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-[14rem] flex-1 text-sm text-muted-foreground">{description}</p>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        <DataSourceBanner error={error} />
        {children}
      </section>
    )
  }
  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid={testId}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-[14rem] flex-1 flex-col gap-0.5">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <DataSourceBanner error={error} />
      {children}
    </div>
  )
}

/** Loads once on mount and on `reload()`; never shows invented data. */
export function useLoad<T>(loader: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    setLoading(true)
    loader(controller.signal)
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((cause) => {
        if (controller.signal.aborted) return
        setError(errorText(cause, "Couldn't load this page."))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
    // The loader is a module-level API function; reloading is explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, error, loading, reload }
}

export function errorText(cause: unknown, fallback: string): string {
  return cause instanceof ApiError || cause instanceof Error ? cause.message : fallback
}

export function formatWhen(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(
    'en-GB',
    withTime
      ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  )
}

/** The part of a UPN before the @, for dense cells; the full UPN goes in a tooltip. */
export function shortUpn(upn: string | null | undefined): string {
  if (!upn) return '—'
  return upn.split('@')[0]
}

export const severityTone: Record<string, Tone> = {
  High: 'danger',
  Medium: 'warning',
  Low: 'neutral',
  Blocking: 'danger',
  Warning: 'warning',
  Info: 'info',
}

/** A small (i) that explains a term on hover or focus. */
export function InfoTip({ children, label = 'More information' }: { children: React.ReactNode; label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className="inline-flex shrink-0 rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
        }
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{children}</TooltipContent>
    </Tooltip>
  )
}

/** Text with a tooltip carrying the full value or an explanation. */
export function WithTip({ tip, children, className }: { tip: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={cn('cursor-default', className)} />}>{children}</TooltipTrigger>
      <TooltipContent className="max-w-xs">{tip}</TooltipContent>
    </Tooltip>
  )
}

export function RefreshButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="outline" className="h-9 bg-card shadow-xs" onClick={onClick} disabled={loading || !isApiConfigured} />
        }
      >
        <RefreshCw data-icon="inline-start" className={cn(loading && 'animate-spin')} />
        Refresh
      </TooltipTrigger>
      <TooltipContent>Read the latest from the governance service</TooltipContent>
    </Tooltip>
  )
}

/** An inline failure for an action (approve, sign off…), not a page load. */
export function ActionError({ message }: { message: string | null }) {
  if (!message) return null
  if (isPolicyMessage(message)) return <PolicyError text={message} />
  return (
    <p role="alert" className="flex gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  )
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  )
}

/** A quiet bordered message for an empty list. */
export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  )
}

/** A compact figure for a page's summary row. */
export function Figure({
  label,
  value,
  hint,
  tone,
  tip,
  testId,
}: {
  label: string
  value: number | string | null
  hint?: string
  tone?: Tone
  tip?: React.ReactNode
  testId?: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border/70 bg-card px-4 py-3 shadow-xs" data-testid={testId}>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {tip && <InfoTip label={`About ${label.toLowerCase()}`}>{tip}</InfoTip>}
      </span>
      <span
        className={cn(
          'text-2xl leading-none font-semibold tracking-tight tabular-nums text-foreground',
          tone === 'danger' && 'text-destructive',
          tone === 'warning' && 'text-warning-foreground',
          tone === 'governance' && 'text-governance',
        )}
      >
        {value ?? '—'}
      </span>
      {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}
