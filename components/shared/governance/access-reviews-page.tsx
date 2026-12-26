'use client'

/**
 * Access reviews: workspaces whose access needs a person's review — unique
 * permissions or guests found by the permission scan, external sharing, or a
 * renewal that's due. Review & Renew opens the full Workspace Renewal &
 * Recertification (one process, 26 Dec 2026): there is no separate sign-off
 * here, so the renewal's owner, membership and classification checks can't be
 * skipped. Reviews already recorded are listed with their outcome.
 */

import { useCallback, useEffect, useState } from 'react'
import { ClipboardCheck, ExternalLink, ScanSearch } from 'lucide-react'
import { forgetCounters } from '@/hooks/use-counters'

import { useWorkChanged } from '@/lib/work-changed'
import { openWithTarget } from '@/lib/lifecycle-target'

import { scanAllPermissions } from '@/lib/api/client'
import {
  getAccessReviewHistory,
  getAccessReviewsPage,
  type AccessReviewPage,
  type AccessReviewItem,
  type AccessReviewRecord,
} from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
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

type Tab = 'Due' | 'Reviewed' | 'all'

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

export function AccessReviewsPage({ navigate }: { navigate: Navigate }) {
  const openWorkspace = useOpenWorkspace()
  const history = useLoad(getAccessReviewHistory)
  const [tab, setTab] = useState<Tab>('Due')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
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
                              onClick={() => openWithTarget(navigate, 'workspace-renewal', r.workspaceId)}
                              disabled={!r.canReview}
                              data-testid="review-renew"
                            />
                          }
                        >
                          <ClipboardCheck data-icon="inline-start" />
                          Review &amp; Renew
                        </TooltipTrigger>
                        <TooltipContent>
                          {r.canReview
                            ? 'Open the full Workspace Renewal & Recertification: owners, who has access and classification.'
                            : r.oversight
                              ? 'Oversight only: the Business Owners or reviewers renew it. A governance administrator completes a renewal only once it is escalated.'
                              : "Only this workspace's Business Owners or its reviewers can renew it."}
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
