'use client'

/**
 * Shared pieces of the guest and workspace lifecycle pages (both themes): the
 * sponsor picker, the step list of a guided renewal, and the tones used for
 * renewal and invitation states. Everything else comes from the RENORYS kit.
 */

import { useState } from 'react'
import { Check, Circle, Pencil } from 'lucide-react'

import type { GuestAccessFollowUp, GuestAccessPath } from '@/lib/api/lifecycle'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import type { Tone } from '@/components/shared/status'
import { shortUpn } from '@/components/shared/governance/kit-page'

export const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60'

export function renewalTone(status: string | null | undefined): Tone {
  switch (status) {
    case 'Renewal Overdue':
      return 'danger'
    case 'Renewal Due':
    case 'Renewal Pending':
    case 'Owner replacement needed':
      return 'warning'
    case 'Active':
      return 'success'
    default:
      return 'neutral'
  }
}

/** The invitation state in words (Microsoft Graph's own values are kept on the record). */
export function invitationText(value: string | null | undefined): { text: string; tone: Tone } {
  switch (value) {
    case 'Accepted':
      return { text: 'Accepted', tone: 'success' }
    case 'PendingAcceptance':
      return { text: 'Waiting for the guest', tone: 'warning' }
    case 'Not sent':
      return { text: 'Not sent', tone: 'neutral' }
    case 'Account not found':
      return { text: 'Account not found', tone: 'danger' }
    default:
      return { text: value || 'Unknown', tone: 'neutral' }
  }
}

export function day(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '—'
}

/**
 * A person from the directory, held as their sign-in address (what the API takes). A value set
 * from outside (a saved sponsor) shows as typed text until someone is chosen.
 */
export function SponsorField({
  label,
  value,
  onChange,
  optional = false,
  testId,
}: {
  label: string
  value: string
  onChange: (upn: string) => void
  optional?: boolean
  testId?: string
}) {
  const [picked, setPicked] = useState<DirectoryPrincipal | null>(null)
  const shown = picked && (picked.email ?? '').toLowerCase() === value.toLowerCase() ? picked : null
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid={testId}>
      <span className="text-xs font-medium text-foreground">
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </span>
      <PrincipalPicker
        value={shown}
        onChange={(p) => {
          setPicked(p)
          onChange(p?.email ?? '')
        }}
        kinds={['user']}
        members
        label={label}
        placeholder={value && !shown ? value : 'Search people in your organisation…'}
      />
    </div>
  )
}

/**
 * The Primary sponsor of a new guest: the requester, filled in and shown by name, with Edit to
 * nominate someone else (product owner, 21 Dec 2026). A guest can't sponsor, so they are asked.
 */
export function PrimarySponsorField({
  me,
  value,
  onChange,
  testId,
}: {
  me: { upn: string; displayName: string } | null | undefined
  value: string
  onChange: (upn: string) => void
  testId?: string
}) {
  const [editing, setEditing] = useState(false)
  if (editing || !me || value.toLowerCase() !== me.upn.toLowerCase()) {
    return <SponsorField label="Primary sponsor" value={value} onChange={onChange} testId={testId} />
  }
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid={testId}>
      <span className="text-xs font-medium text-foreground">Primary sponsor</span>
      <div className="flex h-8 items-center gap-2 text-sm">
        <span className="truncate font-medium text-foreground" title={me.upn}>
          {me.displayName} <span className="font-normal text-muted-foreground">(you)</span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Edit the Primary sponsor"
          title="Nominate someone else"
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  )
}

export interface Step {
  key: string
  label: string
  hint: string
}

