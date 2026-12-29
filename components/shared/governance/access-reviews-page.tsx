'use client'

/**
 * Access reviews: each workspace's governance findings and, separately, its renewal (28 Dec 2026).
 *
 * Findings (unique permissions, access granted, guests, external sharing) show early, each marked new,
 * reviewed or authorised; a new one puts the workspace under Needs attention. They never make it Due: the
 * renewal date and status come from the lifecycle policy only. A Business Owner can mark findings reviewed
 * here, which neither moves the renewal date nor certifies. Review & Renew opens the full Workspace Renewal &
 * Recertification (one process, 26 Dec 2026), the only way a workspace is certified.
 */

import { useCallback, useEffect, useState } from 'react'
import { CheckCheck, ClipboardCheck, ExternalLink, ScanSearch } from 'lucide-react'
import { takeViewFilter } from '@/lib/view-filter'
import { forgetCounters } from '@/hooks/use-counters'

import { useWorkChanged } from '@/lib/work-changed'
import { openDetail, type DetailOrigin } from '@/lib/lifecycle-target'
import { loadListState, saveListState } from '@/lib/list-state'

import { scanAllPermissions } from '@/lib/api/client'
import {
  getAccessReviewHistory,
  getAccessReviewsPage,
  reviewGovernanceFindings,
  type AccessReviewFilter,
  type AccessReviewPage,
  type GovernanceFinding,
  type RenewalStatus,
  type AccessReviewItem,
  type AccessReviewRecord,
} from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { CountTabs, ListSearch, downloadCsv } from '@/components/shared/list-page'
import { ToneBadge, type Tone } from '@/components/shared/status'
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
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

/** Where a renewal opened from here goes Back to. */
const FROM: DetailOrigin = { view: 'access-reviews', label: 'Access Reviews', section: 'My Tasks' }

const FILTERS: readonly AccessReviewFilter[] = ['all', 'attention', 'renewal', 'upcoming', 'due', 'overdue', 'certified', 'not-due']

/** One colour per renewal status, the same in every theme (with the words, never colour alone). */
export const RENEWAL_TONE: Record<RenewalStatus, Tone> = {
  'Not due': 'neutral',
  Upcoming: 'info',
  Due: 'warning',
  Overdue: 'danger',
  Certified: 'success',
}

const FINDING_TONE: Record<GovernanceFinding['status'], Tone> = { new: 'warning', reviewed: 'neutral', authorised: 'info' }

