'use client'

import { useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import type { Navigate } from '@/components/shared/views'
import {
  approvePpEnvironment,
  removeFailedPpEnvironments,
  removePpEnvironment,
  listPpApprovals,
  listPpEnvironments,
  rejectPpEnvironment,
  type PpEnvironment,
} from '@/lib/api/power-platform'
import {
  DemoBadge,
  EnvStatusBadge,
  HeaderHint,
  LoadProblem,
  PpPage,
  SimulatedNotice,
  envTypeHint,
  formatDate,
  useLoad,
} from './common'

export function EnvironmentsPage({ navigate }: { navigate: Navigate }) {
  const envs = useLoad((s) => listPpEnvironments(s))
  const approvals = useLoad((s) => listPpApprovals(s))
  const [selected, setSelected] = useState<PpEnvironment | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)
  // Failed requests were never created in Power Platform; removing them only clears RENORYS's record.
  const failed = (envs.data ?? []).filter((e) => e.status === 'Failed')

  async function removeFailed() {
    setRemoving(true)
    setRemoveError(null)
    try {
      await removeFailedPpEnvironments()
      envs.reload()
    } catch (e) {
      setRemoveError(e instanceof Error ? e.message : 'The failed requests could not be removed.')
    } finally {
      setRemoving(false)
    }
  }

  // Provisioning is time-based on the service; poll while anything is moving.
  const moving = (envs.data ?? []).some((e) => e.status === 'Provisioning')
  const { reload } = envs
  useEffect(() => {
    if (!moving) return
    const t = setInterval(reload, 3000)
    return () => clearInterval(t)
  }, [moving, reload])

  // Keep an open detail sheet in step with the refreshed list.
  useEffect(() => {
    if (!selected || !envs.data) return
    const fresh = envs.data.find((e) => e.id === selected.id)
    if (fresh && fresh.status !== selected.status) setSelected(fresh)
  }, [envs.data, selected])

  const columns = useMemo<DataTableColumn<PpEnvironment>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        sortValue: (e) => e.name.toLowerCase(),
        cell: (e) => (
          <span className="flex items-center gap-2">
            <span className="font-medium text-foreground">{e.name}</span>
            {e.source === 'demo' && <DemoBadge />}
          </span>
        ),
      },
      {
        id: 'type',
        header: <HeaderHint label="Type" hint="Developer and Sandbox are created without approval; Production needs approval." />,
        sortValue: (e) => e.type,
        cell: (e) => e.type,
      },
      { id: 'status', header: 'Status', sortValue: (e) => e.status, cell: (e) => <EnvStatusBadge status={e.status} /> },
      { id: 'region', header: 'Region', className: 'hidden md:table-cell', cell: (e) => e.region },
      {
        id: 'policy',
        header: <HeaderHint label="Data policy" hint="The data loss prevention (DLP) policy governing which connectors apps and flows may use." />,
        className: 'hidden lg:table-cell',
        cell: (e) => e.dataPolicy,
      },
      { id: 'owner', header: 'Primary owner', className: 'hidden lg:table-cell', cell: (e) => e.primaryOwner },
      {
        id: 'created',
        header: 'Created',
        className: 'hidden md:table-cell',
        sortValue: (e) => e.createdAt,
        cell: (e) => formatDate(e.createdAt),
      },
      {
        id: 'open',
        header: <span className="sr-only">Details</span>,
        align: 'end',
        cell: (e) => (
          <Button variant="ghost" size="sm" onClick={() => setSelected(e)}>
            Details
          </Button>
        ),
      },
    ],
    [],
  )

  function onDecided(env: PpEnvironment) {
    setSelected(env)
    envs.reload()
    approvals.reload()
  }

  return (
    <PpPage
      title="My Environments"
      description="Power Platform environments you own or requested, with their status and governance settings."
      actions={
        <>
          <Button variant="outline" onClick={() => { envs.reload(); approvals.reload() }}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
          {failed.length > 0 && (
            <Button variant="outline" disabled={removing} onClick={removeFailed}>
              <Trash2 className="size-4" /> Remove failed ({failed.length})
            </Button>
          )}
          <Button onClick={() => navigate('pp-create-environment')}>
            <Plus className="size-4" /> Request environment
          </Button>
        </>
      }
    >
      <SimulatedNotice compact />
      <LoadProblem error={envs.error} />
      {removeError && <p className="text-sm text-destructive">{removeError}</p>}

      {(approvals.data?.length ?? 0) > 0 && (
        <Card size="sm" data-testid="pp-awaiting-approval">
          <CardHeader>
            <CardTitle>Awaiting your approval</CardTitle>
            <CardDescription>
              Production environment requests from other people. You can approve or reject any request you didn’t make.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {approvals.data!.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{e.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Requested by {e.requestedBy} · {e.division} · {formatDate(e.createdAt)}
                  </span>
                </span>
                <Button size="sm" variant="outline" onClick={() => setSelected(e)}>
                  Review
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="py-0">
        <DataTable
          ariaLabel="My Power Platform environments"
          columns={columns}
          rows={envs.data ?? []}
          rowKey={(e) => e.id}
          loading={envs.loading && !envs.data}
          empty="You don't have any environments yet. Request one to get started."
          countNoun="environments"
        />
      </Card>

      <EnvironmentSheet
        env={selected}
        onClose={() => setSelected(null)}
        onDecided={onDecided}
        onRemoved={() => {
          setSelected(null)
          envs.reload()
        }}
      />
    </PpPage>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  )
}

export function EnvironmentSheet({
  env,
  onClose,
  onDecided,
  onRemoved,
}: {
  env: PpEnvironment | null
  onClose: () => void
  onDecided: (env: PpEnvironment) => void
  onRemoved: () => void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setReason('')
    setError(null)
  }, [env?.id])

  async function remove() {
    if (!env) return
    setBusy(true)
    setError(null)
    try {
      await removePpEnvironment(env.id)
      onRemoved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request could not be removed.')
    } finally {
      setBusy(false)
    }
  }

  async function act(approve: boolean) {
    if (!env) return
    if (!approve && !reason.trim()) {
      setError('Give a reason when rejecting, so the requester knows what to change.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const next = approve ? await approvePpEnvironment(env.id, reason) : await rejectPpEnvironment(env.id, reason)
      onDecided(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The decision could not be recorded.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={env !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-lg" aria-label="Environment details">
        {env && (
          <>
            <SheetHeader>
              <SheetTitle className="flex flex-wrap items-center gap-2">
                {env.name}
                {env.source === 'demo' && <DemoBadge />}
              </SheetTitle>
              <SheetDescription>{envTypeHint[env.type]}</SheetDescription>
              <div className="pt-1">
                <EnvStatusBadge status={env.status} />
              </div>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 pb-6">
              <dl className="divide-y divide-border">
                <Row label="Type">{env.type}</Row>
                <Row label="Region">{env.region}</Row>
                <Row label="Division">{env.division}</Row>
                <Row label="Primary owner">{env.primaryOwner}</Row>
                <Row label="Secondary owner">{env.secondaryOwner ?? '—'}</Row>
                <Row label="Data policy">{env.dataPolicy}</Row>
                <Row label="Dataverse">{env.dataverse ? 'Yes' : 'No'}</Row>
                <Row label="Security group">{env.securityGroup ?? 'Not restricted'}</Row>
                <Row label="Classification">{env.classification}</Row>
                <Row label="Created">{formatDate(env.createdAt)}</Row>
                {env.url && <Row label="Environment URL">{env.url}</Row>}
                {env.msEnvironmentId && (
                  <Row label="Power Platform">
                    <a
                      className="text-primary hover:underline"
                      href={`https://admin.powerplatform.microsoft.com/environments/environment/${env.msEnvironmentId}/hub`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in the admin centre
                    </a>
                  </Row>
                )}
                {env.msEnvironmentId && (
                  <Row label="Data policy in Power Platform">{env.dlpPolicyId ? 'Applied' : 'Not applied yet'}</Row>
                )}
                {env.billing && <Row label="Billing">{env.billing === 'pay-as-you-go' ? 'Pay-as-you-go (Azure)' : 'Licences / prepaid'}</Row>}
                {env.provisioningError && <Row label="Problem">{env.provisioningError}</Row>}
                {env.status === 'Failed' && (
                  <div className="flex flex-col gap-1">
                    <Button variant="outline" size="sm" disabled={busy} className="self-start" onClick={remove}>
                      <Trash2 className="size-4" /> Remove this request
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      It was never created in Power Platform; this only removes it from RENORYS.
                    </p>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                  </div>
                )}
                {env.requestedBy && <Row label="Requested by">{env.requestedBy}</Row>}
                {env.decidedBy && (
                  <Row label={env.status === 'Rejected' ? 'Rejected by' : 'Approved by'}>
                    {env.decidedBy} · {formatDate(env.decidedAt)}
                  </Row>
                )}
                {env.decisionReason && <Row label="Reason">{env.decisionReason}</Row>}
              </dl>
              {env.purpose && (
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">Business justification</span>
                  <p className="text-sm text-muted-foreground">{env.purpose}</p>
                </div>
              )}
              {env.source === 'request' && env.simulated && (
                <p className="text-xs text-muted-foreground">
                  Simulated: no Power Platform admin connection is configured, so this environment exists only as a
                  governed request in RENORYS.
                </p>
              )}
              {env.canDecide && (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2" data-testid="pp-decision">
                    <span className="text-sm font-medium text-foreground">Your decision</span>
                    <p className="text-xs text-muted-foreground">
                      Production environments need a second person to approve. A reason is required to reject.
                    </p>
                    <Textarea
                      aria-label="Decision reason"
                      placeholder="Reason (required to reject)"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={1000}
                    />
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <div className="flex gap-2">
                      <Button disabled={busy} onClick={() => act(true)}>
                        Approve
                      </Button>
                      <Button disabled={busy} variant="destructive" onClick={() => act(false)}>
                        Reject
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
