'use client'

import { useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, ExternalLink, Pencil, Power, Search, Trash2, UserCog } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  CAPABILITIES,
  addKnowledgeSource,
  audienceLabel,
  changeAgentOwner,
  deleteAgent,
  disableAgent,
  enableAgent,
  getAgentActivity,
  knowledgeKindLabel,
  removeKnowledgeSource,
  reviewAgent,
  takeAgentFocus,
  updateAgent,
  PLATFORMS,
  type Agent,
  type AgentActivity,
  type AgentAudience,
} from '@/lib/api/agents'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { DataSourceBanner } from '@/components/shared/data-source'
import { StatusIndicator, ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  AudienceEditor,
  CopilotStudioNotice,
  ErrorAlert,
  Field,
  GovernanceEditor,
  KnowledgeSourceForm,
  Page,
  PersonSelect,
  ProvisioningTimeline,
  STATUS_HINT,
  STATUS_TONE,
  errorText,
  formatDate,
  formatDateTime,
  selectClass,
  useDirectory,
  useWorkspaces,
  type GovernanceValue,
} from '@/components/shared/ai/agents-common'
import { useAgents } from '@/components/shared/ai/agents-overview'

type Filter = 'all' | 'Active' | 'Draft' | 'Review Required' | 'Disabled' | 'Provisioning'
const FILTERS: { id: Filter; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'Every agent' },
  { id: 'Active', label: 'Active', hint: STATUS_HINT.Active },
  { id: 'Provisioning', label: 'Provisioning', hint: STATUS_HINT.Provisioning },
  { id: 'Draft', label: 'Draft', hint: STATUS_HINT.Draft },
  { id: 'Review Required', label: 'Review required', hint: STATUS_HINT['Review Required'] },
  { id: 'Disabled', label: 'Disabled', hint: STATUS_HINT.Disabled },
]

type Dialogs = 'edit' | 'review' | 'owner' | 'delete' | 'disable' | null

export function ManageAgentsPage({ navigate }: { navigate: Navigate }) {
  const { agents, error, setAgents, reload } = useAgents(false)
  const { people, divisions, nameOf, divisionName } = useDirectory()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const focus = takeAgentFocus()
    if (focus) setSelectedId(focus)
  }, [])

  const selected = agents?.find((a) => a.id === selectedId) ?? null

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: agents?.length ?? 0 }
    for (const a of agents ?? []) c[a.status] = (c[a.status] ?? 0) + 1
    return c
  }, [agents])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (agents ?? []).filter((a) => {
      if (filter !== 'all' && a.status !== filter) return false
      if (!q) return true
      return [a.name, a.primaryOwner, a.secondaryOwner, nameOf(a.primaryOwner), nameOf(a.secondaryOwner), a.division, divisionName(a.division)]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [agents, filter, query, nameOf, divisionName])

  const replace = (a: Agent) => setAgents((list) => (list ? list.map((x) => (x.id === a.id ? a : x)) : list))
  const remove = (id: string) => {
    setAgents((list) => (list ? list.filter((x) => x.id !== id) : list))
    setSelectedId(null)
  }

  return (
    <Page
      title="Manage agents"
      description="Every agent in the organisation: search, filter, and open one to manage knowledge, audience, capabilities and governance."
      action={
        <Button onClick={() => navigate('ai-create-agent')} title="Start the Create Agent wizard">
          Create agent
        </Button>
      }
    >
      <DataSourceBanner error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, owner or division"
            className="pl-8"
            aria-label="Search agents"
            title="Matches agent name, owner name or e-mail, and division"
          />
        </div>
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[filter]}
          onValueChange={(v: string[]) => v[0] && setFilter(v[0] as Filter)}
          aria-label="Filter by status"
          className="flex-wrap"
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.id} value={f.id} title={f.hint}>
              {f.label}
              <span className="text-xs text-muted-foreground tabular-nums">{counts[f.id] ?? 0}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="relative overflow-x-auto rounded-xl border border-border/70 bg-card">
        <table className="w-full min-w-[64rem] text-left text-[13px]" data-testid="agents-table">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Agent name</th>
              <th className="px-3 py-2 font-medium">Owner</th>
              <th className="px-3 py-2 font-medium">Division</th>
              <th className="px-3 py-2 font-medium">Audience</th>
              <th className="px-3 py-2 font-medium">Classification</th>
              <th className="px-3 py-2 font-medium" title="Number of knowledge sources">Sources</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Last updated</th>
              <th className="px-3 py-2 font-medium">Last reviewed</th>
            </tr>
          </thead>
          <tbody>
            {agents === null && !error && (
              <tr>
                <td colSpan={9} className="px-4 py-3">
                  <Skeleton className="h-8 w-full" />
                </td>
              </tr>
            )}
            {agents && rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No agents match. Clear the search or choose another filter.
                </td>
              </tr>
            )}
            {rows.map((a) => (
              <tr
                key={a.id}
                className={cn('border-t border-border/70 hover:bg-muted/30', a.id === selectedId && 'bg-muted/40')}
              >
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    className="font-medium text-foreground hover:text-primary hover:underline"
                    title="Open details"
                  >
                    {a.name}
                  </button>
                  {a.demo && <span className="ml-2 text-xs text-muted-foreground">demo</span>}
                </td>
                <td className="px-3 py-2.5">{nameOf(a.primaryOwner)}</td>
                <td className="px-3 py-2.5" title={divisionName(a.division)}>
                  {a.division}
                </td>
                <td className="px-3 py-2.5">{audienceLabel(a.audience.kind)}</td>
                <td className="px-3 py-2.5">{a.classification}</td>
                <td className="px-3 py-2.5 tabular-nums">{a.knowledgeSources.length}</td>
                <td className="px-3 py-2.5" title={STATUS_HINT[a.status]}>
                  <StatusIndicator tone={STATUS_TONE[a.status]}>{a.status}</StatusIndicator>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{formatDate(a.updatedAt)}</td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                  {a.lastReviewedAt ? formatDate(a.lastReviewedAt) : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <AgentDetails
          key={selected.id}
          agent={selected}
          people={people}
          divisions={divisions}
          nameOf={nameOf}
          divisionName={divisionName}
          onClose={() => setSelectedId(null)}
          onChanged={replace}
          onDeleted={() => {
            remove(selected.id)
            reload()
          }}
        />
      )}
    </Page>
  )
}

