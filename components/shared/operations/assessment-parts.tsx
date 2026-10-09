'use client'

/**
 * Building blocks shared by the Pre-Migration Assessment and ROT detection
 * pages (spec 21): source picker, severity badges, findings table, the
 * "nothing is deleted" note and the history list.
 */

import { useEffect, useState } from 'react'
import { CircleHelp, FolderTree, Globe, LayoutGrid, ShieldCheck } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { ApiError, isApiConfigured, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace } from '@/lib/api/types'
import {
  formatBytes,
  type AssessmentSourceKind,
  type AssessmentSummary,
  type FindingRow,
  type Severity,
} from '@/lib/api/assessment'
import { cn } from '@/lib/utils'

export const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

export const severityTone: Record<Severity, Tone> = {
  High: 'danger',
  Medium: 'warning',
  Low: 'info',
  Info: 'neutral',
  None: 'success',
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const label =
    severity === 'None' ? 'No issues' : severity === 'Info' ? 'Information' : `${severity} severity`
  return (
    <ToneBadge tone={severityTone[severity]} className={className}>
      {label}
    </ToneBadge>
  )
}

export function errorText(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.'
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function Hint({ children, label = 'More information' }: { children: React.ReactNode; label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} />}>
        <CircleHelp className="size-3.5 text-muted-foreground" />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{children}</TooltipContent>
    </Tooltip>
  )
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1.5 text-sm', className)}>
      <span className="font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

/** The prominent "recommendations only" statement. */
export function NoDeletionNote({ className }: { className?: string }) {
  return (
    <Alert className={className} data-testid="no-deletion-note">
      <ShieldCheck />
      <AlertTitle>Nothing is deleted automatically — review and act in the source</AlertTitle>
      <AlertDescription>
        Assessment and ROT results are recommendations only. Polaris never removes, moves or archives content because of
        them; record your decision here and make any change in SharePoint, OneDrive or the file share.
      </AlertDescription>
    </Alert>
  )
}

/** Workspaces for the source picker (the whole tenant, as migrations do). */
export function useWorkspaceChoices() {
  const [workspaces, setWorkspaces] = useState<ApiWorkspace[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    listWorkspaces(ctrl.signal)
      .then((ws) => setWorkspaces(ws.filter((w) => w.status !== 'Deleted')))
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorText(e))
      })
    return () => ctrl.abort()
  }, [])
  return { workspaces, error }
}

export interface SourceValue {
  kind: AssessmentSourceKind
  workspaceId: string
  siteUrl: string
  sharePath: string
}

export const emptySource: SourceValue = { kind: 'workspace', workspaceId: '', siteUrl: '', sharePath: '' }

export function sourceValue(s: SourceValue): string {
  return s.kind === 'workspace' ? s.workspaceId : s.kind === 'sharepoint' ? s.siteUrl.trim() : s.sharePath.trim()
}

