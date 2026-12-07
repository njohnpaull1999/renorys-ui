'use client'

/**
 * Pieces shared by the RENORYS Administration pages (Overview, Service
 * Management, Users & Access, Licensing), both themes: the service artwork,
 * the capacity bar and its thresholds, initials, and the availability notes
 * ("Disabled for organisation", "Not included in subscription").
 */

import { BrandImage, type BrandArt } from '@/components/shared/brand-image'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { cn } from '@/lib/utils'
import type { Availability, ServiceId } from '@/lib/api/administration'

/** The approved artwork for each RENORYS service. */
export const SERVICE_ART: Record<ServiceId, BrandArt> = {
  workspace: 'sharepoint-365',
  archive: 'azure-storage',
  migration: 'migration',
  environments: 'power-platform',
  agents: 'ai-agent',
}

export const SERVICE_SHORT: Record<ServiceId, string> = {
  workspace: 'Workspace Governance',
  archive: 'Archive & Restore',
  migration: 'Migration',
  environments: 'Environment Governance',
  agents: 'Agent Governance',
}

export function ServiceArt({ id, size = 32, className }: { id: ServiceId; size?: number; className?: string }) {
  return <BrandImage name={SERVICE_ART[id]} size={size} className={className} />
}

/** Capacity thresholds (75 / 85 / 95 / 100 %) and the colour each band takes. */
export function capacityTone(percent: number | null | undefined): Tone {
  if (percent === null || percent === undefined) return 'neutral'
  if (percent >= 95) return 'danger'
  if (percent >= 85) return 'warning'
  if (percent >= 75) return 'info'
  return 'success'
}

const fill: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-primary',
  governance: 'bg-governance',
  neutral: 'bg-muted-foreground/50',
}

/** Consumed of purchased licences, with the 75/85/95 % marks on the track. */
export function CapacityBar({ consumed, purchased, label, className }: {
  consumed: number | null
  purchased: number | null
  label: string
  className?: string
}) {
  const pct = purchased ? Math.round(((consumed ?? 0) / purchased) * 100) : null
  const width = Math.max(0, Math.min(100, pct ?? 0))
  const tone = capacityTone(pct)
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={cn('h-full rounded-full transition-[width]', fill[tone])} style={{ width: `${width}%` }} />
        {[75, 85, 95].map((m) => (
          <span key={m} aria-hidden className="absolute inset-y-0 w-px bg-background/80" style={{ left: `${m}%` }} />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {purchased === null ? 'No licences purchased' : `${consumed ?? 0} of ${purchased} licences used`}
        </span>
        {pct !== null && <span className={cn('font-medium tabular-nums', pct >= 85 && 'text-foreground')}>{pct}%</span>}
      </div>
    </div>
  )
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-muted text-sm font-semibold text-primary', className)}
    >
      {initials(name)}
    </span>
  )
}

export const AVAILABILITY_TEXT: Record<Availability, string> = {
  available: 'Available',
  disabled: 'Disabled for organisation',
  'not-licensed': 'Not included in subscription',
}

export function AvailabilityNote({ availability }: { availability: Availability }) {
  if (availability === 'available') return null
  return <ToneBadge tone={availability === 'disabled' ? 'warning' : 'neutral'}>{AVAILABILITY_TEXT[availability]}</ToneBadge>
}

export const STATUS_TEXT: Record<string, { text: string; tone: Tone }> = {
  active: { text: 'Active', tone: 'success' },
  'administration-only': { text: 'Administration only', tone: 'governance' },
  'no-access': { text: 'No access', tone: 'neutral' },
  'disabled-account': { text: 'Account disabled', tone: 'danger' },
}