function AgentDetails({
  agent,
  people,
  divisions,
  nameOf,
  divisionName,
  onClose,
  onChanged,
  onDeleted,
}: {
  agent: Agent
  people: ReturnType<typeof useDirectory>['people']
  divisions: ReturnType<typeof useDirectory>['divisions']
  nameOf: (upn: string) => string
  divisionName: (code: string) => string
  onClose: () => void
  onChanged: (a: Agent) => void
  onDeleted: () => void
}) {
  const workspaces = useWorkspaces()
  const [tab, setTab] = useState('overview')
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [activity, setActivity] = useState<AgentActivity[] | null>(null)
  const [audience, setAudience] = useState<AgentAudience>(agent.audience)
  const [governance, setGovernance] = useState<GovernanceValue>(pickGovernance(agent))
  const can = agent.canManage

  const loadActivity = () => {
    getAgentActivity(agent.id).then(setActivity).catch((e) => setError(errorText(e)))
  }
  // Reload whenever the agent changes (each change writes an audit event).
  useEffect(loadActivity, [agent.id, agent.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (work: () => Promise<Agent | void>, done?: string) => {
    setBusy(true)
    setError(null)
    setFlash(null)
    try {
      const result = await work()
      if (result) onChanged(result)
      if (done) setFlash(done)
      setDialog(null)
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const audienceDirty = JSON.stringify(audience) !== JSON.stringify(agent.audience)
  const governanceDirty = JSON.stringify(governance) !== JSON.stringify(pickGovernance(agent))
  const isDisabled = agent.status === 'Disabled'
  const isDraft = agent.status === 'Draft'

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-2xl" data-testid="agent-details">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <SheetTitle>{agent.name}</SheetTitle>
            <span title={STATUS_HINT[agent.status]}>
              <ToneBadge tone={STATUS_TONE[agent.status]}>{agent.status}</ToneBadge>
            </span>
          </div>
          <SheetDescription>{agent.description || agent.businessPurpose}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-6">
          {can ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setDialog('edit')} title="Edit name, description, purpose and division">
                <Pencil data-icon="inline-start" />
                Edit agent
              </Button>
              {isDisabled || isDraft ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(() => enableAgent(agent.id), isDraft ? 'Draft published; provisioning started.' : 'Agent enabled.')}
                  title={isDraft ? 'Publish the draft (starts simulated provisioning)' : 'Make the agent available again'}
                >
                  <Power data-icon="inline-start" />
                  {isDraft ? 'Publish' : 'Enable'}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || agent.status === 'Provisioning'}
                  onClick={() => setDialog('disable')}
                  title="Stop the audience from using the agent"
                >
                  <Power data-icon="inline-start" />
                  Disable
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={isDraft}
                onClick={() => setDialog('review')}
                title="Confirm the agent is still appropriate; resets the 180-day review clock"
              >
                <ClipboardCheck data-icon="inline-start" />
                Run governance review
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDialog('owner')} title="Replace the primary or secondary owner">
                <UserCog data-icon="inline-start" />
                Change owner
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setDialog('delete')} title="Remove the agent permanently">
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </div>
          ) : (
            <Alert>
              <AlertDescription>
                You can view this agent. Only its owners ({nameOf(agent.primaryOwner)} and {nameOf(agent.secondaryOwner)}) can
                change it.
              </AlertDescription>
            </Alert>
          )}

          {flash && (
            <Alert>
              <AlertDescription>{flash}</AlertDescription>
            </Alert>
          )}
          <ErrorAlert error={error} />

          <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
            <TabsList className="w-full overflow-x-auto">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
              <TabsTrigger value="audience">Audience</TabsTrigger>
              <TabsTrigger value="capabilities">Capabilities</TabsTrigger>
              <TabsTrigger value="governance">Governance</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="flex flex-col gap-4 pt-2">
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <Item label="Business purpose" value={agent.businessPurpose} wide />
                <Item label="Division" value={`${divisionName(agent.division)} (${agent.division})`} />
                <Item label="Classification" value={agent.classification} />
                <Item label="Primary owner" value={nameOf(agent.primaryOwner)} />
                <Item label="Secondary owner" value={nameOf(agent.secondaryOwner)} />
                <Item label="Audience" value={audienceLabel(agent.audience.kind)} />
                <Item label="Knowledge sources" value={String(agent.knowledgeSources.length)} />
                <Item label="Created" value={`${formatDateTime(agent.createdAt)} by ${nameOf(agent.createdBy)}`} wide />
                <Item label="Last reviewed" value={agent.lastReviewedAt ? formatDate(agent.lastReviewedAt) : 'Never'} />
                <Item label="Review due" value={formatDate(agent.reviewDue)} />
                <Item label="Runs in" value={PLATFORMS.find((p) => p.id === (agent.platform ?? 'renorys'))?.label ?? 'RENORYS only'} />
              </dl>
              {agent.provisioningError && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  Microsoft couldn&apos;t create it, so it&apos;s a draft: {agent.provisioningError} Publish it again once that&apos;s fixed.
                </p>
              )}
              {agent.msUrl && (
                <a className="text-sm text-primary hover:underline" href={agent.msUrl} target="_blank" rel="noreferrer">
                  {agent.platform === 'm365-copilot' ? 'Manage in the Microsoft 365 admin centre (Agents)' : `Open in ${PLATFORMS.find((p) => p.id === agent.platform)?.label}`}
                </a>
              )}
              {(agent.platform ?? 'renorys') === 'renorys' && (
                <>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-foreground">Provisioning</h3>
                    <ProvisioningTimeline steps={agent.provisioning} />
                  </div>
                  <CopilotStudioNotice />
                </>
              )}
            </TabsContent>

            <TabsContent value="knowledge" className="flex flex-col gap-3 pt-2">
              <p className="text-sm text-muted-foreground">Content the agent reads to ground its answers.</p>
              {agent.knowledgeSources.length === 0 ? (
                <p className="text-sm text-muted-foreground">No knowledge sources connected.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                  {agent.knowledgeSources.map((k) => (
                    <li key={k.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-1.5 truncate font-medium text-foreground">
                          {k.label}
                          {k.url && (
                            <a href={k.url} target="_blank" rel="noreferrer" title={k.url} className="text-primary">
                              <ExternalLink className="size-3.5" aria-label="Open source" />
                            </a>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {knowledgeKindLabel(k.kind)} · added {formatDate(k.addedAt)} by {nameOf(k.addedBy)}
                        </span>
                      </div>
                      {can && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          title="Disconnect this source from the agent"
                          onClick={() => run(() => removeKnowledgeSource(agent.id, k.id), `${k.label} removed.`)}
                        >
                          <Trash2 data-icon="inline-start" />
                          Remove
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {can && (
                <KnowledgeSourceForm
                  workspaces={workspaces}
                  busy={busy}
                  onAdd={async (sources) => {
                    for (const s of sources) {
                      if (!(await run(() => addKnowledgeSource(agent.id, s), `${s.label} added.`))) break
                    }
                  }}
                />
              )}
            </TabsContent>

            <TabsContent value="audience" className="flex flex-col gap-3 pt-2">
              <p className="text-sm text-muted-foreground">Who can use the agent.</p>
              {can ? (
                <>
                  <AudienceEditor value={audience} onChange={setAudience} people={people} nameOf={nameOf} governance={agent} />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={!audienceDirty || busy}
                      onClick={() => run(() => updateAgent(agent.id, { audience }), 'Audience updated.')}
                    >
                      Save audience
                    </Button>
                    {audienceDirty && (
                      <Button size="sm" variant="ghost" onClick={() => setAudience(agent.audience)}>
                        Undo
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-sm">
                  {audienceLabel(agent.audience.kind)}
                  {agent.audience.kind === 'selected' && `: ${agent.audience.principals.map(nameOf).join(', ')}`}
                </p>
              )}
            </TabsContent>

            <TabsContent value="capabilities" className="flex flex-col gap-2 pt-2">
              <p className="text-sm text-muted-foreground">Each change is saved immediately and logged.</p>
              {CAPABILITIES.map((c) => {
                const on = agent.capabilities.includes(c.id)
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/80 px-3 py-2.5"
                    title={c.hint}
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">{c.label}</span>
                      <span className="text-xs text-muted-foreground">{c.hint}</span>
                    </span>
                    <Switch
                      checked={on}
                      disabled={!can || busy}
                      onCheckedChange={(v) =>
                        run(
                          () =>
                            updateAgent(agent.id, {
                              capabilities: v
                                ? [...agent.capabilities, c.id]
                                : agent.capabilities.filter((x) => x !== c.id),
                            }),
                          `${c.label} ${v ? 'enabled' : 'disabled'}.`,
                        )
                      }
                    />
                  </label>
                )
              })}
            </TabsContent>

            <TabsContent value="governance" className="flex flex-col gap-4 pt-2">
              <GovernanceEditor value={governance} onChange={setGovernance} disabled={!can} />
              {can && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={!governanceDirty || busy}
                    onClick={() => run(() => updateAgent(agent.id, governance), 'Governance settings saved.')}
                  >
                    Save governance
                  </Button>
                  {governanceDirty && (
                    <Button size="sm" variant="ghost" onClick={() => setGovernance(pickGovernance(agent))}>
                      Undo
                    </Button>
                  )}
                </div>
              )}
              <dl className="grid gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-2">
                <Item label="Primary owner" value={nameOf(agent.primaryOwner)} />
                <Item label="Secondary owner" value={nameOf(agent.secondaryOwner)} />
                <Item label="Last governance review" value={agent.lastReviewedAt ? formatDateTime(agent.lastReviewedAt) : 'Never'} />
                <Item label="Next review due" value={formatDate(agent.reviewDue)} />
              </dl>
              {can && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setDialog('owner')}>
                    <UserCog data-icon="inline-start" />
                    Change owner
                  </Button>
                  <Button size="sm" variant="outline" disabled={isDraft} onClick={() => setDialog('review')}>
                    <ClipboardCheck data-icon="inline-start" />
                    Run governance review
                  </Button>
                </div>
              )}
            </TabsContent>

            <TabsContent value="activity" className="pt-2">
              {activity === null ? (
                <Skeleton className="h-24 w-full" />
              ) : activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity recorded.</p>
              ) : (
                <ol className="flex flex-col gap-3" data-testid="agent-activity">
                  {activity.map((e) => (
                    <li key={e.id} className="flex flex-col gap-0.5 border-l-2 border-border pl-3 text-sm">
                      <span className="font-medium text-foreground">{e.action}</span>
                      {e.detail && <span className="text-muted-foreground">{e.detail}</span>}
                      <span className="text-xs text-muted-foreground">
                        {nameOf(e.actor)} · {formatDateTime(e.occurredAt)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>

      {dialog === 'edit' && (
        <EditDialog
          agent={agent}
          divisions={divisions}
          busy={busy}
          error={error}
          onCancel={() => setDialog(null)}
          onSave={(patch) => run(() => updateAgent(agent.id, patch), 'Agent details saved.')}
        />
      )}
      {dialog === 'review' && (
        <CommentDialog
          title="Run governance review"
          description={`Confirm ${agent.name}'s knowledge sources, audience, capabilities and classification are still appropriate. The next review will be due in 180 days.`}
          action="Complete review"
          busy={busy}
          error={error}
          onCancel={() => setDialog(null)}
          onConfirm={(comment) => run(() => reviewAgent(agent.id, comment), 'Governance review completed.')}
        />
      )}
      {dialog === 'disable' && (
        <CommentDialog
          title="Disable agent"
          description={`${agent.name} will stop answering its audience until an owner enables it again.`}
          action="Disable"
          destructive
          busy={busy}
          error={error}
          onCancel={() => setDialog(null)}
          onConfirm={(comment) => run(() => disableAgent(agent.id, comment), 'Agent disabled.')}
        />
      )}
      {dialog === 'owner' && (
        <OwnerDialog
          agent={agent}
          people={people}
          busy={busy}
          error={error}
          onCancel={() => setDialog(null)}
          onSave={(role, upn) => run(() => changeAgentOwner(agent.id, role, upn), 'Owner changed.')}
        />
      )}
      {dialog === 'delete' && (
        <Dialog open onOpenChange={(o) => !o && setDialog(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete {agent.name}?</DialogTitle>
              <DialogDescription>
                The agent record is removed from RENORYS and its audience loses access. The audit trail is kept. This
                can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <ErrorAlert error={error} />
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  if (await run(() => deleteAgent(agent.id))) onDeleted()
                }}
              >
                Delete agent
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Sheet>
  )
}

function pickGovernance(a: Agent): GovernanceValue {
  return {
    classification: a.classification,
    gdpr: a.gdpr,
    externalSharing: a.externalSharing,
    sensitiveInformation: a.sensitiveInformation,
  }
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', wide && 'sm:col-span-2')}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm text-foreground">{value || '—'}</dd>
    </div>
  )
}

function EditDialog({
  agent,
  divisions,
  busy,
  error,
  onCancel,
  onSave,
}: {
  agent: Agent
  divisions: { code: string; name: string }[]
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (patch: { name: string; description: string; businessPurpose: string; division: string }) => void
}) {
  const [name, setName] = useState(agent.name)
  const [description, setDescription] = useState(agent.description)
  const [businessPurpose, setPurpose] = useState(agent.businessPurpose)
  const [division, setDivision] = useState(agent.division)
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit agent</DialogTitle>
          <DialogDescription>Change the agent&apos;s details. Every change is recorded in its activity.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Agent name">
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Description">
            <Textarea value={description} rows={2} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Business purpose">
            <Textarea value={businessPurpose} rows={2} onChange={(e) => setPurpose(e.target.value)} />
          </Field>
          <Field label="Division">
            <select className={selectClass} value={division} onChange={(e) => setDivision(e.target.value)}>
              {divisions.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </Field>
        </div>
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={busy || !name.trim()} onClick={() => onSave({ name, description, businessPurpose, division })}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CommentDialog({
  title,
  description,
  action,
  destructive,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  title: string
  description: string
  action: string
  destructive?: boolean
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (comment: string) => void
}) {
  const [comment, setComment] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field label="Comment (optional)" hint="Saved in the agent's activity.">
          <Textarea value={comment} rows={2} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} disabled={busy} onClick={() => onConfirm(comment)}>
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function OwnerDialog({
  agent,
  people,
  busy,
  error,
  onCancel,
  onSave,
}: {
  agent: Agent
  people: ReturnType<typeof useDirectory>['people']
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (role: 'primary' | 'secondary', upn: string) => void
}) {
  const [role, setRole] = useState<'primary' | 'secondary'>('secondary')
  const [upn, setUpn] = useState('')
  const other = role === 'primary' ? agent.secondaryOwner : agent.primaryOwner
  const current = role === 'primary' ? agent.primaryOwner : agent.secondaryOwner
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change owner</DialogTitle>
          <DialogDescription>Agents always have two different owners. Choose which one to replace.</DialogDescription>
        </DialogHeader>
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[role]}
          onValueChange={(v: string[]) => v[0] && setRole(v[0] as 'primary' | 'secondary')}
          aria-label="Owner to replace"
        >
          <ToggleGroupItem value="primary">Primary owner</ToggleGroupItem>
          <ToggleGroupItem value="secondary">Secondary owner</ToggleGroupItem>
        </ToggleGroup>
        <p className="text-sm text-muted-foreground">Currently: {current}</p>
        <Field label="New owner">
          <PersonSelect value={upn} onChange={setUpn} people={people} exclude={[other, current]} />
        </Field>
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={busy || !upn} onClick={() => onSave(role, upn)}>
            Change owner
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

