'use client'

/**
 * Access governance: who has access, across every workspace — owners and
 * members PolarisX holds, external sharing, guests and unique permissions
 * from the latest permission scan, and when access was last signed off. The
 * live list for one workspace, and changing it, is in Manage Workspace.
 */

import { useMemo, useState } from 'react'
import { ExternalLink } from 'lucide-react'

import { getAccessOverview } from '@/lib/api/governance'
import { takeViewFilter } from '@/lib/view-filter'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ExportButton, FilterChips, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import {
  EmptyNote,
  Figure,
  GovernancePage,
  InfoTip,
  LoadingRows,
  RefreshButton,
  formatWhen,
  useLoad,
} from '@/components/shared/governance/kit-page'

const SHARING = ['Disabled', 'Approved Domains', 'Any Guest'] as const
const sharingTone: Record<string, Tone> = { Disabled: 'success', 'Approved Domains': 'warning', 'Any Guest': 'danger' }
const sharingHint: Record<string, string> = {
  Disabled: 'Only people in your organisation.',
  'Approved Domains': 'Guests from named partner domains only.',
  'Any Guest': 'Any external guest can be invited.',
}

type Filter = 'all' | 'external' | 'guests' | 'unique' | 'unscanned'
const FILTER_IDS: readonly Filter[] = ['all', 'external', 'guests', 'unique', 'unscanned']

