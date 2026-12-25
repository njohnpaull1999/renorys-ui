'use client'

/**
 * Find & Request Access (both themes): search the tenant's sites and Teams,
 * ask for one of the access options the site really uses, follow your
 * requests; and, on Approvals, the owner's side: approve (optionally another
 * eligible group), reject, ask for more information, retry a failed change.
 *
 * Everything that matters is decided by the API: who can find a site, which
 * options exist (read live from Microsoft 365), who may decide, and whether
 * the change was verified. The UI explains the outcome; it never decides it.
 */

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, Loader2, MessageCircleQuestion, Search, X } from 'lucide-react'

import {
  approveAccess,
  askMoreInfo,
  cancelAccessRequest,
  resubmitAccessRequest,
  durationLabel,
  getAccessOptions,
  getDecisionOptions,
  listMyAccessRequests,
  optionText,
  raiseAccessRequest,
  rejectAccess,
  respondMoreInfo,
  searchAccess,
  type AccessOption,
  type AccessRequest,
  type AccessSearchItem,
  type AccessStatus,
  type SiteAccessOptions,
} from '@/lib/api/access-requests'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { linkedItem } from '@/lib/deep-link'
import { useShowItem } from '@/hooks/use-show-item'
import { GOVERNANCE_LABELS, type GovernanceStatus } from '@/lib/api/my-workspaces'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import { OpenTeamsButton, ProductChip } from '@/components/shared/my-workspaces/inventory'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import type { Navigate } from '@/components/shared/views'
import {
  ActionError,
  EmptyNote,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  WithTip,
  errorText,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60'

export const accessTone: Record<AccessStatus, Tone> = {
  'Awaiting Approval': 'warning',
  'More Information Requested': 'warning',
  Approved: 'info',
  Provisioning: 'info',
  Completed: 'success',
  Failed: 'danger',
  Rejected: 'danger',
  Cancelled: 'neutral',
  Expired: 'neutral',
}

const MIN_JUSTIFICATION = 10

/** The guest a request was raised for (by name where known), or null. */
export function guestOf(r: AccessRequest): string | null {
  return r.onBehalfOfGuest ? r.requestedForName || shortUpn(r.requestedFor ?? '') : null
}

/** Who a request raised for someone else is for: "guest Name" or "Name"; null for a person's own request. */
export function recipientOf(r: AccessRequest): string | null {
  if (!r.onBehalf && !r.onBehalfOfGuest) return null
  const name = r.requestedForName || shortUpn(r.requestedFor ?? '')
  return r.onBehalfOfGuest ? `guest ${name}` : name
}

type RequestedFor = 'self' | 'internal' | 'guest'


/** The site's governance status in the shared three terms (older APIs send only `managed`). */
function governanceOfItem(item: AccessSearchItem): GovernanceStatus {
  return item.governance ?? (item.managed ? 'managed' : 'not-managed')
}

export function approverText(r: AccessRequest): string {
  const stage = r.stages.find((s) => s.current) ?? r.stages[r.stages.length - 1]
  if (!stage) return '—'
  if (stage.resolve === 'site-owners') {
    return stage.alternates.length ? `owners: ${stage.alternates.map(shortUpn).join(', ')}` : "the site's owners"
  }
  if (stage.resolve === 'delegated') return 'delegated approvers'
  return [stage.approver, ...stage.alternates].map(shortUpn).join(', ')
}

type AccessEvent = AccessRequest['events'][number]

function lastEvent(r: AccessRequest, action: string): AccessEvent | null {
  return [...r.events].reverse().find((e) => e.action === action) ?? null
}

/**
 * Questions, answers, reasons and errors are free text of any length: they
 * wrap (long unbroken strings too) and keep their line breaks, instead of
 * running into the next table column.
 */
const wrapText = 'whitespace-pre-wrap break-words [overflow-wrap:anywhere]'

const CONVERSATION = ['asked for more information', 'answered']

const EVENT_TEXT: Record<string, string> = {
  requested: 'Requested',
  approved: 'Approved',
  rejected: 'Rejected',
  'asked for more information': 'Asked for more information',
  answered: 'Answered',
  cancelled: 'Cancelled',
  provisioning: 'Adding the access',
  failed: 'Couldn’t add the access',
  completed: 'Completed',
  expired: 'Expired',
}

/** Free text people wrote (questions, answers, reasons, errors) is quoted; RENORYS's own notes are not. */
const QUOTED = new Set(['asked for more information', 'answered', 'rejected', 'failed'])

function actorText(actor: string): string {
  return actor === 'RENORYS' ? 'RENORYS' : shortUpn(actor)
}

/** A request's history, oldest first, with every question, answer and reason in full. */
export function RequestHistory({ request, only, label = 'Request history' }: { request: AccessRequest; only?: string[]; label?: string }) {
  const events = only ? request.events.filter((e) => only.includes(e.action)) : request.events
  if (events.length === 0) return null
  return (
    <ol className="flex min-w-0 flex-col gap-2.5" aria-label={label} data-testid="request-history">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="flex min-w-0 flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{EVENT_TEXT[e.action] ?? e.action}</span>
            {' · '}
            {actorText(e.actor)}
            {' · '}
            <time dateTime={e.at}>{formatWhen(e.at)}</time>
          </p>
          {e.detail &&
            (QUOTED.has(e.action) ? (
              <blockquote className={`border-l-2 border-border pl-3 text-sm text-foreground ${wrapText}`}>{e.detail}</blockquote>
            ) : (
              <p className={`text-xs text-muted-foreground ${wrapText}`}>{e.detail}</p>
            ))}
        </li>
      ))}
    </ol>
  )
}

