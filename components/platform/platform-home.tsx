'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'

import { cn } from '@/lib/utils'
import { isApiConfigured, listMigrations, listWorkspaces } from '@/lib/api/client'
import { PlatformChrome } from '@/components/platform/platform-chrome'
import { RenorysLettering } from '@/components/shared/polaris-mark'

/**
 * RenOrisX Platform Home (Level 1): the service launcher above the existing
 * Workspace Governance application. Available services deep-link into the
 * existing app (`/?view=…`); nothing existing was moved or rebuilt.
 */

type Pill = { label: string; tone: 'available' | 'next' | 'planned' | 'later' }

interface Service {
  id: string
  icon: string
  title: string
  description: string
  pills: Pill[]
  /** Where the card opens; none means it isn't available yet. */
  href?: string
}

const SERVICES: Service[] = [
  {
    id: 'workspaces',
    icon: '/brand/renorisx/v2/workspaces-128.webp',
    title: 'Workspace Governance',
    description: 'Create, manage and govern SharePoint and Teams workspaces.',
    pills: [{ label: 'Available', tone: 'available' }],
    href: '/?view=home',
  },
  {
    id: 'policies',
    icon: '/brand/renorisx/v2/policies-128.webp',
    title: 'Policies & Compliance',
    description: 'Detect governance violations, enforce membership rules and remediate policy breaches.',
    pills: [{ label: 'Build next', tone: 'next' }],
    href: '/platform/policies',
  },
  {
    id: 'migration',
    icon: '/brand/renorisx/v2/migration-128.webp',
    title: 'Migration',
    description: 'File Share, SharePoint Online and SharePoint On-Premises migration.',
    pills: [{ label: 'Available', tone: 'available' }],
    href: '/?view=migrations',
  },
  {
    id: 'archive',
    icon: '/brand/renorisx/v2/archive-128.webp',
    title: 'Archive & Restore',
    description: 'Archive inactive Microsoft 365 content to Azure storage and restore when required.',
    pills: [{ label: 'Available', tone: 'available' }],
    href: '/?view=archive-restore',
  },
  {
    id: 'insights',
    icon: '/brand/renorisx/v2/insights-128.webp',
    title: 'Insights & Risk',
    description: 'Governance posture, workspace risks, policy violations, activity and storage insights.',
    pills: [{ label: 'Planned', tone: 'planned' }],
  },
  {
    id: 'ai',
    icon: '/brand/renorisx/v2/ai-128.webp',
    title: 'RENORYS AI',
    description: 'AI-powered enterprise knowledge, document intelligence, search and assistant capabilities.',
    pills: [{ label: 'UI preview', tone: 'next' }],
    href: '/platform/ai',
  },
]

const pillTone: Record<Pill['tone'], string> = {
  available: 'bg-success-muted text-success',
  next: 'bg-brand-muted text-primary',
  planned: 'bg-muted text-foreground/75',
  later: 'bg-muted text-muted-foreground',
}

function ServiceCard({ service }: { service: Service }) {
  const body = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src={service.icon} alt="" width={48} height={48} className="size-12 object-contain" />
      <h2 className="mt-4 text-lg font-semibold text-foreground">{service.title}</h2>
      <p className="mt-1 flex-1 text-sm text-muted-foreground">{service.description}</p>
      <div className="mt-5 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {service.pills.map((p) => (
            <span key={p.label} className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', pillTone[p.tone])}>
              {p.label}
            </span>
          ))}
        </div>
        {service.href && (
          <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden />
        )}
      </div>
    </>
  )
  const className =
    'group flex min-h-56 flex-col rounded-2xl border border-border/70 bg-card p-6 text-left shadow-xs transition-all duration-150'
  if (!service.href) {
    return (
      <div className={cn(className, 'opacity-90')} aria-disabled data-testid={`service-${service.id}`}>
        {body}
      </div>
    )
  }
  const linkClass = cn(
    className,
    'hover:border-primary/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
  )
  // Deep links into the existing application are full page loads, so it starts
  // fresh on the requested view (`/?view=…`).
  if (service.href.startsWith('/?')) {
    return (
      <a href={service.href} data-testid={`service-${service.id}`} className={linkClass}>
        {body}
      </a>
    )
  }
  return (
    <Link href={service.href} data-testid={`service-${service.id}`} className={linkClass}>
      {body}
    </Link>
  )
}

