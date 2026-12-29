'use client'

/**
 * Users & Access → one person or group: the Service Administrator switch, one
 * switch per service, the Workspace Governance role (User / Administrator),
 * access inherited through groups, and what the person can actually use.
 * Saving sends only what changed; the API enforces every rule (licences,
 * capacity, the last Service Administrator) and may ask for confirmation.
 */

import { useEffect, useMemo, useState } from 'react'
import { Info, ShieldCheck } from 'lucide-react'

import {
  SERVICE_ORDER,
  confirmationOf,
  getPrincipal,
  savePrincipal,
  type AccessChange,
  type PrincipalDetail,
  type ServiceId,
} from '@/lib/api/administration'
import { forgetEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { ToneBadge } from '@/components/shared/status'
import { ActionError, LoadingRows, errorText } from '@/components/shared/governance/kit-page'
import { AvailabilityNote, Initials, SERVICE_SHORT, STATUS_TEXT, ServiceArt } from '@/components/shared/administration/common'

type WsRole = 'user' | 'administrator'

interface Draft {
  serviceAdmin: boolean
  services: Record<ServiceId, boolean>
  workspaceRole: WsRole
}

function draftOf(d: PrincipalDetail): Draft {
  const services = Object.fromEntries(SERVICE_ORDER.map((id) => [id, d.services[id]?.on ?? false])) as Record<ServiceId, boolean>
  return { serviceAdmin: d.serviceAdmin, services, workspaceRole: d.services.workspace?.workspaceRole ?? 'user' }
}

function statusOf(d: PrincipalDetail): keyof typeof STATUS_TEXT {
  if (d.enabled === false) return 'disabled-account'
  const any = SERVICE_ORDER.some((id) => d.services[id]?.effective)
  if (any) return 'active'
  return d.serviceAdmin ? 'administration-only' : 'no-access'
}

export function UserAccessPanel({ kind, id, canManage, onClose, onSaved }: {
  kind: 'user' | 'group'
  id: string
  canManage: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [detail, setDetail] = useState<PrincipalDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ message: string; details: string[] } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getPrincipal(kind, id, controller.signal)
      .then((d) => {
        setDetail(d)
        setDraft(draftOf(d))
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(errorText(e, "Couldn't load this person's access."))
      })
    return () => controller.abort()
  }, [kind, id])

  const change = useMemo<AccessChange | null>(() => {
    if (!detail || !draft) return null
    const base = draftOf(detail)
    const services: Partial<Record<ServiceId, boolean>> = {}
    for (const sid of SERVICE_ORDER) if (draft.services[sid] !== base.services[sid]) services[sid] = draft.services[sid]
    const out: AccessChange = { services }
    if (kind === 'user' && draft.serviceAdmin !== base.serviceAdmin) out.serviceAdmin = draft.serviceAdmin
    if (draft.services.workspace && (services.workspace || draft.workspaceRole !== base.workspaceRole)) {
      // The API applies the role with the Workspace Governance switch, so a role change sends both.
      services.workspace = true
      out.workspaceRole = draft.workspaceRole
    }
    const changed = Object.keys(services).length > 0 || out.serviceAdmin !== undefined || out.workspaceRole !== undefined
    return changed ? out : null
  }, [detail, draft, kind])

  async function save(confirmed = false) {
    if (!change) return
    setBusy(true)
    setFailure(null)
    try {
      const next = await savePrincipal(kind, id, { ...change, confirm: confirmed })
      setDetail(next)
      setDraft(draftOf(next))
      setConfirm(null)
      forgetEntitlements()
      onSaved()
    } catch (e) {
      const ask = confirmationOf(e)
      if (ask) setConfirm(ask)
      else setFailure(errorText(e, "Couldn't save this person's access."))
    } finally {
      setBusy(false)
    }
  }

  const status = detail ? STATUS_TEXT[statusOf(detail)] : null
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl" data-testid="user-access-panel">
        <SheetHeader className="border-b">
          <div className="flex items-center gap-3">
            <Initials name={detail?.name ?? '?'} />
            <div className="flex min-w-0 flex-col">
              <SheetTitle className="truncate">{detail?.name ?? 'Loading…'}</SheetTitle>
              <SheetDescription className="truncate">
                {detail ? (detail.type === 'group'
                  ? `Group${detail.members != null ? ` · ${detail.members} members` : ''}`
                  : [detail.upn, detail.department, detail.jobTitle].filter(Boolean).join(' · ')) : ''}
              </SheetDescription>
            </div>
            {status && kind === 'user' && <ToneBadge tone={status.tone} className="ml-auto">{status.text}</ToneBadge>}
          </div>
        </SheetHeader>

        <div className="flex flex-col gap-4 p-4">
          <ActionError message={loadError} />
          {!detail && !loadError && <LoadingRows rows={6} />}
          {detail && draft && (
            <>
              {kind === 'user' && detail.deploymentAdmin && (
                <p className="flex gap-2 rounded-lg border border-governance/30 bg-governance-muted/40 p-3 text-xs text-foreground" data-testid="panel-deployment-admin">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-governance" aria-hidden />
                  <span>
                    <strong>Platform Administrator (deployment).</strong> Named in this deployment&apos;s administrator setting, so
                    they hold every permission in every licensed service, including Workspaces administration, whatever is
                    switched on below. That is set with the deployment, not here. To test as an ordinary administrator, use an
                    account that isn&apos;t named there.
                  </span>
                </p>
              )}
              {kind === 'user' && (
                <section aria-label="RENORYS administration" className="flex flex-col gap-2 rounded-lg border border-border/70 p-3">
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="size-5 shrink-0 text-governance" aria-hidden />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">Service Administrator</span>
                      <span className="text-xs text-muted-foreground">
                        Manages RENORYS services, users, access and licensing. Gives no access to Microsoft 365 content
                        and no access to the services themselves.
                      </span>
                    </div>
                    <Switch
                      checked={draft.serviceAdmin}
                      disabled={!canManage || busy}
                      onCheckedChange={(on) => setDraft({ ...draft, serviceAdmin: on })}
                      aria-label="Service Administrator"
                      className="data-checked:bg-success"
                      data-testid="switch-service-admin"
                    />
                  </div>
                </section>
              )}

              <section aria-label="Services" className="flex flex-col rounded-lg border border-border/70">
                <h3 className="border-b border-border/70 px-3 py-2 text-sm font-semibold">Services</h3>
                <ul className="flex flex-col divide-y divide-border/70">
                  {SERVICE_ORDER.map((sid) => {
                    const s = detail.services[sid]
                    if (!s) return null
                    const available = s.availability === 'available'
                    const on = draft.services[sid]
                    return (
                      <li key={sid} className="flex flex-col gap-2 px-3 py-3" data-testid={`panel-service-${sid}`}>
                        <div className="flex items-center gap-3">
                          <ServiceArt id={sid} size={24} />
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="text-sm font-medium">{s.label || SERVICE_SHORT[sid]}</span>
                            {s.direct.length > 0 && (
                              <span className="text-xs text-muted-foreground">{s.direct.map((r) => r.roleName).join(', ')}</span>
                            )}
                          </div>
                          <AvailabilityNote availability={s.availability} />
                          <Switch
                            checked={on}
                            // Switching off stays possible while the service is disabled (to tidy up access).
                            disabled={!canManage || busy || (!available && !on)}
                            onCheckedChange={(v) => setDraft({ ...draft, services: { ...draft.services, [sid]: v } })}
                            aria-label={`${s.label || SERVICE_SHORT[sid]} access`}
                            className="data-checked:bg-success"
                            data-testid={`switch-service-${sid}`}
                          />
                        </div>
                        {sid === 'workspace' && on && (
                          <div className="flex items-center gap-2 pl-9 text-sm">
                            <label htmlFor="ws-role" className="text-muted-foreground">Role</label>
                            <select
                              id="ws-role"
                              className="h-8 rounded-md border bg-background px-2 text-sm"
                              value={draft.workspaceRole}
                              disabled={!canManage || busy}
                              onChange={(e) => setDraft({ ...draft, workspaceRole: e.target.value as WsRole })}
                              data-testid="workspace-role"
                            >
                              <option value="user">User</option>
                              <option value="administrator">Administrator</option>
                            </select>
                          </div>
                        )}
                        {s.inheritedFrom.length > 0 && (
                          <p className="flex gap-1.5 pl-9 text-xs text-muted-foreground" data-testid={`inherited-${sid}`}>
                            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                            <span>
                              Inherited through {s.inheritedFrom.join(', ')}. To remove it, take the person out of
                              {s.inheritedFrom.length === 1 ? ' that group' : ' those groups'} in Microsoft Entra ID, or
                              switch the service off for the group here.
                            </span>
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>

              {detail.otherRoles.length > 0 && (
                <section aria-label="Other RENORYS roles" className="flex flex-col gap-1 text-sm">
                  <h3 className="font-semibold">Other RENORYS roles</h3>
                  <ul className="flex flex-col gap-0.5 text-muted-foreground">
                    {detail.otherRoles.map((r) => (
                      <li key={r.assignmentId}>{r.roleName} · {r.scope}{r.state !== 'active' ? ` · ${r.state}` : ''}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Specialist roles are managed under Advanced → Identity &amp; Roles.</p>
                </section>
              )}

              {kind === 'user' && detail.effective && (
                <section aria-label="Effective access" className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm" data-testid="effective-access">
                  <h3 className="font-semibold">Effective access</h3>
                  {detail.effective.modules.length === 0 ? (
                    <p className="text-muted-foreground">
                      No RENORYS services assigned.{draft.serviceAdmin ? ' Administration only.' : ''}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      Can use {SERVICE_ORDER.filter((sid) => detail.services[sid]?.effective).map((sid) => SERVICE_SHORT[sid]).join(', ')}.
                      {detail.effective.adminModules.length > 0 && ' Administers Workspaces.'}
                    </p>
                  )}
                  {detail.effective.noSeat.length > 0 && (
                    <p className="text-warning">No licence available for {detail.effective.noSeat.join(', ')}.</p>
                  )}
                  {detail.effective.unverified && <p className="text-warning">{detail.effective.unverified}</p>}
                  {!detail.effective.enforced && (
                    <p className="text-warning">Entitlement enforcement is off: everyone signed in can use every licensed service.</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    RENORYS access never grants permissions to SharePoint sites, Teams or other Microsoft 365 content.
                  </p>
                </section>
              )}
              <ActionError message={failure} />
            </>
          )}
        </div>

        <SheetFooter className="border-t sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canManage || !change || busy} onClick={() => save(false)} data-testid="save-access">
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
      {confirm && (
        <Dialog open onOpenChange={(open) => !open && setConfirm(null)}>
          <DialogContent className="sm:max-w-lg" data-testid="access-confirm-dialog">
            <DialogHeader>
              <DialogTitle>Confirm this change</DialogTitle>
              <DialogDescription>{confirm.message}</DialogDescription>
            </DialogHeader>
            {confirm.details.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {confirm.details.map((d) => <li key={d}>{d}</li>)}
              </ul>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button disabled={busy} onClick={() => save(true)} data-testid="access-confirm">Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Sheet>
  )
}