/** Choose what to assess: a governed workspace, any SharePoint site, or a file share path. */
export function SourcePicker({
  value,
  onChange,
  disabled,
}: {
  value: SourceValue
  onChange: (next: SourceValue) => void
  disabled?: boolean
}) {
  const { workspaces, error } = useWorkspaceChoices()
  return (
    <div className="flex flex-col gap-3">
      <Tabs value={value.kind} onValueChange={(kind) => onChange({ ...value, kind: kind as AssessmentSourceKind })}>
        <TabsList aria-label="Source type">
          <TabsTrigger value="workspace" disabled={disabled}>
            <LayoutGrid /> Polaris workspace
          </TabsTrigger>
          <TabsTrigger value="sharepoint" disabled={disabled}>
            <Globe /> SharePoint site
          </TabsTrigger>
          <TabsTrigger value="fileshare" disabled={disabled}>
            <FolderTree /> File share
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {value.kind === 'workspace' && (
        <Field
          label="Workspace"
          hint={error ?? 'A governed workspace; its SharePoint site is inventoried.'}
        >
          <select
            className={selectClass}
            value={value.workspaceId}
            disabled={disabled || !workspaces}
            onChange={(e) => onChange({ ...value, workspaceId: e.target.value })}
            data-testid="assessment-workspace"
          >
            <option value="">{workspaces ? 'Choose a workspace…' : 'Loading workspaces…'}</option>
            {workspaces?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.displayName}
                {w.siteUrl ? '' : ' (no site yet)'}
              </option>
            ))}
          </select>
        </Field>
      )}
      {value.kind === 'sharepoint' && (
        <Field label="SharePoint site address" hint="Any site in the tenant, e.g. https://cloudaventa.sharepoint.com/sites/finance">
          <Input
            value={value.siteUrl}
            disabled={disabled}
            placeholder="https://cloudaventa.sharepoint.com/sites/…"
            onChange={(e) => onChange({ ...value, siteUrl: e.target.value })}
            data-testid="assessment-site-url"
          />
        </Field>
      )}
      {value.kind === 'fileshare' && (
        <Field
          label="File share path"
          hint="A UNC path, e.g. \\fileserver\departments\finance. Reading a share needs the on-premises agent; until it is connected a demo inventory is used."
        >
          <Input
            value={value.sharePath}
            disabled={disabled}
            placeholder="\\fileserver\share\folder"
            onChange={(e) => onChange({ ...value, sharePath: e.target.value })}
            data-testid="assessment-share-path"
          />
        </Field>
      )}
    </div>
  )
}

/** A findings table (an area's details). */
export function FindingsTable({ rows, total }: { rows: FindingRow[]; total: number }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No items to list.</p>
  return (
    <div className="flex flex-col gap-2">
      <div className="max-h-96 overflow-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">Location</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="hidden sm:table-cell">Modified</TableHead>
              <TableHead>Finding</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={`${r.id}-${r.issue}`}>
                <TableCell className="max-w-56 truncate font-medium" title={r.name}>
                  {r.name}
                </TableCell>
                <TableCell className="hidden max-w-72 truncate text-muted-foreground md:table-cell" title={`${r.library}${r.path}`}>
                  {r.library}
                  {r.path}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatBytes(r.size)}</TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">{formatDate(r.modified)}</TableCell>
                <TableCell className="min-w-64 text-sm whitespace-normal">{r.issue}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {total > rows.length && (
        <p className="text-xs text-muted-foreground">
          Showing the first {rows.length} of {total.toLocaleString()} — the CSV export has every row.
        </p>
      )}
    </div>
  )
}

/** Past assessments, newest first. */
export function AssessmentHistory({
  items,
  selectedId,
  onSelect,
}: {
  items: AssessmentSummary[]
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No assessments yet.</p>
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead className="hidden md:table-cell">Run</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Files</TableHead>
          <TableHead className="hidden text-right sm:table-cell">ROT</TableHead>
          <TableHead className="w-0" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((a) => (
          <TableRow key={a.id} data-state={a.id === selectedId ? 'selected' : undefined}>
            <TableCell className="max-w-64">
              <div className="flex flex-col">
                <span className="truncate font-medium">{a.source.label}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {a.source.kind === 'workspace' ? 'Workspace' : a.source.kind === 'sharepoint' ? 'SharePoint site' : 'File share'}
                  {a.inventorySource === 'demo' ? ' · demo inventory' : ''}
                </span>
              </div>
            </TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">{formatDateTime(a.createdAt)}</TableCell>
            <TableCell>
              <ToneBadge tone={a.status === 'Completed' ? 'success' : a.status === 'Failed' ? 'danger' : 'info'}>
                {a.status}
              </ToneBadge>
            </TableCell>
            <TableCell className="hidden text-right tabular-nums sm:table-cell">{a.totals?.items?.toLocaleString() ?? '—'}</TableCell>
            <TableCell className="hidden text-right tabular-nums sm:table-cell">{a.rotCount.toLocaleString()}</TableCell>
            <TableCell>
              <Button variant={a.id === selectedId ? 'secondary' : 'outline'} size="sm" onClick={() => onSelect(a.id)}>
                {a.id === selectedId ? 'Showing' : 'Open'}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
