'use client'

/**
 * RENORYS Administration → Licensing (both themes): the subscription, capacity
 * per service against the 75 / 85 / 95 / 100 % thresholds, what each service
 * includes, who consumes a licence, and Licence Notifications. The commercial
 * (REN-IT) notifications are controlled by REN-IT and shown read-only; their
 * recipients are never shown or editable here.
 */

import { useEffect, useState } from 'react'
import { ChevronDown, CircleAlert, Download, Search } from 'lucide-react'

import {
  SERVICE_ORDER,
  downloadCsv,
  getConsumption,
  getLicensing,
  setLicenceNotifications,
  type ConsumptionRow,
  type LicensingResponse,
} from '@/lib/api/administration'
import { isServiceAdmin, useEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  ActionError,
  EmptyNote,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  errorText,
  formatWhen,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { Panel, Select, Table, td } from '@/components/shared/governance/identity-parts'
import { CapacityBar, SERVICE_SHORT, ServiceArt, capacityTone } from '@/components/shared/administration/common'
import { UserAccessPanel } from '@/components/shared/administration/user-access-panel'

const SUB_STATUS: Record<string, { text: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info' }> = {
  Active: { text: 'Active', tone: 'success' },
  Trial: { text: 'Trial', tone: 'info' },
  'Grace period': { text: 'Grace period', tone: 'warning' },
  Expired: { text: 'Expired', tone: 'danger' },
  'Not licensed': { text: 'Not licensed', tone: 'neutral' },
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-[10rem] flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{children}</span>
    </div>
  )
}

