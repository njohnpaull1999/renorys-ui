'use client'

import type { LucideIcon } from 'lucide-react'
import { ChevronRight, Download, Search } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Tone } from '@/components/shared/status'

/**
 * The pieces every PolarisX list page shares (My Workspaces, Migration
 * History): a header with a small tinted icon, underline tabs with counts, a
 * search box and a CSV export of what is on screen.
 */

export function ListPageHeader({
  icon: Icon,
  title,
  description,
  actions,
}: {
  icon: LucideIcon
  title: string
  description: string
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span
        className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand-muted text-primary" // design-ok: page icon tile, as in the approved design
        aria-hidden
      >
        <Icon className="size-8" strokeWidth={1.75} /> {/* design-ok: page icon */}
      </span>
      <div className="flex min-w-[14rem] flex-1 flex-col gap-0.5">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

const countTint: Record<Tone, string> = {
  info: 'bg-brand-muted text-primary',
  success: 'bg-success-muted text-success',
  warning: 'bg-warning-muted text-warning-foreground',
  danger: 'bg-destructive-muted text-destructive',
  governance: 'bg-governance-muted text-governance',
  neutral: 'bg-muted text-muted-foreground',
}

const dotTint: Record<Tone, string> = {
  info: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  governance: 'bg-governance',
  neutral: 'bg-muted-foreground/60',
}

export interface CountTab<Id extends string> {
  id: Id
  label: string
  count: number
  /** Colours the count (and the dot, when `dot`). */
  tone?: Tone
  dot?: boolean
}

/** Underline tabs, each with its count. The selected one is blue. */
export function CountTabs<Id extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: CountTab<Id>[]
  value: Id
  onChange: (id: Id) => void
  label: string
}) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as Id)} className="max-w-full min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <TabsList aria-label={label} className="h-auto w-max gap-x-1 rounded-none bg-transparent p-0">
        {tabs.map((t) => {
          const active = t.id === value
          return (
            <TabsTrigger
              key={t.id}
              value={t.id}
              className="relative h-11 flex-none gap-2 rounded-none border-0 bg-transparent px-3 text-sm font-medium text-foreground/75 shadow-none hover:text-foreground data-active:bg-transparent data-active:text-primary data-active:shadow-none"
            >
              {t.dot && <span className={cn('size-2 rounded-full', dotTint[t.tone ?? 'neutral'])} aria-hidden />}
              {t.label}
              <span
                className={cn(
                  'min-w-6 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums',
                  active ? countTint.info : countTint[t.tone ?? 'neutral'],
                )}
              >
                {t.count}
              </span>
              {active && <span className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}

export function ListSearch({
  value,
  onChange,
  label,
  placeholder = 'Search in this list…',
}: {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder?: string
}) {
  return (
    <InputGroup className="h-9 w-full rounded-lg bg-card sm:w-64">
      <InputGroupAddon>
        <Search className="text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
    </InputGroup>
  )
}

type CsvRow = (string | number | null | undefined)[]

/** Downloads the given rows as a CSV file. Nothing leaves the browser. */
export function downloadCsv(filename: string, header: string[], rows: CsvRow[]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** A button that downloads the rows on screen as CSV. */
export function ExportButton({
  filename,
  header,
  rows,
}: {
  filename: string
  header: string[]
  rows: CsvRow[]
}) {
  return (
    <Button
      variant="outline"
      className="h-9 bg-card shadow-xs"
      onClick={() => downloadCsv(filename, header, rows)}
      disabled={rows.length === 0}
    >
      <Download data-icon="inline-start" className="text-primary" />
      Export
    </Button>
  )
}

/** A soft tinted chip with a small mark: a platform, a type. */
export function Chip({
  mark,
  children,
  className,
}: {
  mark?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap',
        className,
      )}
    >
      {mark}
      {children}
    </span>
  )
}

const summaryTone = {
  danger: { card: 'border-destructive/20 bg-destructive-muted/40', tile: 'bg-destructive-muted text-destructive' },
  warning: { card: 'border-warning/25 bg-warning-muted/50', tile: 'bg-warning-muted text-warning' },
  success: { card: 'border-success/20 bg-success-muted/40', tile: 'bg-success-muted text-success' },
  info: { card: 'border-border/70 bg-card', tile: 'bg-brand-muted text-primary' },
  governance: { card: 'border-governance/15 bg-governance-muted/40', tile: 'bg-governance-muted text-governance' },
  neutral: { card: 'border-border/70 bg-card', tile: 'bg-muted text-muted-foreground' },
} as const

/**
 * A tinted summary figure: an icon tile, a label, the number and a hint.
 * With `onClick` it is a button (usually a filter) and shows a chevron.
 */
export function SummaryCard({
  icon: Icon,
  tone,
  label,
  value,
  hint,
  active = false,
  onClick,
}: {
  icon: LucideIcon
  tone: keyof typeof summaryTone
  label: string
  value: number | string
  hint: string
  active?: boolean
  onClick?: () => void
}) {
  const view = summaryTone[tone]
  const body = (
    <>
      <span
        className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl', view.tile)} // design-ok: summary icon tile, as in the design
        aria-hidden
      >
        <Icon className="size-6" strokeWidth={1.9} /> {/* design-ok: summary icon */}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] font-semibold text-foreground">{label}</span>
        <span className="text-2xl leading-8 font-bold text-foreground tabular-nums">{value}</span>
        <span className="truncate text-xs text-muted-foreground">{hint}</span>
      </span>
    </>
  )
  const className = cn(
    'flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left shadow-xs',
    view.card,
    active && 'ring-2 ring-primary/40',
  )
  if (!onClick) return <div className={className}>{body}</div>
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        className,
        'group transition-shadow duration-150 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
      )}
    >
      {body}
      <ChevronRight className="size-5 shrink-0 text-foreground/55 group-hover:text-foreground" aria-hidden />
    </button>
  )
}

/** Pill filter chips with counts; the active one is solid blue. */
export function FilterChips<Id extends string>({
  chips,
  value,
  onChange,
  label,
}: {
  chips: { id: Id; label: string; count: number }[]
  value: Id
  onChange: (id: Id) => void
  label: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={label}>
      {chips.map((c) => {
        const active = c.id === value
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(c.id)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
              active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border/80 bg-card text-foreground/85 hover:bg-muted/50',
            )}
          >
            {c.label}
            <span className={cn('tabular-nums', active ? 'font-semibold' : 'text-muted-foreground')}>{c.count}</span>
          </button>
        )
      })}
    </div>
  )
}

/** A section card's header: a tinted icon tile, the title and a line under it, and actions on the right. */
export function SectionCardHeader({
  icon: Icon,
  title,
  description,
  actions,
  id,
}: {
  icon: LucideIcon
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  id?: string
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-muted text-primary" // design-ok: section icon tile, as in the design
          aria-hidden
        >
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id={id} className="text-base font-semibold text-foreground">
            {title}
          </h2>
          {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