/** The guided steps of a renewal, with where the person is and what is done. */
export function StepList({
  steps,
  current,
  done,
  onSelect,
}: {
  steps: Step[]
  current: string
  done: Set<string>
  onSelect: (key: string) => void
}) {
  const index = Math.max(0, steps.findIndex((s) => s.key === current))
  return (
    <nav aria-label="Renewal progress" className="flex flex-col gap-2" data-testid="renewal-steps">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="flex flex-col gap-1">
        {steps.map((s, i) => {
          const active = s.key === current
          const finished = done.has(s.key)
          const reachable = finished || i <= index
          return (
            <li key={s.key}>
              <button
                type="button"
                disabled={!reachable}
                title={!reachable ? 'Finish the earlier steps first.' : undefined}
                onClick={() => onSelect(s.key)}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors',
                  active ? 'bg-brand-muted' : 'hover:bg-muted/60',
                  !reachable && 'cursor-not-allowed opacity-60',
                )}
              >
                {finished ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" />
                ) : (
                  <Circle className={cn('mt-0.5 size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium text-foreground">{s.label}</span>
                  {active && <span className="text-xs text-muted-foreground">{s.hint}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * Keep or remove, for one item of a renewal. Three states that look different in every theme (UAT, 28 Dec 2026):
 * selected is a solid fill with its own text colour and a tick; unselected is the card with readable text;
 * disabled is faded with a not-allowed cursor and says why (``disabledReason``), never only greyed out.
 */
export function KeepRemove({
  value,
  onChange,
  label,
  disabled,
  disabledReason,
}: {
  value: string | undefined
  onChange: (v: 'keep' | 'remove') => void
  label: string
  disabled?: boolean
  /** Shown as the tooltip and to screen readers when ``disabled``. */
  disabledReason?: string
}) {
  const why = disabled ? disabledReason : undefined
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-description={why}
      title={why}
      className={cn('inline-flex overflow-hidden rounded-md border border-border', disabled && 'cursor-not-allowed')}
    >
      {(['keep', 'remove'] as const).map((v) => {
        const on = value === v
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(v)}
            className={cn(
              'inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold transition-colors disabled:pointer-events-none disabled:opacity-55',
              on
                ? v === 'keep'
                  ? 'bg-success text-success-foreground'
                  : 'bg-destructive text-destructive-foreground'
                : 'bg-card text-foreground/80 hover:bg-muted hover:text-foreground',
            )}
            data-testid={`decision-${v}`}
            data-selected={on ? 'true' : undefined}
          >
            {on && <Check className="size-3" aria-hidden />}
            {v === 'keep' ? 'Keep' : 'Remove'}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Last successful sign-in, days since, and the inactivity highlight. Sign-in that can't be read is
 * said as such, never shown as inactivity.
 */
export function SignInValue({ guest }: {
  guest: { lastSignIn: string | null; lastSignInNote: string | null; signInAvailable: boolean; inactiveDays: number | null; inactive: boolean; inactivityThresholdDays: number }
}) {
  if (!guest.signInAvailable) {
    return <span className="text-muted-foreground" data-testid="guest-sign-in-unavailable">{guest.lastSignInNote} Not treated as inactivity.</span>
  }
  const when = guest.lastSignIn ? day(guest.lastSignIn) : 'No sign-in recorded'
  const since = guest.inactiveDays === null ? '' : guest.lastSignIn ? ` · ${guest.inactiveDays} days ago` : ` · ${guest.inactiveDays} days since the account was created`
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-testid="guest-sign-in">
      <span>{when}{since}</span>
      {guest.inactive && (
        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive" data-testid="guest-inactive">
          Inactive: no sign-in in {guest.inactivityThresholdDays} days
        </span>
      )}
    </span>
  )
}

/** What a guest's workspace list covers. */
export function CoverageNote({ text }: { text: string }) {
  return <p className="text-[11px] text-muted-foreground" data-testid="guest-workspace-coverage">Coverage: {text}</p>
}

/** How a guest reaches a workspace: each source named, with the group or permission behind it. */
export function AccessPaths({ paths }: { paths: GuestAccessPath[] }) {
  return (
    <ul className="flex flex-col gap-0.5" aria-label="Access source" data-testid="guest-access-paths">
      {paths.map((p) => (
        <li key={`${p.kind}:${p.detail}`} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <span className="font-medium text-foreground/90">{p.label}</span> · {p.role} · {p.detail}
        </li>
      ))}
    </ul>
  )
}

/** Access removals still waiting for someone outside RENORYS to act. */
export function AccessFollowUps({ items }: { items: GuestAccessFollowUp[] }) {
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-1.5 rounded-md border border-warning/40 p-3" aria-label="Access removal waiting" data-testid="guest-access-follow-ups">
      <h3 className="text-xs font-medium text-foreground">Access removal waiting</h3>
      <ul className="flex flex-col gap-2 text-[13px]">
        {items.map((f) => (
          <li key={f.id}>
            <span className="font-medium">{f.workspaceName}</span> · asked {day(f.askedAt)} of {f.askedOf.map(shortUpn).join(', ') || 'nobody'}
            {f.escalatedAt ? ` · administrators told ${day(f.escalatedAt)}` : ''}
            {f.steps.map((s) => <span key={s} className="block text-xs text-muted-foreground">{s}</span>)}
            {f.problems.map((s) => <span key={s} className="block text-xs text-destructive">{s}</span>)}
          </li>
        ))}
      </ul>
    </section>
  )
}