/** Real figures only: each one comes from an existing API, or says it isn't reported. */
function usePlatformMetrics() {
  const [workspaces, setWorkspaces] = useState<number | null>(null)
  const [migrations, setMigrations] = useState<number | null>(null)
  useEffect(() => {
    if (!isApiConfigured) return
    const c = new AbortController()
    listWorkspaces(c.signal).then((w) => setWorkspaces(w.length)).catch(() => {})
    listMigrations(undefined, c.signal)
      .then((m) => setMigrations(m.filter((j) => !j.isTerminal).length))
      .catch(() => {})
    return () => c.abort()
  }, [])
  return { workspaces, migrations }
}

function Metric({ icon, label, value }: { icon: string; label: string; value: number | null }) {
  return (
    <div className="flex items-center gap-3 px-5 py-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src={icon} alt="" width={32} height={32} className="size-8 object-contain" />
      <div className="flex flex-col">
        <span className={cn('text-xl font-bold tabular-nums', value === null ? 'text-muted-foreground' : 'text-foreground')}>
          {value === null ? '—' : value.toLocaleString()}
        </span>
        <span className="text-xs text-muted-foreground">
          {label}
          {value === null && ' · not reported'}
        </span>
      </div>
    </div>
  )
}

export function PlatformHome() {
  const { workspaces, migrations } = usePlatformMetrics()
  return (
    <PlatformChrome section="home">
      <div className="flex w-full max-w-7xl flex-col gap-5 px-4 py-6 md:px-8">
        <section className="relative min-h-44 overflow-hidden rounded-2xl border border-border/70 bg-card px-6 py-8 shadow-xs md:px-10">
          {/* The supplied cloud artwork, top right, behind the product logos. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand artwork */}
          <img
            src="/brand/renorisx/v2/hero-clouds-1200.webp"
            width={1200}
            height={298}
            alt=""
            aria-hidden
            className="pointer-events-none absolute -top-2 right-0 hidden h-[115%] w-auto max-w-[52%] object-contain object-right opacity-90 lg:block"
          />
          <div className="relative z-10 max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">
              Welcome to <RenorysLettering tone="light" capHeight="0.7em" baseline />
            </h1>
            <p className="mt-1 text-lg font-semibold text-foreground/80">Microsoft 365 Governance &amp; Data Platform</p>
            <p className="mt-3 text-[15px] text-muted-foreground">
              Govern workspaces, enforce policy, move data and protect Microsoft 365 from one place.
            </p>
          </div>
          <div className="pointer-events-none absolute top-1/2 right-10 hidden -translate-y-1/2 items-center gap-3 lg:flex" aria-hidden>
            {['sharepoint', 'exchange', 'teams', 'onedrive'].map((k, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- static brand asset
              <img
                key={k}
                src={`/brand/renorisx/v2/${k}-128.webp`}
                alt=""
                width={64}
                height={64}
                className={cn('size-16 object-contain drop-shadow-sm', i % 2 === 1 && 'translate-y-3')}
              />
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {SERVICES.map((s) => (
            <ServiceCard key={s.id} service={s} />
          ))}
        </div>

        <section aria-labelledby="overview-heading" className="rounded-2xl border border-border/70 bg-card shadow-xs">
          <h2 id="overview-heading" className="px-5 pt-4 text-base font-semibold text-foreground">
            Platform overview
          </h2>
          <div className="grid grid-cols-2 divide-border/70 md:grid-cols-5 md:divide-x">
            <Metric icon="/brand/renorisx/v2/workspaces-128.webp" label="Managed workspaces" value={workspaces} />
            <Metric icon="/brand/renorisx/v2/policies-128.webp" label="Active policies" value={null} />
            <Metric icon="/brand/renorisx/v2/insights-128.webp" label="Open violations" value={null} />
            <Metric icon="/brand/renorisx/v2/migration-128.webp" label="Active migrations" value={migrations} />
            <Metric icon="/brand/renorisx/v2/archive-128.webp" label="Archived data" value={null} />
          </div>
        </section>
      </div>
    </PlatformChrome>
  )
}