/** A heading, who and when, and the full text: the open question, a rejection reason. */
function NotePanel({ heading, event, tone = 'warning', testId }: {
  heading: string
  event: AccessEvent
  tone?: 'warning' | 'danger'
  testId: string
}) {
  return (
    <div
      className={`flex min-w-0 flex-col gap-1.5 rounded-md border px-3 py-2 ${
        tone === 'warning' ? 'border-warning/40 bg-warning-muted/40' : 'border-destructive/30 bg-destructive-muted/40'
      }`}
      data-testid={testId}
    >
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        {tone === 'warning' && <MessageCircleQuestion className="size-4 shrink-0 text-warning-foreground" aria-hidden />}
        {heading}
      </p>
      <p className="text-xs text-muted-foreground">
        {actorText(event.actor)} · <time dateTime={event.at}>{formatWhen(event.at)}</time>
      </p>
      {event.detail && <blockquote className={`border-l-2 border-border pl-3 text-sm text-foreground ${wrapText}`}>{event.detail}</blockquote>}
    </div>
  )
}

// --- search -----------------------------------------------------------------------------

function useAccessSearch(q: string) {
  const [items, setItems] = useState<AccessSearchItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) {
      setItems([])
      setError(null)
      return
    }
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      setLoading(true)
      searchAccess(text, ctrl.signal)
        .then((r) => {
          setItems(r.items)
          setError(null)
        })
        .catch((e) => !ctrl.signal.aborted && setError(errorText(e, 'That didn’t work. Try again.')))
        .finally(() => !ctrl.signal.aborted && setLoading(false))
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [q])
  return { items, loading, error }
}

/** Has access to a Team's SharePoint site without being in the Team. */
const siteOnly = (item: AccessSearchItem) => item.product === 'teams' && item.teamMember === false

function stateText(item: AccessSearchItem): { text: string; tone: Tone } {
  if (item.accessState === 'has-access') {
    const role = item.currentRole?.toLowerCase()
    // A Visitor of a Team's SharePoint site is not described as a member of the Team.
    return { text: siteOnly(item) ? `You have ${role} access to its SharePoint site` : `You have ${role} access`, tone: 'success' }
  }
  if (item.accessState === 'pending') return { text: 'Request open', tone: 'warning' }
  return { text: 'Request access', tone: 'neutral' }
}

