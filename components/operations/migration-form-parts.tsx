'use client'

import { useId } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowDown, ArrowLeft, ArrowRight, Check, ChevronDown, Info } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * The pieces of the migration form (New migration, and Restore on Archive &
 * Restore): a header with the step indicator, the two side cards, labelled
 * fields with leading icons, and the options card. Presentation only; the
 * form owns every value and handler.
 */

/** The back link, the source mark, the title, and where the form is up to. */
export function MigrationFormHeader({
  mark,
  title,
  description,
  onBack,
  backLabel = 'All migration types',
  step,
}: {
  mark: React.ReactNode
  title: string
  description: string
  onBack: () => void
  backLabel?: string
  /** 0 Source, 1 Destination, 2 Options, 3 Review. */
  step: number
}) {
  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2 w-fit font-semibold">
        <ArrowLeft data-icon="inline-start" />
        {backLabel}
      </Button>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <span
          className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-border/70 bg-card shadow-xs" // design-ok: form source mark tile
          aria-hidden
        >
          {mark}
        </span>
        <div className="flex min-w-[16rem] flex-1 flex-col gap-0.5">
          <h2 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <FormSteps current={step} />
      </div>
    </div>
  )
}

const STEPS = ['Source', 'Destination', 'Options', 'Review']

function FormSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Form progress" className="flex items-start">
      {STEPS.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className="flex items-start" aria-current={active ? 'step' : undefined}>
            <div className="flex w-16 flex-col items-center gap-1.5 sm:w-20">
              <span
                className={cn(
                  'flex size-9 items-center justify-center rounded-full border text-sm font-semibold transition-colors',
                  done && 'border-primary bg-primary text-primary-foreground',
                  active && 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15',
                  !done && !active && 'border-border bg-card text-foreground',
                )}
              >
                {done ? <Check className="size-4" strokeWidth={3} aria-label="done" /> : i + 1}
              </span>
              <span className={cn('text-[13px]', active ? 'font-semibold text-primary' : 'text-foreground/80')}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <span className={cn('mt-[18px] h-px w-3 sm:w-6 lg:w-10', done ? 'bg-primary' : 'bg-border')} aria-hidden />
            )}
          </li>
        )
      })}
    </ol>
  )
}

const sideTone = {
  fileShare: {
    border: 'border-warning/45',
    band: 'bg-warning-muted/60 border-warning/25',
    pill: 'bg-warning-muted text-warning-foreground',
  },
  sharepoint: {
    border: 'border-primary/35',
    band: 'bg-brand-muted/60 border-primary/15',
    pill: 'bg-brand-muted text-primary',
  },
  governed: {
    border: 'border-teal/40',
    band: 'bg-teal-muted/60 border-teal/20',
    pill: 'bg-teal-muted text-teal',
  },
} as const

/** One side of the migration: a tinted header band over its fields. */
export function SideCard({
  side,
  tone,
  mark,
  title,
  description,
  pill,
  children,
}: {
  side: 'source' | 'destination'
  tone: keyof typeof sideTone
  mark: React.ReactNode
  title: string
  description: string
  pill: string
  children: React.ReactNode
}) {
  const t = sideTone[tone]
  const headingId = useId()
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      data-side={side}
      className={cn('flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xs', t.border)}
    >
      <div className={cn('flex items-center gap-3.5 border-b px-5 py-3.5', t.band)}>
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-card shadow-xs" // design-ok: side mark tile
          aria-hidden
        >
          {mark}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id={headingId} className="text-base font-semibold text-foreground">
            {title}
          </h3>
          <p className="text-[13px] text-muted-foreground">{description}</p>
        </div>
        <span className={cn('shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap', t.pill)}>
          {pill}
        </span>
      </div>
      <div className="flex flex-col gap-4 px-5 py-4">{children}</div>
    </div>
  )
}

/** The direction between the two sides. */
export function DirectionArrow() {
  return (
    <div className="flex items-center justify-center" aria-hidden>
      <span className="flex size-10 items-center justify-center rounded-full border border-border/70 bg-card text-primary shadow-sm">
        <ArrowRight className="hidden size-5 lg:block" strokeWidth={2.25} />
        <ArrowDown className="size-5 lg:hidden" strokeWidth={2.25} />
      </span>
    </div>
  )
}

/** A labelled control: required marker, optional explanation on hover, and a hint below. */
export function FormField({
  label,
  required = false,
  info,
  hint,
  children,
  className,
}: {
  label: string
  required?: boolean
  info?: string
  hint?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="flex items-center gap-1 text-sm font-medium text-foreground">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden>
            *
          </span>
        )}
        {info && (
          <span title={info} className="ml-0.5 inline-flex text-muted-foreground">
            <Info className="size-4" aria-hidden />
            <span className="sr-only">{info}</span>
          </span>
        )}
      </span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export const controlClass = 'h-10 rounded-lg bg-card text-sm'

/** A text input with an optional leading icon. */
export function IconInput({
  icon: Icon,
  className,
  ...props
}: React.ComponentProps<typeof Input> & { icon?: LucideIcon }) {
  return (
    <div className="relative">
      {Icon && (
        <Icon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      )}
      <Input {...props} className={cn(controlClass, Icon && 'pl-9', className)} />
    </div>
  )
}

/** A native select, styled like the inputs, with an optional leading icon. */
export function SelectBox({
  icon: Icon,
  className,
  children,
  ...props
}: React.ComponentProps<'select'> & { icon?: LucideIcon }) {
  return (
    <div className="relative">
      {Icon && (
        <Icon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      )}
      <select
        {...props}
        className={cn(
          'w-full appearance-none border border-input px-3 pr-9 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
          controlClass,
          Icon && 'pl-9',
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-foreground/70"
        aria-hidden
      />
    </div>
  )
}

/** The options card: a header, the controls, and what the migration does and doesn't carry. */
export function OptionsCard({
  icon: Icon,
  children,
  note,
}: {
  icon: LucideIcon
  children: React.ReactNode
  note: string
}) {
  return (
    <section aria-label="Migration options" className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
      <div className="flex flex-col gap-4 px-5 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-muted text-primary" // design-ok: section icon tile, as in the design
            aria-hidden
          >
            <Icon className="size-5" />
          </span>
          <div className="flex flex-col">
            <h3 className="text-base font-semibold text-foreground">Migration options</h3>
            <p className="text-[13px] text-muted-foreground">Configure how the content should be migrated.</p>
          </div>
        </div>
        {children}
      </div>
      <div className="mx-5 mb-4 flex items-start gap-2.5 rounded-lg border border-primary/15 bg-brand-muted/60 px-4 py-2.5 text-[13px] text-foreground/80">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <p>{note}</p>
      </div>
    </section>
  )
}
