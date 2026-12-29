'use client'

/**
 * Policy violations: every governance rule a workspace currently fails —
 * controls provisioning couldn't apply, overdue certification, sharing wider
 * than its classification allows, missing owners or governance answers. Each
 * row says what's wrong, how serious it is, who owns it and how to close it.
 */

import { useMemo, useState } from 'react'
import { CheckCheck, ExternalLink } from 'lucide-react'

import { resolveControlGap } from '@/lib/api/client'
import { getViolations, type Violation } from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ExportButton, FilterChips, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { useOpenViolation } from '@/components/shared/governance/workspace-violations'
import {
  ActionError,
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  WithTip,
  errorText,
  severityTone,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

type SeverityFilter = 'all' | 'High' | 'Medium' | 'Low'

export function PolicyViolationsPage({ navigate }: { navigate: Navigate }) {
  const openWorkspaceRaw = useOpenWorkspace()
  // Agent findings share this list; they open in Agent Findings, not Manage Workspace.
  const openViolation = useOpenViolation()
  // Each violation opens its own corrective action, and comes back here once it is done.
  const open = (v: Violation) =>
    v.workspaceId.startsWith('agent:')
      ? navigate('agent-findings')
      : v.action
        ? openViolation(v, 'policy-violations')
        : openWorkspaceRaw(v.workspaceId, null, { returnTo: 'policy-violations' })
  const { data, error, loading, reload } = useLoad(getViolations)
  const [severity, setSeverity] = useState<SeverityFilter>('all')
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Workspace violations only: agent violations are in Agents → Agent Policy Violations,
  // and Copilot ones in Copilot Governance → Policy Violations.
  const items = useMemo(() => (data ?? []).filter((v) => v.category !== 'AI agent'), [data])
  const count = (s: SeverityFilter) => (s === 'all' ? items.length : items.filter((v) => v.severity === s).length)
  const categories = useMemo(() => [...new Set(items.map((v) => v.category))].sort(), [items])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (v) =>
        (severity === 'all' || v.severity === severity) &&
        (category === 'all' || v.category === category) &&
        (!q ||
          [v.workspaceName, v.workspaceTitle, v.rule, v.detail, v.division, ...v.owners]
            .join(' ')
            .toLowerCase()
            .includes(q)),
    )
  }, [items, severity, category, query])

  const workspaces = new Set(items.map((v) => v.workspaceId)).size

  const resolve = async (v: Violation) => {
    if (!v.stepKey) return
    setBusy(v.id)
    setActionError(null)
    try {
      await resolveControlGap(v.workspaceId, v.stepKey)
      reload()
    } catch (cause) {
      setActionError(errorText(cause, "Couldn't mark the control as applied."))
    } finally {
      setBusy(null)
    }
  }

  return (
    <GovernancePage
      title="Policy violations"
      description="Governance rules each workspace currently fails, worst first, with who owns it and how to close it."
      actions={
        <>
          <RefreshButton onClick={reload} loading={loading} />
          <ExportButton
            filename="policy-violations.csv"
            header={['Workspace', 'Name', 'Rule', 'Detail', 'Severity', 'Category', 'Owners', 'Remedy']}
            rows={shown.map((v) => [v.workspaceName, v.workspaceTitle, v.rule, v.detail, v.severity, v.category, v.owners.join('; '), v.remedy])}
          />
        </>
      }
      error={error}
      testId="policy-violations-page"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Workspaces affected" value={data ? workspaces : null} />
        <Figure label="High" value={data ? count('High') : null} tone="danger" tip="Controls that are missing or sharing beyond what the classification allows. Act now." />
        <Figure label="Medium" value={data ? count('Medium') : null} tone="warning" tip="Ownership, certification or answers that policy requires." />
        <Figure label="Low" value={data ? count('Low') : null} tip="Governance questions never answered for older workspaces." />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <FilterChips<SeverityFilter>
          label="Severity"
          value={severity}
          onChange={setSeverity}
          chips={(['all', 'High', 'Medium', 'Low'] as const).map((s) => ({ id: s, label: s === 'all' ? 'All' : s, count: count(s) }))}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <FilterChips<string>
            label="Category"
            value={category}
            onChange={setCategory}
            chips={[{ id: 'all', label: 'Any category', count: items.length }, ...categories.map((c) => ({ id: c, label: c, count: items.filter((v) => v.category === c).length }))]}
          />
          <ListSearch value={query} onChange={setQuery} label="Search violations" placeholder="Search workspace, rule, owner…" />
        </div>
      </div>

      <ActionError message={actionError} />
      {loading && !data && <LoadingRows />}
      {data && shown.length === 0 && (
        <EmptyNote>{items.length === 0 ? 'No workspace is failing a governance rule.' : 'No violations match these filters.'}</EmptyNote>
      )}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead>Rule</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead className="hidden lg:table-cell">Owner</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((v) => (
                <TableRow key={v.id} className="align-top" data-testid="violation-row">
                  <TableCell className="max-w-56">
                    <button
                      type="button"
                      onClick={() => open(v)}
                      className="block max-w-full truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {v.workspaceTitle}
                    </button>
                    <span className="block truncate text-xs text-muted-foreground">
                      {v.workspaceName} · {v.sensitivity}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    <span className="block font-medium text-foreground">{v.rule}</span>
                    <span className="block text-xs text-muted-foreground">{v.detail}</span>
                    {v.remedy && <span className="block text-xs text-foreground/80">Fix: {v.remedy}</span>}
                  </TableCell>
                  <TableCell>
                    <StatusIndicator tone={severityTone[v.severity]}>{v.severity}</StatusIndicator>
                    <span className="mt-1 block text-xs text-muted-foreground">{v.category}</span>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <WithTip tip={v.owners.join(', ') || 'No owner recorded'}>{shortUpn(v.owners[0])}</WithTip>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {v.canResolve && (
                        <Tooltip>
                          <TooltipTrigger
                            render={<Button variant="outline" size="sm" onClick={() => resolve(v)} disabled={busy !== null} />}
                          >
                            <CheckCheck data-icon="inline-start" />
                            {busy === v.id ? 'Saving…' : 'Mark applied'}
                          </TooltipTrigger>
                          <TooltipContent>
                            You applied this control outside RENORYS (for example in Purview). Recorded in the audit log under your name.
                          </TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant={v.action && v.severity === 'High' ? 'default' : v.action ? 'outline' : 'ghost'}
                              size="sm"
                              onClick={() => open(v)}
                              data-testid="violation-open"
                            />
                          }
                        >
                          <ExternalLink data-icon="inline-start" />
                          {v.action?.label ?? 'Open'}
                        </TooltipTrigger>
                        <TooltipContent>
                          {v.action ? 'Opens the corrective action; you come back here when it is done.' : 'Open the workspace in Manage Workspace'}
                        </TooltipContent>
                      </Tooltip>
                    </div>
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
