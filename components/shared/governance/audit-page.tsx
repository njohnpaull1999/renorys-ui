'use client'

/**
 * Audit log: every governed action PolarisX recorded — who, what, on which
 * workspace, when — newest first. Search and filter in the browser; export
 * what's on screen as CSV. The log is append-only on the service.
 */

import { useMemo, useState } from 'react'
import { ChevronDown, ListFilter } from 'lucide-react'

import { getAuditLog } from '@/lib/api/governance'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { isServiceAdmin, useEntitlements } from '@/hooks/use-entitlements'
import { AdministrationAudit } from '@/components/shared/administration/administration-audit'
import { ExportButton, ListSearch } from '@/components/shared/list-page'
import type { Navigate } from '@/components/shared/views'
import {
  EmptyNote,
  GovernancePage,
  InfoTip,
  LoadingRows,
  RefreshButton,
  WithTip,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const PAGE = 100
const ANY = '__any__'

function Picker({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
}) {
  const active = value !== ANY
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" className={cn('h-9 max-w-56 bg-card shadow-xs', active && 'border-primary/45 text-primary')} />}
      >
        <ListFilter data-icon="inline-start" />
        <span className="truncate">{active ? value : `Any ${label.toLowerCase()}`}</span>
        <ChevronDown data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as string)}>
            <DropdownMenuRadioItem value={ANY} closeOnClick>
              Any {label.toLowerCase()}
            </DropdownMenuRadioItem>
            {options.map((o) => (
              <DropdownMenuRadioItem key={o} value={o} closeOnClick>
                <span className="truncate">{o}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AuditPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getAuditLog(1000, signal))
  const entitlements = useEntitlements()
  const admin = isServiceAdmin(entitlements)
  // Workspaces Administrators see the operational history only; central configuration stays with Service Administrators.
  const platform = admin || !!entitlements?.platformAdmin || (entitlements?.permissions ?? []).includes('platform.audit.view')
  const [tab, setTab] = useState('activity')
  const [query, setQuery] = useState('')
  const [actor, setActor] = useState(ANY)
  const [action, setAction] = useState(ANY)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const events = useMemo(() => data ?? [], [data])
  const actors = useMemo(() => [...new Set(events.map((e) => e.actor))].sort(), [events])
  const actions = useMemo(() => [...new Set(events.map((e) => e.action))].sort(), [events])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const start = from ? new Date(`${from}T00:00:00`).getTime() : null
    const end = to ? new Date(`${to}T23:59:59.999`).getTime() : null
    return events.filter((e) => {
      const t = new Date(e.occurredAt).getTime()
      return (
        (actor === ANY || e.actor === actor) &&
        (action === ANY || e.action === action) &&
        (start == null || t >= start) &&
        (end == null || t <= end) &&
        (!q || [e.actor, e.action, e.target, e.detail, e.correlationId ?? ''].join(' ').toLowerCase().includes(q))
      )
    })
  }, [events, query, actor, action, from, to])

  const filtered = query || actor !== ANY || action !== ANY || from || to
  const clear = () => {
    setQuery('')
    setActor(ANY)
    setAction(ANY)
    setFrom('')
    setTo('')
  }

  return (
    <GovernancePage
      title={platform ? 'Audit log' : 'Operational audit log'}
      description={
        platform
          ? 'Every governed action recorded by RENORYS — who did what, to which workspace, and when. Newest first.'
          : 'Workspace, guest, request and review activity recorded by RENORYS. Central configuration changes (settings, policies, taxonomy, licensing, roles) are shown to Service Administrators only. Newest first.'
      }
      actions={
        <>
          <RefreshButton onClick={reload} loading={loading} />
          <ExportButton
            filename="audit-log.csv"
            header={['When (UTC)', 'Actor', 'Action', 'Target', 'Detail', 'Correlation ID']}
            rows={shown.map((e) => [e.occurredAt, e.actor, e.action, e.target, e.detail, e.correlationId ?? ''])}
          />
        </>
      }
      error={error}
      testId="audit-page"
    >
      {admin && (
        <Tabs value={tab} onValueChange={(v) => setTab(v as string)}>
          <TabsList>
            <TabsTrigger value="activity">Activity</TabsTrigger>
            <TabsTrigger value="administration" data-testid="audit-tab-administration">Administration</TabsTrigger>
          </TabsList>
          <TabsContent value="administration" className="flex flex-col gap-3 pt-2">
            <AdministrationAudit />
          </TabsContent>
        </Tabs>
      )}
      {tab === 'activity' && (<>
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={query} onChange={(v) => { setQuery(v); setLimit(PAGE) }} label="Search the audit log" placeholder="Search actor, action, workspace…" />
        <Picker label="Actor" value={actor} options={actors} onChange={(v) => { setActor(v); setLimit(PAGE) }} />
        <Picker label="Action" value={action} options={actions} onChange={(v) => { setAction(v); setLimit(PAGE) }} />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-36 bg-card" aria-label="From date" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-36 bg-card" aria-label="To date" />
        </label>
        {filtered && (
          <Button variant="ghost" className="h-9" onClick={clear}>
            Clear filters
          </Button>
        )}
      </div>

      {data && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Showing {Math.min(limit, shown.length)} of {shown.length} event{shown.length === 1 ? '' : 's'}
          {filtered ? ` (filtered from ${events.length})` : ''}.
          <InfoTip label="About the audit log">
            The latest 1,000 events are loaded. Export downloads every event that matches the filters, not just the ones on screen.
          </InfoTip>
        </p>
      )}

      {loading && !data && <LoadingRows rows={6} />}
      {data && shown.length === 0 && <EmptyNote>{events.length === 0 ? 'Nothing has been recorded yet.' : 'No events match these filters.'}</EmptyNote>}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead className="hidden md:table-cell">Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.slice(0, limit).map((e) => (
                <TableRow key={e.id} className="align-top" data-testid="audit-row">
                  <TableCell className="tabular-nums whitespace-nowrap">{formatWhen(e.occurredAt)}</TableCell>
                  <TableCell>
                    <WithTip tip={e.actor}>{shortUpn(e.actor)}</WithTip>
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    <span className="text-muted-foreground">{e.action}</span>{' '}
                    <span className="font-medium text-foreground">{e.target}</span>
                    <span className="block text-xs text-muted-foreground md:hidden">{e.detail}</span>
                  </TableCell>
                  <TableCell className="hidden max-w-md whitespace-normal text-muted-foreground md:table-cell">
                    {e.detail || '—'}
                    {e.correlationId && (
                      <WithTip tip="Every event with this ID belongs to the same request." className="block text-xs">
                        Request {e.correlationId}
                      </WithTip>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {shown.length > limit && (
        <Button variant="outline" className="self-center" onClick={() => setLimit((l) => l + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </Button>
      )}
      </>)}
    </GovernancePage>
  )
}
