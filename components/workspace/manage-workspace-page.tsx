'use client'

import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Info, Search, TriangleAlert, Wrench } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import { ApiError, getAudit, isApiConfigured, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace, AuditEvent } from '@/lib/api/types'
import type { WorkspaceStatus } from '@/lib/view-models'
import { SectionHeader } from '@/components/shared/section-header'
import { DataSourceBanner } from '@/components/shared/data-source'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { SensitivityBadge, StatusBadge } from '@/components/shared/status-badge'

/**
 * Per-workspace management: a catalog to pick from, a detail pane for the
 * selection — the same shape as AvePoint Cloud Governance's workspace
 * detail screen (an Overview of who owns it, what it's classified as, and
 * where it lives), built against exactly the fields the service actually
 * returns.
 *
 * There is no edit form here on purpose. `CreateFlow`'s "manage" intent
 * already says this plainly for the AI-panel entry point: membership,
 * ownership and reclassification changes have no service endpoint yet. A
 * page that let you *appear* to submit those changes anyway — with nothing
 * underneath to receive them — would be worse than one that shows real data
 * and says, in the same view, what it cannot yet do.
 */

const identity = <T,>(x: T) => x

export function ManageWorkspacePage() {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { items: workspaces, loading } = useSectionData<ApiWorkspace, ApiWorkspace>(
    listWorkspaces,
    identity,
    setError,
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return workspaces
    return workspaces.filter(
      (w) =>
        w.displayName.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.divisionCode.toLowerCase().includes(q),
    )
  }, [workspaces, query])

  const selected = filtered.find((w) => w.id === selectedId) ?? filtered[0] ?? null

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="Manage workspaces"
        description="Pick a workspace to review its governance record."
      />
      <DataSourceBanner error={error} />

      <div className="grid flex-1 gap-6 lg:grid-cols-[19rem_1fr]">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search workspaces…"
              className="pl-7"
            />
          </div>

          <div className="flex flex-col gap-1">
            {loading &&
              [0, 1, 2, 3].map((i) => (
                <Skeleton key={`skeleton-${i}`} className="h-12 w-full" />
              ))}
            {!loading && filtered.length === 0 && (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                No workspaces match.
              </p>
            )}
            {filtered.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedId(w.id)}
                className={cn(
                  'flex flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left transition-colors',
                  (selected?.id ?? filtered[0]?.id) === w.id
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <span className="text-sm font-medium">{w.displayName}</span>
                <span className="text-xs">
                  {w.divisionCode} · {w.type}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-6">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {loading ? 'Loading workspaces…' : 'Select a workspace to see its details.'}
            </div>
          ) : (
            <WorkspaceDetail workspace={selected} />
          )}
        </div>
      </div>
    </div>
  )
}

