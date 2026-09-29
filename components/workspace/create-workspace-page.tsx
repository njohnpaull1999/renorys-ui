'use client'

import { useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  AtSign,
  BadgeCheck,
  Building2,
  ClipboardList,
  FileText,
  Globe,
  Hash,
  LockKeyhole,
  ScrollText,
  ShieldCheck,
  ShieldHalf,
  TextCursorInput,
  UserCheck,
  UserRoundCog,
  UsersRound,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { getWorkspaceTypes, isApiConfigured, policyCheck } from '@/lib/api/client'
import type { PolicyEvaluation, WorkspaceTypeSpec } from '@/lib/api/types'
import { useApi } from '@/hooks/use-api'
import { useCurrentUser } from '@/hooks/use-current-user'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DataSourceBanner } from '@/components/shared/data-source'
import { PageHeader } from '@/components/shared/page-header'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import {
  FiveArrowsMark,
  GaddMark,
  HandshakeMark,
  TeamsLogo,
} from '@/components/shared/product-marks'

/**
 * Create a workspace, step 1: choose the workspace type.
 *
 * The types, the live summary and the policy checks all come from the
 * governance service. Continuing opens the guided flow with the type already
 * chosen; configuration, owners & access and review (steps 2–4) happen there,
 * exactly as before.
 */

const steps = [
  { title: 'Workspace type', hint: 'Choose the type' },
  { title: 'Configure', hint: 'Provide details' },
  { title: 'Owners & access', hint: 'Set permissions' },
  { title: 'Review', hint: 'Check and create' },
]

/** Policy rows shown before the remaining passed ones are summarised. */
const POLICY_LIMIT = 6

/** How each type is recognised at a glance: full-colour marks, as in the design. */
const typeMark: Record<string, typeof SharePointLogo> = {
  'SharePoint Site': SharePointLogo,
  'Microsoft Team': TeamsLogo,
  'External Collaboration': HandshakeMark,
  'GADD Deal Site': GaddMark,
  'Five Arrows Deal Site': FiveArrowsMark,
}

/** What each policy rule is about, by the service's rule id. */
const ruleIcon: Record<string, LucideIcon> = {
  'name-present': TextCursorInput,
  'division-valid': Building2,
  'sensitivity-allowed': ShieldHalf,
  'two-owners': UsersRound,
  'owners-distinct': UserRoundCog,
  'approver-separate': UserCheck,
  'external-boundary': Globe,
  'sconf-internal-only': LockKeyhole,
  'guest-domains': AtSign,
  'deal-code': Hash,
  justification: FileText,
  retention: ClipboardList,
  certification: BadgeCheck,
  audit: ScrollText,
}

