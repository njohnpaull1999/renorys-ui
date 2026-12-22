'use client'

/**
 * Access reviews: workspaces whose access needs a person's sign-off — unique
 * permissions or guests found by the permission scan, external sharing, or a
 * certification that's due. An owner, a named reviewer or a governance admin
 * signs off with an outcome; the sign-off is stored and audited, and counts
 * for the period the service reports.
 */

import { useCallback, useEffect, useState } from 'react'
import { ClipboardCheck, ExternalLink, ScanSearch } from 'lucide-react'
import { forgetCounters } from '@/hooks/use-counters'

import { useWorkChanged } from '@/lib/work-changed'

import { scanAllPermissions } from '@/lib/api/client'
import {
  completeAccessReview,
  getAccessReviewHistory,
  getAccessReviewScope,
  getAccessReviewsPage,
  type AccessReviewPage,
  type AccessReviewItem,
  type AccessReviewRecord,
  type ReviewCategory,
  type ReviewDecision,
} from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { CountTabs, ListSearch, downloadCsv } from '@/components/shared/list-page'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import {
  ActionError,
  EmptyNote,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  WithTip,
  errorText,
  formatWhen,
  severityTone,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { AccessOverview } from '@/components/shared/workspace-access/access-overview'

type Tab = 'Due' | 'Reviewed' | 'all'

export const REVIEW_OUTCOMES: { id: string; hint: string }[] = [
  { id: 'No changes needed', hint: 'Everyone with access should keep it.' },
  { id: 'Access removed', hint: 'You removed people or groups that should not have access.' },
  { id: 'Changes requested', hint: 'Someone else needs to change access; say who and what.' },
  { id: 'Escalated', hint: 'Needs a governance or security decision; say why.' },
]

/** What a review covers and the reviewer's decision on each part: read from the review scope endpoint.
 *  Shared by the sign-off dialog and the workspace renewal journey, so both decide the same things. */
export function useReviewScope(workspaceId: string | null, onError: (message: string) => void) {
  const [categories, setCategories] = useState<ReviewCategory[] | null>(null)
  const [decisions, setDecisions] = useState<Record<string, { decision: ReviewDecision; note: string }>>({})
  useEffect(() => {
    setCategories(null)
    setDecisions({})
    if (!workspaceId) return
    const controller = new AbortController()
    getAccessReviewScope(workspaceId, controller.signal)
      .then((r) => setCategories(r.categories))
      .catch((cause) => !controller.signal.aborted && onError(errorText(cause, "Couldn't read what this review covers.")))
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onError is a state setter or stable callback
  }, [workspaceId])
  const mandatory = (categories ?? []).filter((c) => c.mandatory)
  return {
    categories,
    decisions,
    mandatory,
    undecided: mandatory.filter((c) => !decisions[c.key]),
    unexplained: mandatory.filter((c) => decisions[c.key]?.decision === 'changes-required' && !decisions[c.key].note.trim()),
    changesAsked: mandatory.some((c) => decisions[c.key]?.decision === 'changes-required'),
    decide: (key: string, decision: ReviewDecision) =>
      setDecisions((d) => ({ ...d, [key]: { decision, note: d[key]?.note ?? '' } })),
    note: (key: string, text: string) => setDecisions((all) => ({ ...all, [key]: { ...all[key], note: text } })),
    payload: () =>
      Object.fromEntries(
        mandatory.map((c) => [c.key, { decision: decisions[c.key].decision, note: decisions[c.key].note.trim() || null }]),
      ),
  }
}

export type ReviewScope = ReturnType<typeof useReviewScope>

/** One decision for each kind of access the workspace has (`useReviewScope`). */
export function ReviewScopeFields({ scope, loading }: { scope: ReviewScope; loading: boolean }) {
  return (
    <fieldset className="flex flex-col gap-2" data-testid="review-scope">
      <legend className="mb-1 text-xs font-medium text-foreground">
        What you are reviewing. A decision is needed on each.
      </legend>
      {loading && <span className="text-xs text-muted-foreground">Reading what this review covers…</span>}
      {(scope.categories ?? []).map((c) => {
        const d = scope.decisions[c.key]
        return (
          <div
            key={c.key}
            className="flex flex-col gap-1.5 rounded-md border border-border px-3 py-2"
            data-testid="review-category"
            data-key={c.key}
            data-exception={c.exception ? 'true' : 'false'}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-medium text-foreground">{c.label}</span>
              {!c.applicable ? (
                <span className="text-xs text-muted-foreground">Not applicable</span>
              ) : c.exception ? (
                <StatusIndicator tone="warning">Exception</StatusIndicator>
              ) : null}
            </div>
            <span className="text-xs text-muted-foreground">{c.summary}</span>
            {c.exception && (
              <p className="rounded-md border border-warning/40 bg-warning-muted/40 px-2.5 py-1.5 text-xs text-foreground">
                <span className="font-medium">Can’t be fully reviewed or changed in Workspaces.</span> {c.exception.reason}{' '}
                <span className="font-medium">What to do:</span> {c.exception.remediation}
              </p>
            )}
            {c.mandatory && (
              <RadioGroup
                value={d?.decision ?? ''}
                onValueChange={(v) => scope.decide(c.key, v as ReviewDecision)}
                aria-label={`Decision on ${c.label}`}
                className="flex flex-row flex-wrap items-center gap-x-4 gap-y-1"
              >
                {(c.exception
                  ? ([['exception-acknowledged', 'Acknowledge exception'], ['changes-required', 'Changes required']] as const)
                  : ([['confirmed', 'Confirmed correct'], ['changes-required', 'Changes required']] as const)
                ).map(([value, text]) => (
                  <label key={value} className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
                    <RadioGroupItem value={value} />
                    {text}
                  </label>
                ))}
              </RadioGroup>
            )}
            {d?.decision === 'changes-required' && (
              <input
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                placeholder="What needs to change? (required)"
                aria-label={`What needs to change for ${c.label}`}
                maxLength={1000}
                value={d.note}
                onChange={(e) => scope.note(c.key, e.target.value)}
              />
            )}
          </div>
        )
      })}
    </fieldset>
  )
}

export function SignOffDialog({
  item,
  onClose,
  onDone,
  requireNotes = false,
}: {
  item: Pick<AccessReviewItem, 'workspaceId' | 'workspaceTitle' | 'reasons' | 'requestedAccess' | 'signOffBlock'> | null
  onClose: () => void
  onDone: () => void
  /** Notes are needed for every outcome (changes were requested at the last review). */
  requireNotes?: boolean
}) {
  // While an internal-only site still has guests (or external sharing), it
  // can't be signed off as fine: only Changes requested or Escalated.
  const blocked = Boolean(item?.signOffBlock)
  const [chosen, setOutcome] = useState(REVIEW_OUTCOMES[0].id)
  const outcome = blocked && (chosen === 'No changes needed' || chosen === 'Access removed') ? 'Changes requested' : chosen
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const needsNotes = requireNotes || outcome !== 'No changes needed'

  // What the review covers: one decision for every kind of access the workspace has.
  const workspaceId = item?.workspaceId ?? null
  const scope = useReviewScope(workspaceId, setError)
  const { categories, undecided, unexplained, changesAsked } = scope
  const clean = outcome === 'No changes needed' || outcome === 'Access removed'

  const submit = async () => {
    if (!item) return
    setBusy(true)
    setError(null)
    try {
      await completeAccessReview(item.workspaceId, outcome, notes.trim(), scope.payload())
      setNotes('')
      setOutcome(REVIEW_OUTCOMES[0].id)
      onDone()
    } catch (cause) {
      setError(errorText(cause, "Couldn't record the review."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sign off access to {item?.workspaceTitle}</DialogTitle>
          <DialogDescription>
            Confirm you've checked who has access. Your sign-off is recorded under your name in the audit log.
          </DialogDescription>
        </DialogHeader>
        {item && (
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {item.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {item?.requestedAccess && item.requestedAccess.length > 0 && (
          <div className="flex flex-col gap-1" data-testid="requested-access">
            <span className="text-xs font-medium text-foreground">Access granted through access requests</span>
            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
              {item.requestedAccess.map((g) => (
                <li key={g.requestId}>
                  <span className="text-foreground">{g.person}</span> · {g.access} ({g.levels.join(', ')}) · approved by{' '}
                  {g.approvedBy.join(', ') || '—'} · {g.expiresAt ? `until ${g.expiresAt.slice(0, 10)}` : 'no end date'}
                </li>
              ))}
            </ul>
          </div>
        )}
        {workspaceId && <WhoHasAccess workspaceId={workspaceId} />}
        <ReviewScopeFields scope={scope} loading={!categories && !error} />
        {changesAsked && clean && (
          <p className="text-xs text-destructive" data-testid="review-needs-changes">
            Something needs changes, so this can’t be signed off as fine. Choose Changes requested or Escalated.
          </p>
        )}
        {item?.signOffBlock && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
             data-testid="sign-off-blocked">
            {item.signOffBlock}
          </p>
        )}
        <RadioGroup value={outcome} onValueChange={(v) => setOutcome(v as string)} aria-label="Outcome">
          {REVIEW_OUTCOMES.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1">
              <RadioGroupItem
                value={o.id}
                className="mt-0.5"
                disabled={blocked && (o.id === 'No changes needed' || o.id === 'Access removed')}
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{o.id}</span>
                <span className="text-xs text-muted-foreground">{o.hint}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={needsNotes ? 'What changed, or why is it escalated? (required)' : 'Notes (optional)'}
          aria-label="Review notes"
          rows={3}
          maxLength={2000}
        />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={busy || !categories || undecided.length > 0 || unexplained.length > 0 || (changesAsked && clean) || (needsNotes && !notes.trim())}
            title={undecided.length > 0 ? `A decision is needed on: ${undecided.map((c) => c.label).join(', ')}` : undefined}
          >
            {busy ? 'Saving…' : 'Sign off'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function History({ records }: { records: AccessReviewRecord[] }) {
  if (records.length === 0) return null
  return (
    <section className="flex flex-col gap-2" aria-label="Recent sign-offs">
      <h2 className="text-base font-semibold text-foreground">Recent sign-offs</h2>
      <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Workspace</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead className="hidden md:table-cell">Reviewer</TableHead>
              <TableHead>When</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.slice(0, 10).map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.workspaceName}</TableCell>
                <TableCell className="max-w-sm whitespace-normal">
                  {r.outcome}
                  {r.notes && <span className="block text-xs text-muted-foreground">{r.notes}</span>}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <WithTip tip={r.reviewer}>{shortUpn(r.reviewer)}</WithTip>
                </TableCell>
                <TableCell className="tabular-nums">{formatWhen(r.completedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

/** Rows on a page of the list, and how an export reads the whole filtered list. */
const PAGE_SIZE = 50
const EXPORT_PAGE = 200
const EXPORT_MAX = 20_000

/** The list's current page; read again when the tab, the search or the page changes, and on `reload()`. */
function useReviewPage(state: 'due' | 'reviewed' | 'all', q: string, offset: number) {
  const [data, setData] = useState<AccessReviewPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    getAccessReviewsPage({ state, q, offset, limit: PAGE_SIZE }, controller.signal)
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorText(cause, "Couldn't load this page."))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [state, q, offset, version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, error, loading, reload }
}

export function AccessReviewsPage(_: { navigate: Navigate }) {
  const openWorkspace = useOpenWorkspace()
  const history = useLoad(getAccessReviewHistory)
  const [tab, setTab] = useState<Tab>('Due')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [signing, setSigning] = useState<AccessReviewItem | null>(null)
  const [scanNote, setScanNote] = useState<string | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)

  // The search is sent once typing pauses; a new search or tab starts at the first page.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(query)
      setOffset(0)
    }, 250)
    return () => clearTimeout(t)
  }, [query])
  const state = tab === 'all' ? 'all' : tab === 'Due' ? 'due' : 'reviewed'
  // One page at a time: the service filters, searches and counts.
  const reviews = useReviewPage(state, search, offset)
  const shown = reviews.data?.items ?? []
  const counts = reviews.data?.counts
  const total = reviews.data?.total ?? 0

  /** Every row of the tab and search, read a page at a time (not just the page on screen). */
  async function exportAll() {
    setExporting(true)
    try {
      const rows: AccessReviewItem[] = []
      for (let at = 0; at < EXPORT_MAX; at += EXPORT_PAGE) {
        const page = await getAccessReviewsPage({ state, q: search, offset: at, limit: EXPORT_PAGE })
        rows.push(...page.items)
        if (at + page.items.length >= page.total || page.items.length === 0) break
      }
      downloadCsv(
        'access-reviews.csv',
        ['Workspace', 'Name', 'State', 'Risk', 'Why', 'Owners', 'Last review', 'Reviewer', 'Outcome'],
        rows.map((r) => [
          r.workspaceName,
          r.workspaceTitle,
          r.state,
          r.risk,
          r.reasons.join('; '),
          r.owners.join('; '),
          r.lastReview?.completedAt ?? '',
          r.lastReview?.reviewer ?? '',
          r.lastReview?.outcome ?? '',
        ]),
      )
    } catch (cause) {
      setScanError(errorText(cause, 'The list could not be exported.'))
    } finally {
      setExporting(false)
    }
  }

  const reload = () => {
    reviews.reload()
    history.reload()
  }
  // A review signed off elsewhere, or newly due (the bell's poll): read the list again.
  useWorkChanged(reload)

  const scanAll = async () => {
    setScanError(null)
    setScanNote(null)
    try {
      const { started } = await scanAllPermissions()
      setScanNote(`Scanning ${started} workspace${started === 1 ? '' : 's'} for unique permissions. Refresh in a few minutes.`)
    } catch (cause) {
      setScanError(errorText(cause, "Couldn't start the permission scans."))
    }
  }

  return (
    <GovernancePage
      title="Access reviews"
      description="Workspaces whose access needs an owner's sign-off: unique permissions, guests, external sharing or certification due."
      actions={
        <>
          <Tooltip>
            <TooltipTrigger render={<Button variant="outline" className="h-9 bg-card shadow-xs" onClick={scanAll} />}>
              <ScanSearch data-icon="inline-start" />
              Scan permissions
            </TooltipTrigger>
            <TooltipContent>
              Read every workspace's unique permissions and guests from SharePoint (read-only). Results feed this list.
            </TooltipContent>
          </Tooltip>
          <RefreshButton
            onClick={() => {
              reload()
              forgetCounters() // the Access Reviews and My Tasks badges follow the list (UAT, 22 Dec 2026)
            }}
            loading={reviews.loading}
          />
          <Button
            variant="outline"
            className="h-9 bg-card shadow-xs"
            onClick={exportAll}
            disabled={exporting || total === 0}
            data-testid="access-reviews-export"
          >
            Export
          </Button>
        </>
      }
      error={reviews.error}
      testId="access-reviews-page"
    >
      {scanNote && <p className="text-sm text-muted-foreground">{scanNote}</p>}
      <ActionError message={scanError} />

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
        <CountTabs<Tab>
          label="Review state"
          value={tab}
          onChange={(next) => {
            setTab(next)
            setOffset(0)
          }}
          tabs={[
            { id: 'Due', label: 'Due', count: counts?.due ?? 0, tone: 'warning', dot: true },
            { id: 'Reviewed', label: 'Reviewed', count: counts?.reviewed ?? 0, tone: 'success', dot: true },
            { id: 'all', label: 'All', count: counts?.all ?? 0 },
          ]}
        />
        <div className="pb-2">
          <ListSearch value={query} onChange={setQuery} label="Search access reviews" placeholder="Search workspace, owner…" />
        </div>
      </div>

      {reviews.loading && !reviews.data && <LoadingRows />}
      {reviews.data && shown.length === 0 && (
        <EmptyNote>
          {tab === 'Due' ? 'No workspace is waiting for an access review.' : 'Nothing to show here.'}
        </EmptyNote>
      )}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="hidden lg:table-cell">Classification</TableHead>
                <TableHead>Why it needs review</TableHead>
                <TableHead className="hidden md:table-cell">Review due</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead className="hidden md:table-cell">Last review</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.workspaceId} className="align-top" data-testid="access-review-row">
                  <TableCell className="max-w-56">
                    <button
                      type="button"
                      onClick={() => openWorkspace(r.workspaceId, null, { returnTo: 'access-reviews', reviewScope: { state, q: search } })}
                      data-testid="access-review-open"
                      className="block max-w-full truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {r.workspaceTitle}
                    </button>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.workspaceName} · <WithTip tip={r.owners.join(', ') || 'No owner'}>{shortUpn(r.owners[0])}</WithTip>
                    </span>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell" data-testid="review-classification">{r.sensitivity}</TableCell>
                  <TableCell className="max-w-sm whitespace-normal">
                    <ul className="flex flex-col gap-0.5 text-sm">
                      {r.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                    {r.uniquePermissions == null && (
                      <span className="text-xs text-muted-foreground">Not scanned yet</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell" data-testid="review-due">
                    {r.certificationDue ? (
                      <>
                        <span className="block tabular-nums">{formatWhen(r.certificationDue, false)}</span>
                        {/* In words as well as colour. */}
                        {r.certificationDays != null && r.certificationDays < 0 && (
                          <span className="block text-xs font-medium text-destructive">
                            Overdue by {-r.certificationDays} day{r.certificationDays === -1 ? '' : 's'}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Not scheduled</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusIndicator tone={severityTone[r.risk]}>{r.risk}</StatusIndicator>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {r.lastReview ? (
                      <WithTip tip={`${r.lastReview.outcome}${r.lastReview.notes ? ` — ${r.lastReview.notes}` : ''}`}>
                        <span className="block tabular-nums">{formatWhen(r.lastReview.completedAt, false)}</span>
                        <span className="block text-xs text-muted-foreground">by {shortUpn(r.lastReview.reviewer)}</span>
                      </WithTip>
                    ) : (
                      <span className="text-muted-foreground">Never</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant={r.state === 'Due' ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => setSigning(r)}
                              disabled={!r.canReview}
                            />
                          }
                        >
                          <ClipboardCheck data-icon="inline-start" />
                          Sign off
                        </TooltipTrigger>
                        <TooltipContent>
                          {r.canReview
                            ? 'Record that you have checked who has access, with an outcome.'
                            : r.oversight
                              ? 'Oversight only: the Business Owners or reviewers sign this off. A governance administrator signs off a review only once it is escalated.'
                              : "Only this workspace's Business Owners or its reviewers can sign off."}
                        </TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger render={<Button variant="ghost" size="sm" onClick={() => openWorkspace(r.workspaceId, null, { tab: 'access', returnTo: 'access-reviews', reviewScope: { state, q: search } })} />}>
                          <ExternalLink data-icon="inline-start" />
                          Access
                        </TooltipTrigger>
                        <TooltipContent>See and change who has access in Manage Workspace</TooltipContent>
                      </Tooltip>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {reviews.data && total > shown.length && (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"
          aria-label="Access review pages"
          data-testid="access-reviews-pager"
        >
          <span>
            {reviews.data.offset + 1}–{reviews.data.offset + shown.length} of {total}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={reviews.loading || reviews.data.offset === 0}
              onClick={() => setOffset(Math.max(0, reviews.data!.offset - PAGE_SIZE))}
              data-testid="access-reviews-prev"
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={reviews.loading || reviews.data.offset + shown.length >= total}
              onClick={() => setOffset(reviews.data!.offset + PAGE_SIZE)}
              data-testid="access-reviews-next"
            >
              Next
            </Button>
          </div>
        </nav>
      )}

      <History records={history.data ?? []} />

      <SignOffDialog item={signing} onClose={() => setSigning(null)} onDone={() => {
        setSigning(null)
        reload()
      }} />
    </GovernancePage>
  )
}

/**
 * Who has access, for the reviewer to look through while deciding (Part 6, addendum A, section 5):
 * read only when opened, each group expandable in place.
 */
function WhoHasAccess({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="rounded-md border border-border px-3 py-2"
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      data-testid="review-who-has-access"
    >
      <summary className="cursor-pointer text-xs font-medium text-foreground">
        Who has access: Business Owners, members, visitors, groups and their members
      </summary>
      {open && (
        <div className="mt-2">
          <AccessOverview workspaceId={workspaceId} />
        </div>
      )}
    </details>
  )
}