export function LicenceManagementPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getLicensing(signal))
  const [tick, setTick] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const canManage = isServiceAdmin(useEntitlements())
  const refresh = () => {
    reload()
    setTick((t) => t + 1)
  }
  const licensed = data?.services.filter((s) => s.licensed) ?? []
  const full = licensed.filter((s) => s.purchased !== null && (s.percent ?? 0) >= 100)
  const sub = data?.subscription
  const subStatus = sub ? SUB_STATUS[sub.status] ?? { text: sub.status, tone: 'neutral' as const } : null

  return (
    <GovernancePage
      title="Licensing"
      description="Your RENORYS subscription, licence capacity and who consumes a licence. Licences are set by REN-IT; capacity is enforced when access is given."
      actions={<RefreshButton onClick={refresh} loading={loading} />}
      error={error}
      testId="licence-management"
    >
      <Panel title="Subscription" testId="subscription-overview">
        {!sub && <div className="p-4"><LoadingRows rows={2} /></div>}
        {sub && (
          <div className="flex flex-wrap gap-x-8 gap-y-3 px-4 py-3">
            <Fact label="Customer">{sub.customer}</Fact>
            <Fact label="Plan">{sub.plan}</Fact>
            <Fact label="Status">{subStatus && <ToneBadge tone={subStatus.tone}>{subStatus.text}</ToneBadge>}</Fact>
            <Fact label="Start">{formatWhen(sub.start, false)}</Fact>
            <Fact label="Renewal">{formatWhen(sub.renewal, false)}</Fact>
            <Fact label="Services included">{licensed.length} of {data?.services.length ?? 0}</Fact>
          </div>
        )}
        {sub?.error && <div className="px-4 pb-3"><ActionError message={sub.error} /></div>}
      </Panel>

      {full.map((s) => (
        <section key={s.id} role="alert" className="flex gap-3 rounded-lg border border-destructive/40 bg-destructive-muted/40 p-4"
                 data-testid={`capacity-reached-${s.id}`}>
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div className="flex flex-col gap-0.5 text-sm">
            <span className="font-semibold text-foreground">Capacity reached: {s.label}</span>
            <span className="text-muted-foreground">
              All {s.purchased} purchased licences are in use. Nobody else can be given {s.label} until a licence is
              freed (remove someone&apos;s access) or more licences are purchased. Contact REN-IT to increase capacity.
            </span>
          </div>
        </section>
      ))}

      <Panel title="Capacity monitoring" description="Licences used per service. Marks at 75 %, 85 % and 95 %; access stops at 100 %." testId="capacity-monitoring">
        {!data && <div className="p-4"><LoadingRows rows={3} /></div>}
        {data && licensed.length === 0 && <div className="p-4"><EmptyNote>No services are included in the subscription.</EmptyNote></div>}
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
          {licensed.map((s) => (
            <div key={s.id} className="flex flex-col gap-2 rounded-lg border border-border/70 p-3" data-testid={`capacity-${s.id}`}>
              <div className="flex items-center gap-2">
                <ServiceArt id={s.id} size={24} />
                <span className="flex-1 text-sm font-semibold">{s.label}</span>
                {!s.active && <ToneBadge tone="warning">Disabled for organisation</ToneBadge>}
                {s.active && s.percent !== null && s.percent >= 75 && (
                  <ToneBadge tone={capacityTone(s.percent)}>{s.percent >= 100 ? 'Capacity reached' : `${s.percent}% used`}</ToneBadge>
                )}
              </div>
              <CapacityBar consumed={s.consumed} purchased={s.purchased} label={`${s.label} licences used`} />
              <span className="text-xs text-muted-foreground">
                {s.available !== null ? `${s.available} available · ` : ''}{s.licensingModelLabel}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Service entitlements" description="What each service in your subscription includes.">
        <ul className="flex flex-col divide-y divide-border/70">
          {data?.services.map((s) => (
            <li key={s.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                  <ServiceArt id={s.id} size={24} />
                  <span className="flex-1 text-sm font-medium">{s.label}</span>
                  {s.licensed ? <ToneBadge tone="success">Included</ToneBadge> : <ToneBadge tone="neutral">Not included in subscription</ToneBadge>}
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="px-4 pb-3">
                  <Table head={['Module', 'Licences', 'State', 'Expires']} min={480}>
                    {s.entitlements.map((e) => (
                      <tr key={e.module}>
                        <td className={td}>{e.label}</td>
                        <td className={td}>{e.licensed ? (e.seats ?? 'Unlimited') : '—'}</td>
                        <td className={td}>{e.state}</td>
                        <td className={td}>{formatWhen(e.expires, false)}{e.graceDays ? ` (+${e.graceDays} days grace)` : ''}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Panel>

      <ConsumptionPanel tick={tick} onOpen={setOpen} />
      {data && <NotificationsPanel data={data} canManage={canManage && data.notifications.canManage} onSaved={reload} />}

      {open && <UserAccessPanel kind="user" id={open} canManage={canManage} onClose={() => setOpen(null)} onSaved={refresh} />}
    </GovernancePage>
  )
}

function ConsumptionPanel({ tick, onOpen }: { tick: number; onOpen: (userId: string) => void }) {
  const [q, setQ] = useState('')
  const [service, setService] = useState('')
  const [offset, setOffset] = useState(0)
  const [rows, setRows] = useState<{ items: ConsumptionRow[]; total: number; nextOffset: number | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setOffset(0), [q, service])
  useEffect(() => {
    const controller = new AbortController()
    const t = setTimeout(() => {
      getConsumption({ q, service, offset, limit: 25 }, controller.signal)
        .then((r) => {
          setRows(r)
          setError(null)
        })
        .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load licence consumption.")))
    }, 250)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [q, service, offset, tick])
  async function exportCsv() {
    try {
      await downloadCsv('/licensing/consumption/export', { q, service })
    } catch (e) {
      setError(errorText(e, "Couldn't export licence consumption."))
    }
  }
  return (
    <Panel
      title="Licence consumption"
      description="Each person counts once per service, however many roles or groups give them access."
      testId="licence-consumption"
      actions={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search licence consumption" className="h-8 w-52 pl-8" />
          </div>
          <Select value={service} onChange={setService} label="Service">
            <option value="">All services</option>
            {SERVICE_ORDER.map((sid) => <option key={sid} value={sid}>{SERVICE_SHORT[sid]}</option>)}
          </Select>
          <Button variant="outline" size="sm" onClick={exportCsv}><Download className="size-4" aria-hidden /> Export</Button>
        </>
      }
    >
      <ActionError message={error} />
      {!rows && !error && <div className="p-4"><LoadingRows rows={4} /></div>}
      {rows && rows.items.length === 0 && <div className="p-4"><EmptyNote>No licences are consumed.</EmptyNote></div>}
      {rows && rows.items.length > 0 && (
        <Table head={['Person', 'Service', 'Assignment', 'Licences']} min={640}>
          {rows.items.map((r) => (
            <tr key={`${r.userId}:${r.service}`} className="cursor-pointer hover:bg-muted/40" onClick={() => onOpen(r.userId)}>
              <td className={td}>
                <span className="flex flex-col">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-xs text-muted-foreground">{r.upn}</span>
                </span>
              </td>
              <td className={td}>{r.serviceLabel}</td>
              <td className={td}>
                {r.assignment === 'direct' ? 'Direct' : r.assignment === 'inherited' ? 'Through group' : 'Direct and through group'}
                {r.via.length > 0 && <span className="block text-xs text-muted-foreground">{r.via.join(', ')}</span>}
              </td>
              <td className={td}>{r.consumption}</td>
            </tr>
          ))}
        </Table>
      )}
      {rows && rows.total > 25 && (
        <div className="flex items-center justify-between border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
          <span>{offset + 1}–{Math.min(offset + 25, rows.total)} of {rows.total}</span>
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</Button>
            <Button variant="outline" size="sm" disabled={rows.nextOffset === null} onClick={() => setOffset(rows.nextOffset ?? offset)}>Next</Button>
          </span>
        </div>
      )}
    </Panel>
  )
}

function NotificationsPanel({ data, canManage, onSaved }: { data: LicensingResponse; canManage: boolean; onSaved: () => void }) {
  const n = data.notifications
  const initial = Object.fromEntries(n.thresholds.map((t) => [String(t.percent), t.customer]))
  const [draft, setDraft] = useState<Record<string, boolean>>(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const dirty = n.thresholds.some((t) => draft[String(t.percent)] !== t.customer)
  async function save() {
    setBusy(true)
    setFailure(null)
    setSaved(false)
    try {
      await setLicenceNotifications(draft)
      setSaved(true)
      onSaved()
    } catch (e) {
      setFailure(errorText(e, "Couldn't save licence notifications."))
    } finally {
      setBusy(false)
    }
  }
  const c = n.commercial
  return (
    <Panel
      title="Licence notifications"
      description="Who is told when licence use reaches each threshold. Each notification is sent once per threshold until use falls back."
      testId="licence-notifications"
    >
      <Table head={['Threshold', 'Notify Service Administrators', 'Notify REN-IT']} min={560}>
        {n.thresholds.map((t) => (
          <tr key={t.percent} data-testid={`threshold-${t.percent}`}>
            <td className={td}>
              <span className="flex flex-col">
                <span className="font-medium">{t.percent}%</span>
                <span className="text-xs text-muted-foreground">{t.label}</span>
              </span>
            </td>
            <td className={td}>
              <Switch
                checked={draft[String(t.percent)] ?? false}
                disabled={!canManage || busy}
                onCheckedChange={(on) => setDraft({ ...draft, [String(t.percent)]: on })}
                aria-label={`Notify Service Administrators at ${t.percent}%`}
                className="data-checked:bg-success"
                data-testid={`threshold-switch-${t.percent}`}
              />
            </td>
            <td className={td}>
              {t.commercial ? (
                <ToneBadge tone={c.enabled ? 'info' : 'neutral'}>{c.enabled ? 'Yes (controlled by REN-IT)' : 'Off (controlled by REN-IT)'}</ToneBadge>
              ) : (
                <span className="text-xs text-muted-foreground">No</span>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <div className="flex flex-col gap-1 border-t border-border/70 px-4 py-3 text-sm">
        <span>
          <span className="font-medium">Recipients: </span>
          <span className="text-muted-foreground">
            your Service Administrators ({n.customerRecipients}), in RENORYS and by email when email is on.
          </span>
        </span>
        <span>
          <span className="font-medium">REN-IT commercial team: </span>
          <span className="text-muted-foreground" data-testid="commercial-recipient">
            {c.configured ? `set by ${c.controlledBy}` : `configuration pending (${c.controlledBy})`} · read-only. REN-IT receives only your
            organisation name, the service, licences purchased and used, and the threshold reached.
          </span>
        </span>
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-border/70 px-4 py-3">
        {saved && !dirty && <span className="text-xs text-success">Saved</span>}
        <ActionError message={failure} />
        <Button variant="outline" size="sm" disabled={!dirty || busy} onClick={() => setDraft(initial)}>Cancel</Button>
        <Button size="sm" disabled={!canManage || !dirty || busy} onClick={save} data-testid="save-licence-notifications">
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </Panel>
  )
}