export function CreateWorkspacePage({
  onStart,
  onBack,
}: {
  onStart: (workspaceType: string) => void
  onBack: () => void
}) {
  const { data: specs, loading } = useApi(getWorkspaceTypes)
  const [selected, setSelected] = useState<string | null>(null)
  const spec = useMemo(
    () => specs?.find((s) => s.type === selected) ?? specs?.[0] ?? null,
    [specs, selected],
  )
  const chosen = spec?.type ?? null

  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 py-5 md:px-6 lg:px-8">
        <PageHeader
          title="Create a workspace"
          description="Create a governed workspace using your organisation's policies."
        />
        <DataSourceBanner />

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section
            aria-label="Select workspace type"
            className="flex min-w-0 flex-col rounded-lg border border-border/70 bg-card shadow-xs"
          >
            <Stepper current={0} />

            <div className="flex flex-col gap-1 px-5 pt-5">
              <h2 className="text-xl font-bold tracking-tight text-foreground">Select workspace type</h2>
              <p className="text-sm text-muted-foreground">
                Choose the type of workspace you want to create. Each option is governed and
                preconfigured according to your organisation&apos;s policies.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 px-5 py-4">
              {loading &&
                [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[72px] w-full rounded-lg" />)}
              {!loading && !specs?.length && (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
                  Workspace types aren&apos;t available: the governance service didn&apos;t respond.
                </p>
              )}
              {specs?.map((s) => (
                <TypeRow
                  key={s.type}
                  spec={s}
                  selected={s.type === chosen}
                  onSelect={() => setSelected(s.type)}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
              <Button variant="outline" size="lg" onClick={onBack} className="bg-card px-4">
                <ChevronLeft data-icon="inline-start" />
                Back
              </Button>
              <div className="flex items-center gap-3">
                <span className="hidden text-xs text-muted-foreground md:inline">
                  Details, owners and review continue in the guided flow.
                </span>
                <Button
                  size="lg"
                  className="px-4"
                  data-testid="create-workspace-continue"
                  disabled={!chosen || !isApiConfigured}
                  onClick={() => chosen && onStart(chosen)}
                >
                  Continue
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-4">
            <LiveSummary spec={spec} />
            <PolicyChecks spec={spec} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Stepper({ current }: { current: number }) {
  return (
    <ol className="grid grid-cols-2 gap-y-3 border-b border-border/70 px-5 pt-4 md:grid-cols-4">
      {steps.map((step, i) => {
        const active = i === current
        const done = i < current
        return (
          <li
            key={step.title}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2.5 border-b-2 pb-3',
              active ? 'border-primary' : 'border-transparent',
            )}
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                active && 'border-primary bg-primary text-primary-foreground',
                done && 'border-success bg-success text-success-foreground',
                !active && !done && 'border-border bg-card text-muted-foreground',
              )}
            >
              {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className={cn('truncate text-[13px] font-medium', active ? 'text-foreground' : 'text-foreground/70')}>
                {step.title}
              </span>
              <span className="truncate text-[11.5px] text-muted-foreground">{step.hint}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function TypeRow({
  spec,
  selected,
  onSelect,
}: {
  spec: WorkspaceTypeSpec
  selected: boolean
  onSelect: () => void
}) {
  const Mark = typeMark[spec.type] ?? SharePointLogo
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-testid="workspace-type-option"
      onClick={onSelect}
      className={cn(
        'group flex items-center gap-5 rounded-lg border px-5 py-4 text-left transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
        selected
          ? 'border-primary/60 bg-brand-muted/60 shadow-xs'
          : 'border-border/80 bg-card hover:border-primary/35 hover:bg-muted/30',
      )}
    >
      <span className="flex w-12 shrink-0 justify-center" aria-hidden>
        <Mark className="size-11" /> {/* design-ok: product/type mark, not an icon */}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[17px] font-bold tracking-tight text-foreground">{spec.type}</span>
        <span className="text-sm text-muted-foreground">{spec.description}</span>
      </span>
      <ChevronRight
        className={cn('size-5 shrink-0', selected ? 'text-primary' : 'text-muted-foreground/60 group-hover:text-foreground')}
        aria-hidden
      />
    </button>
  )
}

/** What is known once a type is chosen; the rest is answered in the flow. */
function LiveSummary({ spec }: { spec: WorkspaceTypeSpec | null }) {
  const { user } = useCurrentUser()
  const rows: [string, string | null][] = [
    ['Workspace type', spec?.type ?? null],
    ['Name', null],
    ['Governed name', null],
    ['Division', spec?.lockedDivisionCode ?? null],
    ['Sensitivity', null],
    ['Primary owner', user?.upn ?? null],
    ['Secondary owner', null],
    ['External sharing', null],
    ['Template', spec?.templateName ?? null],
    ['Retention', spec ? `${spec.retentionYears} years` : null],
    ['Certification', spec ? `Every ${spec.certificationIntervalDays} days` : null],
  ]
  const known = rows.filter(([, v]) => v).length

  return (
    <section
      aria-label="Live summary"
      className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs"
    >
      <header className="flex items-start gap-3 border-b border-border/70 px-4 py-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-muted text-primary" aria-hidden>
          <ShieldCheck className="size-5" />
        </span>
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-foreground">Live summary</h2>
          <p className="text-xs text-muted-foreground">Checked against policy by the governance service</p>
        </div>
      </header>
      <div className="flex flex-col gap-2 px-4 pt-3.5">
        <div className="flex items-center justify-between text-[13px] font-medium text-foreground">
          Completeness
          <span className="tabular-nums text-muted-foreground">
            {known}/{rows.length}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Request completeness"
          aria-valuemin={0}
          aria-valuemax={rows.length}
          aria-valuenow={known}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-200"
            style={{ width: `${(known / rows.length) * 100}%` }}
          />
        </div>
      </div>
      <dl className="flex flex-col px-4 py-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className={cn('truncate text-right', value ? 'font-medium text-foreground' : 'text-muted-foreground/60')}>
              {value ?? 'Awaiting…'}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * The service's own policy rules, evaluated against what is known so far.
 * A rule that can't pass yet is "Pending": it is checked again as each
 * answer is given in the flow.
 */
function PolicyChecks({ spec }: { spec: WorkspaceTypeSpec | null }) {
  const { user } = useCurrentUser()
  const [evaluation, setEvaluation] = useState<PolicyEvaluation | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!spec || !isApiConfigured) return
    const controller = new AbortController()
    setFailed(false)
    policyCheck(
      {
        workspaceType: spec.type,
        templateId: spec.templateId,
        divisionCode: spec.lockedDivisionCode,
        primaryOwner: user?.upn ?? null,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setEvaluation(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [spec, user?.upn])

  // Pending first: they are what the next steps must satisfy. Every pending
  // rule is always listed; passed ones fill the rest up to the limit.
  const findings = evaluation?.findings ?? []
  const pending = findings.filter((f) => !f.passed)
  const passed = findings.filter((f) => f.passed)
  const room = Math.max(0, POLICY_LIMIT - pending.length)
  const shown = [...pending, ...passed.slice(0, room)]
  const hiddenPassed = passed.length - Math.min(passed.length, room)

  return (
    <section
      aria-label="Policy checks"
      className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs"
    >
      <header className="flex items-start gap-3 border-b border-border/70 px-4 py-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-muted text-success" aria-hidden>
          <ShieldCheck className="size-5" />
        </span>
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-foreground">Policy checks</h2>
          <p className="text-xs text-muted-foreground">Validated again as you answer each question</p>
        </div>
      </header>
      <ul className="flex flex-col px-4 py-2">
        {!evaluation && !failed &&
          [0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="py-1.5">
              <Skeleton className="h-5 w-full" />
            </li>
          ))}
        {failed && (
          <li className="py-3 text-[13px] text-muted-foreground">
            Checks run when you continue.
          </li>
        )}
        {shown.map((f) => (
          <li
            key={f.ruleId}
            className="flex items-center justify-between gap-3 border-b border-border/50 py-2 text-[13px] last:border-b-0"
            title={f.detail}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <RuleIcon ruleId={f.ruleId} />
              <span className="truncate text-foreground/85">{f.title}</span>
            </span>
            {f.passed ? (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success">
                <Check className="size-3.5" aria-hidden />
                Passed
              </span>
            ) : (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-warning">
                <Clock3 className="size-3.5" aria-hidden />
                Pending
              </span>
            )}
          </li>
        ))}
        {hiddenPassed > 0 && (
          <li className="pt-2 text-xs text-muted-foreground">
            and {hiddenPassed} more {hiddenPassed === 1 ? 'check' : 'checks'} passed
          </li>
        )}
      </ul>
    </section>
  )
}

function RuleIcon({ ruleId }: { ruleId: string }) {
  const Icon = ruleIcon[ruleId] ?? ShieldCheck
  return <Icon className="size-4 shrink-0 text-primary" aria-hidden />
}