function WorkspaceDetail({ workspace }: { workspace: ApiWorkspace }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">
            {workspace.displayName}
          </h2>
          <p className="text-sm text-muted-foreground">
            {workspace.name} · {workspace.division} ({workspace.divisionCode})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SensitivityBadge sensitivity={workspace.sensitivity} />
          <StatusBadge status={workspace.status as WorkspaceStatus} />
        </div>
      </div>

      {workspace.status === 'Policy Violation' && (
        <PolicyViolationPanel workspaceName={workspace.displayName} />
      )}

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Type" value={workspace.type} />
        <Field label="Your role" value={workspace.role} />
        <Field label="External sharing" value={workspace.externalSharing} />
        <Field label="Deal code" value={workspace.dealCode ?? '—'} />
        <Field label="Template" value={workspace.templateId ?? '—'} />
        <Field label="Certification due" value={workspace.certificationDue ?? '—'} />
        <Field
          label="Site"
          value={
            workspace.siteUrl ? (
              <a
                href={workspace.siteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <span className="truncate">{workspace.siteUrl}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            ) : (
              '—'
            )
          }
        />
        <Field
          label="Created"
          value={new Date(workspace.createdAt).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}
        />
      </dl>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Owners
        </h3>
        <div className="flex flex-wrap gap-2">
          {workspace.owners.length === 0 && (
            <span className="text-sm text-muted-foreground">
              No owners recorded.
            </span>
          )}
          {workspace.owners.map((owner) => (
            <span
              key={owner}
              className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs text-foreground"
            >
              {owner}
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          This is read-only. Membership changes, reclassification and
          lifecycle actions (archive, extend, retire) have no service endpoint
          yet, so there is nothing here that could honestly submit them.
        </span>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm text-foreground">{value}</dd>
    </div>
  )
}

/**
 * What's actually wrong with a `Policy Violation` workspace, and how to fix
 * it — pulled from the audit trail rather than invented.
 *
 * There is no dedicated "why is this workspace non-compliant" endpoint. But
 * `workspace_service.py` already writes one audit event per governance
 * control that couldn't be applied at creation time — action "governance
 * control not applied", target the workspace's display name, and a detail
 * string of the shape `"{label}: {reason} Remedy: {remedy}"` — so this reuses
 * the same `/audit` endpoint the activity timeline calls, filtered client-side
 * to this workspace's name.
 *
 * The filter is by display name, not a stable id: the service does not carry
 * a workspace-to-request correlation id through to `ApiWorkspace`, and
 * display names are not (yet) guaranteed unique or immutable. Good enough for
 * a single-tenant POC catalogue; worth a real `requestId` field on the
 * workspace record before this matters in practice.
 */
function usePolicyViolations(workspaceName: string) {
  const [violations, setViolations] = useState<AuditEvent[] | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    let active = true
    setLoading(true)
    getAudit(200, controller.signal)
      .then((events) => {
        if (!active) return
        setViolations(
          events.filter(
            (e) =>
              e.target === workspaceName &&
              e.action === 'governance control not applied',
          ),
        )
        setError(null)
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) return
        setError(
          cause instanceof ApiError
            ? cause.message
            : 'Could not load why this workspace is flagged.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [workspaceName])

  return { violations, loading, error }
}

/** Splits `"{label}: {reason} Remedy: {remedy}"` back into its parts — the
 *  exact reverse of the f-string `workspace_service.py` builds it with. */
function parseGap(detail: string): { label: string; reason: string; remedy: string | null } {
  const remedyMarker = ' Remedy: '
  const remedyIndex = detail.indexOf(remedyMarker)
  const main = remedyIndex === -1 ? detail : detail.slice(0, remedyIndex)
  const remedy = remedyIndex === -1 ? null : detail.slice(remedyIndex + remedyMarker.length)
  const separatorIndex = main.indexOf(': ')
  if (separatorIndex === -1) return { label: main, reason: '', remedy }
  return {
    label: main.slice(0, separatorIndex),
    reason: main.slice(separatorIndex + 2),
    remedy,
  }
}

function PolicyViolationPanel({ workspaceName }: { workspaceName: string }) {
  const { violations, loading, error } = usePolicyViolations(workspaceName)

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
        <TriangleAlert className="size-4" />
        Policy violation — governance controls not fully applied
      </div>

      {loading && <Skeleton className="h-16 w-full" />}

      {!loading && error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && (!violations || violations.length === 0) && (
        <p className="text-sm text-muted-foreground">
          This workspace is flagged as a policy violation, but no matching
          governance-control record was found in the audit trail for it —
          it may predate audit logging, or its display name has since
          changed. Check the full audit trail, or contact governance to
          investigate.
        </p>
      )}

      {violations && violations.length > 0 && (
        <ul className="flex flex-col gap-3">
          {violations.map((event) => {
            const { label, reason, remedy } = parseGap(event.detail)
            return (
              <li
                key={event.id}
                className="flex flex-col gap-1.5 rounded-md border border-destructive/20 bg-card p-3"
              >
                <span className="text-sm font-medium text-foreground">{label}</span>
                {reason && (
                  <span className="text-sm text-muted-foreground">{reason}</span>
                )}
                {remedy && (
                  <span className="flex items-start gap-1.5 text-sm text-foreground">
                    <Wrench className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    {remedy}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