export function AccessGovernancePage(_: { navigate: Navigate }) {
  const openWorkspace = useOpenWorkspace()
  const { data, error, loading, reload } = useLoad(getAccessOverview)
  // Opened from a Home indicator: start on the filter its number was counted with.
  const [filter, setFilter] = useState<Filter>(() => takeViewFilter('access-governance', FILTER_IDS, 'all'))
  const [query, setQuery] = useState('')

  const rows = useMemo(() => data ?? [], [data])
  const test: Record<Filter, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    external: (r) => r.externalSharing !== 'Disabled',
    guests: (r) => (r.guests ?? 0) > 0,
    // The one rule (server `unique_state`): only a completed scan answers yes or no; anything else is unknown.
    unique: (r) => (r.uniqueState ? r.uniqueState === 'yes' : (r.uniquePermissions ?? 0) > 0),
    unscanned: (r) => (r.uniqueState ? r.uniqueState === 'unknown' : r.uniquePermissions == null),
  }
  const count = (f: Filter) => rows.filter(test[f]).length

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter(
      (r) => test[filter](r) && (!q || [r.workspaceName, r.workspaceTitle, r.division, r.sensitivity, ...r.owners].join(' ').toLowerCase().includes(q)),
    )
    // `test` is rebuilt each render but only depends on its argument.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, query])

  return (
    <GovernancePage
      title="Access governance"
      description="Who has access to each Managed workspace: owners, members, external sharing, guests and unique permissions. Registered-only workspaces are not governed, so they are not listed or counted here."
      actions={
        <>
          <RefreshButton onClick={reload} loading={loading} />
          <ExportButton
            filename="access-governance.csv"
            header={['Workspace', 'Name', 'Sensitivity', 'Owners', 'Members', 'External sharing', 'Guests', 'Unique permissions', 'Last scan', 'Last review']}
            rows={shown.map((r) => [
              r.workspaceName,
              r.workspaceTitle,
              r.sensitivity,
              r.ownerCount,
              r.memberCount,
              r.externalSharing,
              r.guests,
              r.uniquePermissions,
              r.scannedAt ?? '',
              r.lastReviewAt ?? '',
            ])}
          />
        </>
      }
      error={error}
      testId="access-governance-page"
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_3fr]">
        <div className="grid grid-cols-2 gap-3">
          <Figure label="Workspaces" value={data ? rows.length : null} />
          <Figure
            label="Shared externally"
            value={data ? count('external') : null}
            tone="warning"
            tip="External sharing is Approved Domains or Any Guest."
          />
          <Figure
            label="With guests"
            value={data ? count('guests') : null}
            tone="danger"
            tip="Guest accounts (#EXT#) found with access by the latest permission scan."
          />
          <Figure
            label="Unknown"
            value={data ? count('unscanned') : null}
            tip="No completed permission scan (never scanned, running or failed), so guests and unique permissions are unknown, not none. Scan from the workspace's Unique permissions tab."
          />
        </div>
        <section className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card px-4 py-3 shadow-xs" aria-label="External sharing">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            External sharing
            <InfoTip label="About external sharing">The sharing setting each workspace was given, from its type and classification.</InfoTip>
          </h2>
          {SHARING.map((s) => {
            const n = rows.filter((r) => r.externalSharing === s).length
            const pct = rows.length ? Math.round((n / rows.length) * 100) : 0
            return (
              <div key={s} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <StatusIndicator tone={sharingTone[s]}>{s}</StatusIndicator>
                  <span className="tabular-nums text-muted-foreground">
                    {n} · {pct}%
                  </span>
                </div>
                <Progress value={pct} aria-label={`${s}: ${pct}% of workspaces`} />
                <span className="text-xs text-muted-foreground">{sharingHint[s]}</span>
              </div>
            )
          })}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <FilterChips<Filter>
          label="Show"
          value={filter}
          onChange={setFilter}
          chips={[
            { id: 'all', label: 'All', count: count('all') },
            { id: 'external', label: 'Shared externally', count: count('external') },
            { id: 'guests', label: 'With guests', count: count('guests') },
            { id: 'unique', label: 'Unique permissions', count: count('unique') },
            { id: 'unscanned', label: 'Unknown', count: count('unscanned') },
          ]}
        />
        <div className="ml-auto">
          <ListSearch value={query} onChange={setQuery} label="Search workspaces" placeholder="Search workspace, owner…" />
        </div>
      </div>

      {loading && !data && <LoadingRows />}
      {data && shown.length === 0 && <EmptyNote>No workspaces match.</EmptyNote>}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="text-right">
                  <span className="inline-flex items-center gap-1">
                    Owners / members
                    <InfoTip label="About owners and members">
                      As recorded in RENORYS. Manage Workspace → Access reads the live list from Microsoft 365.
                    </InfoTip>
                  </span>
                </TableHead>
                <TableHead>External sharing</TableHead>
                <TableHead className="text-right">Guests</TableHead>
                <TableHead className="hidden text-right md:table-cell">
                  <span className="inline-flex items-center gap-1">
                    Unique
                    <InfoTip label="About unique permissions">
                      Libraries, folders and files that don't inherit the site's permissions, from the latest scan.
                    </InfoTip>
                  </span>
                </TableHead>
                <TableHead className="hidden lg:table-cell">Last review</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.workspaceId} data-testid="access-row">
                  <TableCell className="max-w-56">
                    <span className="block truncate font-medium text-foreground">{r.workspaceTitle}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.workspaceName} · {r.sensitivity}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.ownerCount} / {r.memberCount}
                  </TableCell>
                  <TableCell>
                    <StatusIndicator tone={sharingTone[r.externalSharing] ?? 'neutral'}>{r.externalSharing}</StatusIndicator>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.guests ?? '—'}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{r.uniquePermissions ?? '—'}</TableCell>
                  <TableCell className="hidden lg:table-cell tabular-nums">
                    {r.lastReviewAt ? formatWhen(r.lastReviewAt, false) : <span className="text-muted-foreground">Never</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    <Tooltip>
                      <TooltipTrigger render={<Button variant="ghost" size="sm" onClick={() => openWorkspace(r.workspaceId)} />}>
                        <ExternalLink data-icon="inline-start" />
                        Manage access
                      </TooltipTrigger>
                      <TooltipContent>
                        {r.canManage
                          ? 'Open Manage Workspace to see and change who has access.'
                          : 'Open Manage Workspace to see who has access. Only owners can change it.'}
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </GovernancePage>
  )
}