function SiteSearch({ onPick }: { onPick: (item: AccessSearchItem) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const { items, loading, error } = useAccessSearch(q)
  const listId = useId()
  const show = open && q.trim().length >= 2

  const pick = (item: AccessSearchItem) => {
    onPick(item)
    setOpen(false)
    setQ(item.name)
  }

  return (
    <div className="relative max-w-2xl">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && items[active] ? `${listId}-${active}` : undefined}
        aria-label="Search sites and Teams"
        placeholder="Search sites and Teams by name (2 letters or more)"
        className="h-10 pl-9"
        value={q}
        data-testid="access-search"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!show) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((i) => Math.min(items.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(0, i - 1))
          } else if (e.key === 'Enter' && items[active]) {
            e.preventDefault()
            pick(items[active])
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {loading && (
        <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
      )}
      {show && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching sites and Teams"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
          data-testid="access-results"
        >
          {error && <li className="px-3 py-2 text-sm text-destructive">{error}</li>}
          {!error && !loading && items.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">No site or Team you can request matches “{q.trim()}”.</li>
          )}
          {items.map((item, i) => {
            const s = stateText(item)
            return (
              <li
                key={item.siteId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${i === active ? 'bg-muted' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(item)}
              >
                <ProductChip item={item} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{item.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.product === 'teams' ? 'Microsoft Team' : 'SharePoint site'}
                    {item.division ? ` · ${item.division}` : ''}
                    {governanceOfItem(item) === 'managed' ? '' : ` · ${GOVERNANCE_LABELS[governanceOfItem(item)]}`}
                  </span>
                </span>
                <StatusIndicator tone={s.tone}>{s.text}</StatusIndicator>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// --- the request form ----------------------------------------------------------------------

function OptionChoice({ options, value, onChange }: { options: AccessOption[]; value: string; onChange: (v: string) => void }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as string)} aria-label="Access you need">
      {options.map((o) => (
        <label key={o.id} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border/70 px-3 py-2">
          <RadioGroupItem value={o.id} className="mt-0.5" />
          <span className="flex min-w-0 flex-col">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
              {o.label}
              {o.sharepointOnly && <ToneBadge tone="neutral">SharePoint only</ToneBadge>}
            </span>
            <span className="text-xs text-muted-foreground">
              {o.role} · permission levels: {o.levels.join(', ')}
              {o.kind === 'team-member' ? ' · joins the Team and its channels' : ''}
              {o.sharepointOnly ? ' · the files, without joining the Team' : ''}
            </span>
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}

function RequestPanel({ item, onDone, onClose }: { item: AccessSearchItem; onDone: () => void; onClose: () => void }) {
  const openWorkspace = useOpenWorkspace()
  const [data, setData] = useState<SiteAccessOptions | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [option, setOption] = useState('')
  const [duration, setDuration] = useState<string>('')
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<AccessRequest | null>(null)
  // Requested for: Myself (the default), another internal user, or an existing guest (External
  // Collaboration workspaces only).
  const [forWho, setForWho] = useState<RequestedFor>('self')
  const [person, setPerson] = useState<DirectoryPrincipal | null>(null)
  const forGuest = forWho === 'guest'
  const forOther = forWho !== 'self'

  useEffect(() => {
    const ctrl = new AbortController()
    setData(null)
    setLoadError(null)
    setSent(null)
    setForWho('self')
    setPerson(null)
    getAccessOptions(item.siteId, ctrl.signal)
      .then((d) => {
        setData(d)
        setOption(d.options[0]?.id ?? '')
      })
      .catch((e) => !ctrl.signal.aborted && setLoadError(errorText(e, 'That didn’t work. Try again.')))
    return () => ctrl.abort()
  }, [item.siteId])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await raiseAccessRequest({
        siteId: item.siteId,
        optionId: option,
        justification: why.trim(),
        durationDays: duration ? Number(duration) : null,
        ...(forOther && person
          ? { onBehalfOf: person.email ?? person.id, recipientType: forGuest ? ('guest' as const) : ('internal' as const) }
          : {}),
      })
      setSent(r)
      setPerson(null)
      onDone()
    } catch (e) {
      setError(errorText(e, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const guestInfo = data?.guest ?? null
  const internalInfo = data?.internal ?? null
  const choice = (who: RequestedFor) =>
    who === 'guest'
      ? { options: guestInfo?.options ?? [], durations: (guestInfo?.durations ?? []) as (number | null)[] }
      : who === 'internal'
        ? { options: internalInfo?.options ?? [], durations: internalInfo?.durations ?? [] }
        : { options: data?.options ?? [], durations: data?.durations ?? [] }
  const { options, durations } = choice(forWho)
  const choose = (who: RequestedFor) => {
    setForWho(who)
    setPerson(null)
    setError(null)
    const next = choice(who)
    if (!next.options.some((o) => o.id === option)) setOption(next.options[0]?.id ?? '')
    // Guest access always ends: no "until removed" for a guest.
    const allowed = next.durations.map((d) => (d == null ? '' : String(d)))
    if (!allowed.includes(duration)) setDuration(allowed.includes('') ? '' : (allowed[0] ?? ''))
  }
  const formOpen = forWho === 'guest' ? !!guestInfo?.allowed : forWho === 'internal' ? !!internalInfo?.allowed : !!data?.requestable
  const showChoice = !!internalInfo || !!guestInfo

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border/70 bg-card p-4" aria-label={`Request access to ${item.name}`} data-testid="access-request-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ProductChip item={item} />
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-foreground">{item.name}</h2>
            <p className="text-xs text-muted-foreground">
              {GOVERNANCE_LABELS[governanceOfItem(item)]}
              {item.division ? ` · ${item.division}` : ''}
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </Button>
      </div>

      {item.accessState === 'has-access' && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/40 px-3 py-2"
          data-testid="existing-access"
        >
          <p className="min-w-0 text-sm text-foreground">
            {item.accessVia ?? `You have ${item.currentRole?.toLowerCase()} access`}
            {item.product === 'teams' && (
              <span className="block text-xs text-muted-foreground">
                {item.teamMember
                  ? 'You are in the Team.'
                  : 'You are not in the Team: your access is to its SharePoint site only.'}
              </span>
            )}
          </p>
          <div className="flex flex-wrap items-start gap-2">
            {item.currentRole === 'Owner' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => (item.workspaceId ? openWorkspace(item.workspaceId) : openWorkspace(item.siteId, 'all'))}
                data-testid="existing-access-manage"
              >
                {governanceOfItem(item) === 'managed' ? 'Manage' : 'Review'}
              </Button>
            )}
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                data-testid="existing-access-sharepoint"
              >
                Open SharePoint
              </a>
            )}
            {item.product === 'teams' && item.teamMember && <OpenTeamsButton siteId={item.siteId} />}
          </div>
        </div>
      )}

      {loadError && <ActionError message={loadError} />}
      {!data && !loadError && <LoadingRows rows={2} />}

      {data && sent && (
        <p className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm text-foreground" role="status">
          {recipientOf(sent) ? `Request for ${recipientOf(sent)} sent to ` : 'Request sent to '}
          {approverText(sent)}. You’ll be notified when it’s decided; follow it below.
        </p>
      )}

      {data && !sent && data.pendingRequest && (
        <p className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-foreground">
          You already have a request open for this {item.product === 'teams' ? 'Team' : 'site'} ({data.pendingRequest.status.toLowerCase()}).
        </p>
      )}

      {data && !sent && !data.pendingRequest && data.currentAccess && data.options.length === 0 && (
        <p className="text-sm text-muted-foreground">
          You already have {data.currentAccess.toLowerCase()} access.{' '}
          {item.url && (
            <a className="text-primary underline-offset-2 hover:underline" href={item.url} target="_blank" rel="noreferrer">
              Open it
            </a>
          )}
        </p>
      )}

      {data && !sent && !data.pendingRequest && data.options.length === 0 && !data.currentAccess && (
        <p className="text-sm text-muted-foreground">This {item.product === 'teams' ? 'Team' : 'site'} doesn’t offer access that can be requested here.</p>
      )}

      {data && !sent && showChoice && (
        <div className="flex flex-col gap-2" data-testid="requested-for">
          <label className="flex flex-col gap-1.5 sm:max-w-sm">
            <span className="text-sm font-medium text-foreground">Requested for</span>
            <select
              className={selectClass}
              value={forWho}
              onChange={(e) => choose(e.target.value as RequestedFor)}
              aria-label="Requested for"
              data-testid="requested-for-select"
            >
              <option value="self">Myself ({data.requester.upn})</option>
              {internalInfo && (
                <option value="internal" disabled={!internalInfo.allowed}>Another internal user</option>
              )}
              {guestInfo && (
                <option value="guest" disabled={!guestInfo.allowed}>Existing Guest User</option>
              )}
            </select>
          </label>
          {internalInfo && !internalInfo.allowed && internalInfo.reason && (
            <p className={`text-xs text-muted-foreground ${wrapText}`} data-testid="internal-request-blocked">
              {internalInfo.reason}
            </p>
          )}
          {guestInfo && !guestInfo.allowed && guestInfo.reason && (
            <p className={`text-xs text-muted-foreground ${wrapText}`} data-testid="guest-request-blocked">
              Access can’t be requested for a guest here: {guestInfo.reason}
            </p>
          )}
          {forWho === 'internal' && (
            <div className="flex flex-col gap-1 text-sm">
              <PrincipalPicker
                value={person}
                onChange={setPerson}
                kinds={['user']}
                internalOnly
                label="Person to request access for"
                placeholder="Search colleagues…"
              />
              <span className={`text-xs text-muted-foreground ${wrapText}`}>
                Any colleague with an active account. They are checked as if they had asked: the site’s owners approve
                as for any request, and only they are given the access. Workspace access is independent of RENORYS and
                no licence is assigned; they need a RENORYS licence only to use RENORYS itself.
              </span>
            </div>
          )}
          {forGuest && (
            <div className="flex flex-col gap-1 text-sm">
              <PrincipalPicker
                value={person}
                onChange={setPerson}
                kinds={['user']}
                guestsOnly
                label="Guest to request access for"
                placeholder="Search existing guests…"
              />
              <span className={`text-xs text-muted-foreground ${wrapText}`}>
                Only a guest who already exists in your organisation’s directory. To invite someone new, use Guest Users. The
                site’s owners approve as for any request; RENORYS doesn’t change sharing settings.
                {guestInfo?.approvedDomains.length ? ` Approved domains: ${guestInfo.approvedDomains.join(', ')}.` : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {data && !sent && formOpen && (
        <div className="flex flex-col gap-4">
          {!forOther && data.currentAccess && (
            <p className="text-sm text-muted-foreground">You have {data.currentAccess.toLowerCase()} access now; you can ask for more.</p>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">{forGuest ? 'Access the guest needs' : forOther ? 'Access they need' : 'Access you need'}</span>
            <OptionChoice options={options} value={option} onChange={setOption} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">How long</span>
              <select className={selectClass} value={duration} onChange={(e) => setDuration(e.target.value)} aria-label="How long">
                {durations.map((d) => (
                  <option key={d ?? 'none'} value={d ?? ''}>
                    {durationLabel(d)}
                  </option>
                ))}
              </select>
            </label>
            {!showChoice && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-foreground">Requested for</span>
                <span className="flex h-9 items-center truncate rounded-lg border border-border/70 bg-muted/40 px-3 text-sm text-muted-foreground">
                  {data.requester.upn}
                </span>
              </div>
            )}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-foreground">{forGuest ? 'Why the guest needs it' : forOther ? 'Why they need it' : 'Why you need it'}</span>
            <Textarea
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder={
                forGuest
                  ? 'What the guest will be working on, and for how long. The owners see this.'
                  : forOther
                    ? 'What they’ll be working on, and for how long. The owners see this.'
                    : 'What you’ll be working on, and for how long. The owners see this.'
              }
              rows={3}
              maxLength={2000}
              aria-label="Justification"
            />
            <span className="text-xs text-muted-foreground">At least {MIN_JUSTIFICATION} characters.</span>
          </label>
          <ActionError message={error} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={submit}
              disabled={
                busy ||
                !option ||
                why.trim().length < MIN_JUSTIFICATION ||
                (forOther && (!person || (forGuest ? !person.guest : !!person.guest)))
              }
              data-testid="submit-access-request"
            >
              {busy ? 'Sending…' : 'Submit request'}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

// --- my requests ---------------------------------------------------------------------------

function TextDialog({
  open,
  title,
  description,
  label,
  submitLabel,
  destructive,
  context,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  description: string
  /** Shown above the text field, e.g. the question being answered. */
  context?: ReactNode
  label: string
  submitLabel: string
  destructive?: boolean
  onClose: () => void
  onSubmit: (text: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSubmit(text.trim())
      setText('')
      onClose()
    } catch (e) {
      setError(errorText(e, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className={wrapText}>{title}</DialogTitle>
          <DialogDescription className={wrapText}>{description}</DialogDescription>
        </DialogHeader>
        {context}
        <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground">
          {label}
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={2000}
                    className="max-h-64 font-normal [field-sizing:fixed]" />
          <span className="text-xs font-normal text-muted-foreground">{text.length} / 2,000 characters</span>
        </label>
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={go} disabled={busy || !text.trim()}>
            {busy ? 'Sending…' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MyAccessRequests({ reloadKey }: { reloadKey: number }) {
  const { data, error, loading, reload } = useLoad(listMyAccessRequests)
  const [linked] = useState(() => linkedItem('find-access'))
  useShowItem(linked, data !== null)
  const [answering, setAnswering] = useState<AccessRequest | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const [actionError, setActionError] = useState<string | null>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    reload()
  }, [reloadKey, reload])

  const items = data?.items ?? []
  const cancel = async (r: AccessRequest) => {
    setActionError(null)
    try {
      await cancelAccessRequest(r.id)
      reload()
    } catch (e) {
      setActionError(errorText(e, 'That didn’t work. Try again.'))
    }
  }
  const resubmit = async (r: AccessRequest) => {
    setActionError(null)
    try {
      await resubmitAccessRequest(r.id)
      reload()
    } catch (e) {
      setActionError(errorText(e, 'That didn’t work. Try again.'))
    }
  }

  return (
    <section className="flex flex-col gap-2" aria-label="My access requests" data-testid="my-access-requests">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">My access requests</h2>
        <RefreshButton onClick={reload} loading={loading} />
      </div>
      <ActionError message={error ?? actionError} />
      {loading && !data && <LoadingRows rows={2} />}
      {data && items.length === 0 && <EmptyNote>You haven’t requested access to anything yet.</EmptyNote>}
      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Site or Team</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">With</TableHead>
                <TableHead className="hidden md:table-cell">Updated</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r) => {
                const asked = r.canRespond ? lastEvent(r, 'asked for more information') : null
                const rejected = r.status === 'Rejected' ? lastEvent(r, 'rejected') : null
                const failed = r.status === 'Failed' ? r.lastError : null
                const open = expanded.has(r.id)
                const shown = r.grantedOption ?? r.requestedOption
                const detailsId = `access-request-${r.id}`
                const panel = !!asked || !!rejected || !!failed || open
                return (
                  <Fragment key={r.id}>
                    <TableRow className={panel ? 'border-b-0' : undefined} data-item={r.id} data-testid="access-request-row">
                      <TableCell>
                        <span className="block max-w-[14rem] truncate font-medium lg:max-w-xs" title={r.siteName}>{r.siteName}</span>
                        {recipientOf(r) && (
                          <span className="block max-w-[14rem] truncate text-xs text-muted-foreground lg:max-w-xs" data-testid="requested-for-recipient">
                            For {recipientOf(r)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="block max-w-[12rem] truncate" title={shown.label}>{shown.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {r.expiresAt ? `until ${formatWhen(r.expiresAt, false)}` : durationLabel(r.durationDays)}
                        </span>
                        {r.respondBy && (r.status === 'Awaiting Approval' || r.status === 'More Information Requested') && (
                          <span className="block text-xs text-muted-foreground" data-testid="respond-by">
                            Request expires {formatWhen(r.respondBy, false)} if undecided
                          </span>
                        )}
                        {r.requestExpired && (
                          <span className="block text-xs text-muted-foreground">Expired without a decision</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusIndicator tone={accessTone[r.status] ?? 'neutral'}>{r.status}</StatusIndicator>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className="block max-w-[12rem] truncate" title={approverText(r)}>{approverText(r)}</span>
                      </TableCell>
                      <TableCell className="hidden tabular-nums md:table-cell">{formatWhen(r.updatedAt)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={detailsId} onClick={() => toggle(r.id)}>
                          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          Details
                        </Button>
                        {r.canRespond && (
                          <Button variant="outline" size="sm" onClick={() => setAnswering(r)}>
                            Answer
                          </Button>
                        )}
                        {r.canCancel && (
                          <Button variant="ghost" size="sm" onClick={() => cancel(r)}>
                            Cancel request
                          </Button>
                        )}
                        {r.canResubmit && (
                          <Button variant="outline" size="sm" onClick={() => resubmit(r)} data-testid="resubmit-access">
                            Submit again
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {panel && (
                      <TableRow id={detailsId} className="hover:bg-transparent" data-testid="access-request-details">
                        <TableCell colSpan={6} className="pt-0 whitespace-normal">
                          <div className="flex max-w-3xl min-w-0 flex-col gap-3 pb-1">
                            {asked && <NotePanel heading="Additional information requested" event={asked} testId="open-question" />}
                            {rejected && !open && <NotePanel heading="Reason for rejection" event={rejected} tone="danger" testId="rejection-reason" />}
                            {failed && !open && <p className={`text-xs text-destructive ${wrapText}`}>Couldn’t add the access: {failed}</p>}
                            {open && <RequestHistory request={r} />}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <TextDialog
        open={answering !== null}
        title="Answer the approver’s question"
        description="Your answer goes back to the approver, who then decides. It’s kept with the request."
        context={
          answering && (
            <div className="flex min-w-0 flex-col gap-3">
              {lastEvent(answering, 'asked for more information') && (
                <NotePanel heading="Additional information requested" event={lastEvent(answering, 'asked for more information')!} testId="answer-question" />
              )}
              {answering.events.filter((e) => CONVERSATION.includes(e.action)).length > 1 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs text-muted-foreground">Earlier questions and answers</summary>
                  <div className="mt-2"><RequestHistory request={answering} only={CONVERSATION} label="Questions and answers" /></div>
                </details>
              )}
            </div>
          )
        }
        label="Your answer"
        submitLabel="Send answer"
        onClose={() => setAnswering(null)}
        onSubmit={async (text) => {
          if (answering) await respondMoreInfo(answering.id, text)
          reload()
        }}
      />
    </section>
  )
}

export function FindAccessPage(_: { navigate: Navigate }) {
  const [picked, setPicked] = useState<AccessSearchItem | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  return (
    <GovernancePage
      title="Find & Request Access"
      description="Find a SharePoint site or Team and ask its owners for access. They decide; RENORYS adds you and confirms it in Microsoft 365."
      testId="find-access-page"
    >
      <SiteSearch onPick={setPicked} />
      {picked && (
        <RequestPanel item={picked} onClose={() => setPicked(null)} onDone={() => setReloadKey((k) => k + 1)} />
      )}
      <MyAccessRequests reloadKey={reloadKey} />
    </GovernancePage>
  )
}

// --- the owner's side (Approvals) -------------------------------------------------------------

function ApproveDialog({ item, open, onClose, onDone }: { item: AccessRequest; open: boolean; onClose: () => void; onDone: () => void }) {
  const [options, setOptions] = useState<AccessOption[] | null>(null)
  const [option, setOption] = useState(item.requestedOption.id)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const ctrl = new AbortController()
    setError(null)
    getDecisionOptions(item.id, ctrl.signal)
      .then((r) => setOptions(r.options))
      .catch((e) => !ctrl.signal.aborted && setError(errorText(e, 'That didn’t work. Try again.')))
    return () => ctrl.abort()
  }, [open, item.id])

  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await approveAccess(item.id, option === item.requestedOption.id ? null : option, comment.trim() || null)
      onDone()
      if (r.status === 'Failed') setError(`Approved, but adding the access failed: ${r.lastError ?? 'unknown error'}`)
      else onClose()
    } catch (e) {
      setError(errorText(e, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Approve access to {item.siteName}?</DialogTitle>
          <DialogDescription>
            {guestOf(item) ? `Guest ${guestOf(item)}` : recipientOf(item) ?? shortUpn(item.requester)} is added to the group you choose, and RENORYS confirms the membership in Microsoft 365
            before it’s marked Completed.
          </DialogDescription>
        </DialogHeader>
        {!options && !error && <LoadingRows rows={2} />}
        {options && <OptionChoice options={options} value={option} onChange={setOption} />}
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" aria-label="Comment" rows={2} maxLength={2000} />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={go} disabled={busy || !options} data-testid="confirm-approve-access">
            {busy ? 'Approving and adding…' : 'Approve and add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AccessApprovalCard({ item, onDone }: { item: AccessRequest; onDone: () => void }) {
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'info' | null>(null)
  const waitingForAnswer = item.status === 'More Information Requested'
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" data-testid="access-approval-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={`text-sm font-semibold text-foreground ${wrapText}`}>
            {item.requesterName || shortUpn(item.requester)} asks for access to {item.siteName}
            {recipientOf(item) ? ` for ${recipientOf(item)}` : ''}
          </h3>
          <p className="text-xs text-muted-foreground">
            {optionText(item.requestedOption)} · {durationLabel(item.durationDays)} · {formatWhen(item.createdAt)}
          </p>
        </div>
        <StatusIndicator tone={accessTone[item.status]}>{item.status}</StatusIndicator>
      </div>
      <blockquote className={`border-l-2 border-border pl-3 text-sm text-foreground ${wrapText}`}>{item.justification}</blockquote>
      {item.events.some((e) => CONVERSATION.includes(e.action)) && (
        <div className="flex min-w-0 flex-col gap-1.5 rounded-md bg-muted/40 px-3 py-2">
          <p className="text-xs font-medium text-foreground">Questions and answers</p>
          <RequestHistory request={item} only={CONVERSATION} label="Questions and answers" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {item.stages.find((s) => s.current)?.label ?? ''} · {approverText(item)}
        </p>
        {item.canDecide ? (
          // Wraps on a narrow screen: the three decisions never run off the card.
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setDialog('info')}>
              <MessageCircleQuestion className="size-4" /> Ask for information
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDialog('reject')}>
              <X className="size-4" /> Reject
            </Button>
            <Button size="sm" onClick={() => setDialog('approve')} data-testid="approve-access">
              <Check className="size-4" /> Approve
            </Button>
          </div>
        ) : (
          <WithTip tip={item.cannotDecideReason ?? ''}>
            <span className="text-xs text-muted-foreground">
              {waitingForAnswer ? 'Waiting for the requester’s answer' : 'You can’t decide this one'}
            </span>
          </WithTip>
        )}
      </div>
      <ApproveDialog item={item} open={dialog === 'approve'} onClose={() => setDialog(null)} onDone={onDone} />
      <TextDialog
        open={dialog === 'reject'}
        title={`Reject ${shortUpn(item.requester)}’s request?`}
        description="Nothing changes on the site. The requester sees your reason."
        label="Reason"
        submitLabel="Reject request"
        destructive
        onClose={() => setDialog(null)}
        onSubmit={async (text) => {
          await rejectAccess(item.id, text)
          onDone()
        }}
      />
      <TextDialog
        open={dialog === 'info'}
        title="Ask for more information"
        description="The request waits for the requester’s answer, then comes back to you."
        label="Your question"
        submitLabel="Send question"
        onClose={() => setDialog(null)}
        onSubmit={async (text) => {
          await askMoreInfo(item.id, text)
          onDone()
        }}
      />
    </article>
  )
}

