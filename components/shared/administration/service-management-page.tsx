'use client'

/**
 * RENORYS Administration → Overview (the four administration areas) and
 * Service Management (switch each licensed service on or off for the whole
 * organisation). Both themes. The API decides who may change anything and
 * asks for confirmation before a service is switched off; this page only
 * shows what it reports.
 */

import { useState } from 'react'
import { ChevronRight, CreditCard, History, Lock, ToggleRight, UsersRound } from 'lucide-react'

import {
  confirmationOf,
  getAdminOverview,
  getServiceOperations,
  getServices,
  setServiceActive,
  type ServiceId,
  type ServiceState,
} from '@/lib/api/administration'
import { forgetEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  ActionError,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  errorText,
  formatWhen,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { ServiceArt } from '@/components/shared/administration/common'

// --------------------------------------------------------------------------- Overview

const AREAS = [
  { id: 'service-management', title: 'Service Management', icon: ToggleRight,
    text: 'Switch RENORYS services on or off for your organisation.' },
  { id: 'users-access', title: 'Users & Access', icon: UsersRound,
    text: 'Choose who can use each service and who administers RENORYS.' },
  { id: 'licence-management', title: 'Licensing', icon: CreditCard,
    text: 'Subscription, licence capacity, consumption and licence notifications.' },
  { id: 'audit', title: 'Audit', icon: History,
    text: 'Every administrative, access and licensing change, with who made it.' },
] as const

export function AdministrationOverviewPage({ navigate }: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getAdminOverview(signal))
  const counts: Record<string, string | null> = data ? {
    'service-management': `${data.services.active} of ${data.services.licensed} licensed services on`,
    'users-access': `${data.users.active} people with access · ${data.serviceAdministrators} Service Administrator${data.serviceAdministrators === 1 ? '' : 's'}`,
    'licence-management': null,
    audit: null,
  } : {}
  return (
    <GovernancePage
      title="RENORYS Administration"
      description="Services, people and licensing for your organisation's RENORYS subscription."
      actions={<RefreshButton onClick={reload} loading={loading} />}
      error={error}
      testId="administration-overview"
    >
      <section aria-label="RENORYS Administration" className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs">
        <ul className="flex flex-col divide-y divide-border/70">
          {AREAS.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => navigate(a.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                data-testid={`admin-area-${a.id}`}
              >
                <a.icon className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold text-foreground">{a.title}</span>
                  <span className="text-xs text-muted-foreground">{a.text}</span>
                </span>
                {counts[a.id] && <span className="hidden text-xs text-muted-foreground sm:inline">{counts[a.id]}</span>}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-muted-foreground">
        RENORYS administrative roles manage RENORYS only. They never grant access to Microsoft 365 content.
      </p>
    </GovernancePage>
  )
}

// --------------------------------------------------------------------------- Service Management

function Counter({ label, value, testId }: { label: string; value: number | null; testId: string }) {
  return (
    <div className="flex min-w-[9rem] flex-1 flex-col rounded-lg border border-border/70 bg-card px-4 py-3 shadow-xs" data-testid={testId}>
      <span className="text-2xl font-semibold tabular-nums text-foreground">{value ?? '—'}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function licenceBadge(s: ServiceState) {
  if (!s.licensed) return <ToneBadge tone="neutral">Not included in subscription</ToneBadge>
  if (s.licenceState === 'grace') return <ToneBadge tone="warning">Licence in grace period</ToneBadge>
  if (s.licenceState === 'expired') return <ToneBadge tone="danger">Licence expired</ToneBadge>
  return s.active ? <ToneBadge tone="success">On</ToneBadge> : <ToneBadge tone="neutral">Off</ToneBadge>
}

export function ServiceManagementPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getServices(signal))
  const [busy, setBusy] = useState<ServiceId | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ service: ServiceState; message: string; details: string[] } | null>(null)

  async function change(s: ServiceState, on: boolean, confirmed = false) {
    setBusy(s.id)
    setFailure(null)
    try {
      if (!on && !confirmed) {
        // Ask first, with what is running now; the server asks again if that changed.
        const ops = await getServiceOperations(s.id).catch(() => ({ activeOperations: [] as string[] }))
        setConfirm({
          service: s,
          message: `Switch off ${s.label} for your organisation?`,
          details: ops.activeOperations,
        })
        return
      }
      await setServiceActive(s.id, on, confirmed)
      setConfirm(null)
      forgetEntitlements()
      reload()
    } catch (e) {
      const ask = confirmationOf(e)
      if (ask) setConfirm({ service: s, ...ask })
      else setFailure(errorText(e, `Couldn't change ${s.label}.`))
    } finally {
      setBusy(null)
    }
  }

  const canManage = data?.canManage ?? false
  return (
    <GovernancePage
      title="Service Management"
      description="Switch RENORYS services on or off for your whole organisation. Only services in your subscription can be switched on."
      actions={<RefreshButton onClick={reload} loading={loading} />}
      error={error}
      testId="service-management"
    >
      <div className="flex flex-wrap gap-3">
        <Counter label="Licensed services" value={data?.summary.licensed ?? null} testId="count-licensed" />
        <Counter label="Active" value={data?.summary.active ?? null} testId="count-active" />
        <Counter label="Switched off" value={data?.summary.inactive ?? null} testId="count-inactive" />
        <Counter label="Not in subscription" value={data?.summary.notLicensed ?? null} testId="count-not-licensed" />
      </div>
      <ActionError message={failure} />
      <section aria-label="Services" className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs">
        {loading && !data && <div className="p-4"><LoadingRows rows={5} /></div>}
        <ul className="flex flex-col divide-y divide-border/70">
          {data?.items.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid={`service-row-${s.id}`}>
              <ServiceArt id={s.id} size={32} />
              <div className="flex min-w-[12rem] flex-1 flex-col">
                <span className="text-sm font-semibold text-foreground">{s.label}</span>
                <span className="text-xs text-muted-foreground">{s.description}</span>
                {s.changedAt && (
                  <span className="text-xs text-muted-foreground">
                    Last changed {formatWhen(s.changedAt)}{s.changedBy ? ` by ${s.changedBy}` : ''}
                  </span>
                )}
              </div>
              {s.licensed && s.purchased !== null && (
                <span className="text-xs tabular-nums text-muted-foreground">{s.consumed ?? 0} of {s.purchased} licences</span>
              )}
              {licenceBadge(s)}
              {s.licensed ? (
                <Switch
                  checked={s.active}
                  disabled={!canManage || busy !== null}
                  onCheckedChange={(on) => change(s, on)}
                  aria-label={`${s.label} for your organisation`}
                  className="data-checked:bg-success"
                  data-testid={`service-switch-${s.id}`}
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" data-testid={`service-locked-${s.id}`}>
                  <Lock className="size-3.5" aria-hidden /> Locked
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      {data && !canManage && (
        <p className="text-xs text-muted-foreground">Only a RENORYS Service Administrator can switch services on or off.</p>
      )}
      {confirm && (
        <Dialog open onOpenChange={(open) => !open && setConfirm(null)}>
          <DialogContent className="sm:max-w-lg" data-testid="service-off-dialog">
            <DialogHeader>
              <DialogTitle>{confirm.message}</DialogTitle>
              <DialogDescription>
                Nobody in your organisation can use {confirm.service.label} until it is switched on again. Role
                assignments and data are kept; scheduled work for this service pauses.
              </DialogDescription>
            </DialogHeader>
            {confirm.details.length > 0 && (
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium">Running now</span>
                <ul className="list-disc pl-5 text-muted-foreground">
                  {confirm.details.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant="destructive" disabled={busy !== null} onClick={() => change(confirm.service, false, true)}
                      data-testid="service-off-confirm">
                Switch off
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </GovernancePage>
  )
}