function Findings({ findings }: { findings: GovernanceFinding[] }) {
  if (findings.length === 0) return <span className="text-sm text-muted-foreground">No findings</span>
  return (
    <ul className="flex flex-wrap gap-1" data-testid="review-findings">
      {findings.map((f) => (
        <li key={`${f.kind}-${f.status}`} data-finding-status={f.status}>
          <ToneBadge tone={FINDING_TONE[f.status]}>{f.label}</ToneBadge>
        </li>
      ))}
    </ul>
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
function useReviewPage(state: AccessReviewFilter, q: string, offset: number) {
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

export function AccessReviewsPage({ navigate }: { navigate: Navigate }) {
  const openWorkspace = useOpenWorkspace()
  const history = useLoad(getAccessReviewHistory)
  // Opened from Home's figures: the filter that figure counts (renewals due or overdue, or new findings).
  // A Home figure's filter wins; otherwise the tab and search this list had before (Back from a renewal).
  const [kept] = useState(() => loadListState('access-reviews'))
  const [tab, setTab] = useState<AccessReviewFilter>(() =>
    takeViewFilter('access-reviews', FILTERS, FILTERS.includes(kept.tab as AccessReviewFilter) ? (kept.tab as AccessReviewFilter) : 'renewal'),
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNote, setActionNote] = useState<string | null>(null)
  const [query, setQuery] = useState(() => kept.q ?? '')
  const [search, setSearch] = useState(() => kept.q ?? '')
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)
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
  const state = tab
  useEffect(() => saveListState('access-reviews', { tab, q: search }), [tab, search])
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
        ['Workspace', 'Name', 'Renewal status', 'Renewal date', 'Needs attention', 'Governance findings', 'Owners', 'Last review', 'Reviewer', 'Outcome'],
        rows.map((r) => [
          r.workspaceName,
          r.workspaceTitle,
          r.renewalStatus,
          r.certificationDue ?? '',
          r.needsAttention ? 'Yes' : 'No',
          r.findings.map((f) => `${f.label} (${f.status})`).join('; '),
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

  /** Mark the workspace's current findings reviewed: not a certification, the renewal date stays. */
  const reviewFindings = async (r: AccessReviewItem) => {
    setBusy(r.workspaceId)
    setActionError(null)
    setActionNote(null)
    try {
      const out = await reviewGovernanceFindings(r.workspaceId)
      setActionNote(
        `Findings for ${r.workspaceTitle} marked reviewed. Renewal date unchanged (${out.certificationDue ?? 'not scheduled'}); certification is still through Review & Renew.`,
      )
      reload()
      forgetCounters()
    } catch (cause) {
      setActionError(errorText(cause, "Couldn't record the findings review."))
    } finally {
      setBusy(null)
    }
  }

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
      description="Each workspace's governance findings and its renewal, shown separately. New findings need attention but never make a workspace due; only the renewal date does, and only an overdue renewal is escalated or locked."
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
      <ActionError message={actionError} />
      {actionNote && (
        <p className="text-sm text-success" role="status" data-testid="findings-reviewed-note">
          {actionNote}
        </p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
        <CountTabs<AccessReviewFilter>
          label="Findings and renewal status"
          value={tab}
          onChange={(next) => {
            setTab(next)
            setOffset(0)
          }}
          tabs={[
            { id: 'all', label: 'All', count: counts?.all ?? 0 },
            { id: 'attention', label: 'Needs attention', count: counts?.attention ?? 0, tone: 'governance', dot: true },
            { id: 'renewal', label: 'Due or overdue', count: counts?.renewal ?? 0, tone: 'warning' },
            { id: 'upcoming', label: 'Upcoming', count: counts?.upcoming ?? 0, tone: RENEWAL_TONE.Upcoming, dot: true },
            { id: 'due', label: 'Due', count: counts?.due ?? 0, tone: RENEWAL_TONE.Due, dot: true },
            { id: 'overdue', label: 'Overdue', count: counts?.overdue ?? 0, tone: RENEWAL_TONE.Overdue, dot: true },
            { id: 'certified', label: 'Certified', count: counts?.certified ?? 0, tone: RENEWAL_TONE.Certified, dot: true },
            { id: 'not-due', label: 'Not due', count: counts?.['not-due'] ?? 0, tone: RENEWAL_TONE['Not due'], dot: true },
          ]}
        />
        <div className="pb-2">
          <ListSearch value={query} onChange={setQuery} label="Search access reviews" placeholder="Search workspace, owner…" />
        </div>
      </div>

      {reviews.loading && !reviews.data && <LoadingRows />}
      {reviews.data && shown.length === 0 && (
        <EmptyNote>
          {tab === 'renewal' ? 'No workspace renewal is due or overdue.' : tab === 'attention' ? 'No new governance findings.' : 'Nothing to show here.'}
        </EmptyNote>
      )}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="hidden xl:table-cell">Classification</TableHead>
                <TableHead>Governance findings</TableHead>
                <TableHead className="hidden md:table-cell">Renewal date</TableHead>
                <TableHead>Renewal status</TableHead>
                <TableHead className="hidden xl:table-cell">Last review</TableHead>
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
                  <TableCell className="hidden xl:table-cell" data-testid="review-classification">{r.sensitivity}</TableCell>
                  <TableCell className="max-w-sm whitespace-normal">
                    <Findings findings={r.findings} />
                    {r.uniquePermissions == null && (
                      <span className="mt-1 block text-xs text-muted-foreground">Permissions not scanned yet</span>
                    )}
                    {r.findingsReviewedAt && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Findings reviewed {formatWhen(r.findingsReviewedAt, false)} by {shortUpn(r.findingsReviewedBy)}
                      </span>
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
                  <TableCell data-testid="review-renewal-status">
                    <ToneBadge tone={RENEWAL_TONE[r.renewalStatus]}>{r.renewalStatus}</ToneBadge>
                  </TableCell>
                  <TableCell className="hidden xl:table-cell">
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
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {r.needsAttention && r.canReview && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void reviewFindings(r)}
                                disabled={busy === r.workspaceId}
                                data-testid="review-findings-action"
                              />
                            }
                          >
                            <CheckCheck data-icon="inline-start" />
                            Mark findings reviewed
                          </TooltipTrigger>
                          <TooltipContent>
                            Records that you have reviewed the new findings. It doesn&apos;t renew or certify the workspace and
                            doesn&apos;t change its renewal date. Change access in Manage Workspace; certify through Review &amp; Renew.
                          </TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant={r.canReview ? (r.state === 'Due' ? 'default' : 'outline') : 'ghost'}
                              size="sm"
                              onClick={() => openDetail(navigate, 'workspace-renewal', r.workspaceId, FROM)}
                              data-testid={r.canReview ? 'review-renew' : 'review-view-only'}
                            />
                          }
                        >
                          <ClipboardCheck data-icon="inline-start" />
                          {r.canReview ? <>Review &amp; Renew</> : 'View only'}
                        </TooltipTrigger>
                        <TooltipContent>
                          {r.canReview
                            ? 'Open the full Workspace Renewal & Recertification: owners, who has access and classification.'
                            : 'View only: you aren’t a Primary or Secondary Business Owner of this workspace, so you can see its renewal but not complete it.'}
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

    </GovernancePage>
  )
}
