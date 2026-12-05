'use client'

/**
 * Administration → Licensing & Entitlements (both themes).
 *
 * Tenant Licensing (read-only: REN-IT sets it in the deployment), Module
 * Entitlements and Group Assignments (Entra groups → modules, by object id),
 * Licensed Users (each person counted once per module; overlaps shown; CSV),
 * Roles & Permissions, and Entitlement Audit. The service enforces every rule
 * (`/entitlements/*`); this page only shows what it reports.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'

import { searchPrincipals } from '@/lib/api/client'
import type { DirectoryPrincipal } from '@/lib/api/types'
import {
  checkUserEntitlement,
  getActivationCheck,
  getReadiness,
  createAssignment,
  deleteAssignment,
  getEntitlementAudit,
  getLicensedUsers,
  getTenantLicence,
  listAssignments,
  reclaimSeats,
  refreshEntitlements,
  updateAssignment,
  updateEntitlementConfig,
  type EntitlementConfigInput,
  type Assignment,
  type AssignmentInput,
  type AssignmentRole,
  type LicensedUsers,
  type ModuleId,
  type TenantLicence,
  type UserCheck,
} from '@/lib/api/entitlements'
import { forgetEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  ActionError,
  EmptyNote,
  GovernancePage,
  InfoTip,
  LoadingRows,
  RefreshButton,
  errorText,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const MODULES: { id: ModuleId; label: string }[] = [
  { id: 'workspace', label: 'Workspace Governance' },
  { id: 'migration', label: 'Migration' },
  { id: 'archive', label: 'Archive & Restore' },
  { id: 'copilot', label: 'Copilot Governance' },
  { id: 'agents', label: 'Agent Governance' },
  { id: 'environments', label: 'Environment Governance' },
]
const label = (m: ModuleId) => MODULES.find((x) => x.id === m)?.label ?? m

const STATE_TONE: Record<string, Tone> = { active: 'success', grace: 'warning', expired: 'danger', unlicensed: 'neutral' }
const STATE_TEXT: Record<string, string> = { active: 'Licensed', grace: 'Grace period', expired: 'Expired', unlicensed: 'Not licensed' }

function Panel({ title, description, actions, children }: {
  title: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3 pb-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="flex flex-col border-t border-border/70">{children}</div>
    </section>
  )
}

function Table({ head, children, min = 640 }: { head: string[]; children: React.ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            {head.map((h) => (
              <th key={h} className="px-4 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border/50 [&>tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  )
}

const td = 'px-4 py-2 align-top'

/** The page on its own (kept for older links); Identity, Roles & Licensing embeds {@link LicensingSections}. */
export function LicensingPage(_: { navigate: Navigate }) {
  return (
    <GovernancePage
      title="Licensing & Entitlements"
      description="Which RENORYS modules your organisation has licensed, and which Entra ID groups may use each one."
      testId="licensing-page"
    >
      <LicensingSections />
    </GovernancePage>
  )
}

/**
 * Tenant licence, enforcement, seats, group entitlements, consumption and the
 * entitlement audit: Identity, Roles & Licensing → Licences & Consumption.
 */
export function LicensingSections({ extra }: { extra?: React.ReactNode }) {
  const licence = useLoad((s) => getTenantLicence(false, s))
  const assignments = useLoad((s) => listAssignments(s))
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    setActionError(null)
    try {
      await fn()
      forgetEntitlements()
      licence.reload()
      assignments.reload()
    } catch (cause) {
      setActionError(errorText(cause, "That change wasn't saved."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="licensing-sections">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => act(refreshEntitlements)}
                title="Clear cached group memberships so changes in Entra ID apply at once">
          <RefreshCw /> Refresh entitlements
        </Button>
        <RefreshButton onClick={() => { licence.reload(); assignments.reload() }} loading={licence.loading} />
      </div>
      {licence.error && <p className="text-sm text-destructive">{licence.error}</p>}
      <ActionError message={actionError} />
      <Tabs defaultValue="licence">
        <TabsList className="flex-wrap">
          <TabsTrigger value="licence">Tenant Licensing</TabsTrigger>
          {extra && <TabsTrigger value="consumption">Eligibility &amp; Seats</TabsTrigger>}
          <TabsTrigger value="modules">Module Entitlements</TabsTrigger>
          <TabsTrigger value="groups">Group Entitlements</TabsTrigger>
          <TabsTrigger value="users">Licensed Users</TabsTrigger>
          <TabsTrigger value="readiness">Module Readiness</TabsTrigger>
          <TabsTrigger value="roles">How Access Is Decided</TabsTrigger>
          <TabsTrigger value="audit">Entitlement Audit</TabsTrigger>
        </TabsList>
        <TabsContent value="licence" className="flex flex-col gap-4">
          <TenantLicensingTab licence={licence.data} loading={licence.loading} busy={busy}
                              onConfig={(body) => act(() => updateEntitlementConfig(body))}
                              onReclaim={() => act(reclaimSeats)} />
        </TabsContent>
        {extra && <TabsContent value="consumption" className="flex flex-col gap-4">{extra}</TabsContent>}
        <TabsContent value="modules">
          <ModulesTab licence={licence.data} assignments={assignments.data ?? []} />
        </TabsContent>
        <TabsContent value="groups">
          <GroupsTab licence={licence.data} assignments={assignments.data} loading={assignments.loading}
                     error={assignments.error} busy={busy} act={act} />
        </TabsContent>
        <TabsContent value="users">
          <UsersTab />
        </TabsContent>
        <TabsContent value="readiness">
          <ReadinessTab />
        </TabsContent>
        <TabsContent value="roles">
          <RolesTab />
        </TabsContent>
        <TabsContent value="audit">
          <AuditTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function TenantLicensingTab({ licence, loading, busy, onConfig, onReclaim }: {
  licence: TenantLicence | null
  loading: boolean
  busy: boolean
  onConfig: (body: EntitlementConfigInput) => void
  onReclaim: () => void
}) {
  const seatsEnforced = licence?.seatPolicy === 'enforce'
  const seatLimited = Boolean(licence?.modules.some((m) => m.seats != null))
  const [cache, setCache] = useState<string>('')
  const [check, setCheck] = useState<{ ready: boolean; problems: string[] } | null>(null)
  useEffect(() => setCache(licence ? String(licence.cacheSeconds) : ''), [licence])
  useEffect(() => {
    if (!licence || licence.enforced) return
    const controller = new AbortController()
    getActivationCheck(controller.signal).then(setCheck).catch(() => setCheck(null))
    return () => controller.abort()
  }, [licence])
  if (loading && !licence) return <LoadingRows rows={6} />
  if (!licence) return null
  return (
    <>
      {licence.breakGlass && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm" role="alert">
          <span className="font-semibold">Break-glass recovery is on.</span> Group assignments are not being enforced
          because RENORYS_ENTITLEMENTS_BREAK_GLASS is set in the deployment. The licence still applies: only licensed
          modules are available{seatsEnforced ? ', within the licensed seats' : ''}. Fix the assignments, then remove
          that setting.
        </p>
      )}
      <Panel title="Licence" description={licence.source}>
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 px-4 py-3 text-sm sm:grid-cols-2">
          <span>
            Type:{' '}
            {licence.origin === 'signed' && !licence.licenceError ? (
              <ToneBadge tone="success">Signed by REN-IT</ToneBadge>
            ) : licence.mode === 'development' ? (
              <ToneBadge tone="warning">Development licence — not for commercial use</ToneBadge>
            ) : (
              <ToneBadge tone="danger">No valid licence</ToneBadge>
            )}
          </span>
          {licence.licenceId && <span>Licence: {licence.licenceId}{licence.customer && ` · ${licence.customer}`}</span>}
          {licence.fingerprint && <span className="font-mono text-xs text-muted-foreground">Fingerprint {licence.fingerprint}</span>}
          {licence.licenceError && <span className="text-destructive sm:col-span-2">{licence.licenceError}</span>}
        </div>
      </Panel>
      <Panel title="Licensed modules" description="Seats and end dates come from the licence. Customer administrators allocate them to groups; they can't add modules or seats.">
        <Table head={['Module', 'Licence', 'Seats', 'Ends', 'Grace period']}>
          {licence.modules.map((m) => (
            <tr key={m.id} data-testid={`licence-${m.id}`}>
              <td className={td}>{m.label}</td>
              <td className={td}><ToneBadge tone={STATE_TONE[m.state]}>{STATE_TEXT[m.state]}</ToneBadge></td>
              <td className={td}>
                {m.seats != null && seatsEnforced ? `${m.held ?? 0} of ${m.seats} held`
                  : m.seats ?? (m.state === 'unlicensed' ? '—' : 'Unlimited')}
              </td>
              <td className={td}>{m.expires ?? (m.state === 'unlicensed' ? '—' : 'No end date')}</td>
              <td className={td}>{m.state === 'unlicensed' ? '—' : `${m.graceDays} days`}</td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel title="Enforcement"
             description="Off: everyone keeps every licensed module, as before. On: people see and can use only the modules their groups are assigned. Platform administrators always keep every licensed module, and deployment licensing administrators always keep this page.">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-1.5 text-sm">
            Enforce module entitlements
            <InfoTip label="About enforcement">
              Switch on once groups are assigned. The service refuses to switch it on with no assignments, so no one is
              locked out by accident. Every change is recorded in the Entitlement Audit.
            </InfoTip>
          </span>
          <Switch checked={licence.enforced} disabled={busy || (!licence.enforced && check?.ready === false)}
                  aria-label="Enforce module entitlements"
                  onCheckedChange={(on) => onConfig({ enforced: on })} data-testid="enforce-switch" />
        </div>
        {!licence.enforced && check && !check.ready && (
          <div className="border-t border-border/70 px-4 py-3 text-sm" data-testid="activation-problems">
            <p className="font-medium">Not ready to enforce:</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {check.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </div>
        )}
        {seatLimited && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm">
              Enforce seat limits
              <InfoTip label="About seat limits">
                Off: seats are counted on Licensed Users and going over is flagged, but no one loses access. On: each
                person holds a seat from the first time they use the module; when every seat is held, others are told
                no seat is free. Seats are released when someone is no longer entitled or their account is disabled.
                Platform administrators don&apos;t take seats.
              </InfoTip>
            </span>
            <span className="flex items-center gap-2">
              {seatsEnforced && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onReclaim} data-testid="reclaim-seats"
                        title="Release seats held by people no longer entitled, or whose account is disabled">
                  Reclaim seats
                </Button>
              )}
              <Switch checked={seatsEnforced} disabled={busy} aria-label="Enforce seat limits" data-testid="seat-switch"
                      onCheckedChange={(on) => onConfig({ seatPolicy: on ? 'enforce' : 'report' })} />
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3">
          <span className="flex items-center gap-1.5 text-sm">
            Membership cache (seconds)
            <InfoTip label="About the membership cache">
              How long a person&apos;s group memberships are reused before Microsoft 365 is asked again (0–3600). Someone
              removed from a group loses the module within this time, or at once after Refresh entitlements.
            </InfoTip>
          </span>
          <form className="flex items-center gap-2" onSubmit={(e) => {
            e.preventDefault()
            onConfig({ cacheSeconds: Number(cache) })
          }}>
            <Input className="h-8 w-24" type="number" min={0} max={3600} value={cache} aria-label="Membership cache in seconds"
                   onChange={(e) => setCache(e.target.value)} />
            <Button size="sm" variant="outline" type="submit" disabled={busy || cache === String(licence.cacheSeconds)}>Save</Button>
          </form>
        </div>
      </Panel>
    </>
  )
}

function ModulesTab({ licence, assignments }: { licence: TenantLicence | null; assignments: Assignment[] }) {
  if (!licence) return <LoadingRows rows={6} />
  return (
    <Panel title="Module entitlements" description="Each licensed module and the groups whose members may use it.">
      <Table head={['Module', 'Licence', 'User groups', 'Administrator groups']}>
        {licence.modules.map((m) => {
          const of = (role: AssignmentRole) =>
            assignments.filter((a) => a.role === role && a.modules.includes(m.id))
          const names = (list: Assignment[]) =>
            list.length ? list.map((a) => (
              <span key={a.id} className={a.enabled ? '' : 'text-muted-foreground line-through'}>{a.groupName}</span>
            )).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, ', ', el] : [el]), [])
              : <span className="text-muted-foreground">None</span>
          return (
            <tr key={m.id}>
              <td className={td}>{m.label}</td>
              <td className={td}><ToneBadge tone={STATE_TONE[m.state]}>{STATE_TEXT[m.state]}</ToneBadge></td>
              <td className={td}>{m.state === 'unlicensed' ? '—' : names(of('user'))}</td>
              <td className={td}>{m.state === 'unlicensed' ? '—' : names(of('administrator'))}</td>
            </tr>
          )
        })}
      </Table>
    </Panel>
  )
}

function GroupsTab({ licence, assignments, loading, error, busy, act }: {
  licence: TenantLicence | null
  assignments: Assignment[] | null
  loading: boolean
  error: string | null
  busy: boolean
  act: (fn: () => Promise<unknown>) => Promise<void>
}) {
  const [editing, setEditing] = useState<Assignment | 'new' | null>(null)
  const licensed = new Set(licence?.modules.filter((m) => m.state === 'active' || m.state === 'grace').map((m) => m.id))
  return (
    <Panel title="Group entitlements"
           description="Entra ID security groups and the modules their members may use (the Phase 1–6 model). Each is kept by the group's object id and is mapped to built-in roles with exactly the same access: User → the module's user role on their own resources; Module administrator → the module's administrator role, tenant-wide. Assign other roles under Role Assignments."
           actions={<Button size="sm" onClick={() => setEditing('new')} disabled={busy}><Plus /> Assign group</Button>}>
      {loading && !assignments && <LoadingRows rows={4} />}
      {error && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}
      {assignments && assignments.length === 0 && (
        <EmptyNote>No groups are assigned yet. Until entitlements are enforced, everyone keeps every licensed module.</EmptyNote>
      )}
      {assignments && assignments.length > 0 && (
        <Table head={['Group', 'Modules', 'Role', 'Status', 'Ends', 'Changed', '']} min={820}>
          {assignments.map((a) => (
            <tr key={a.id} data-testid={`assignment-${a.groupName}`}>
              <td className={td}>
                <span className="font-medium">{a.groupName}</span>
                <span className="block font-mono text-[11px] text-muted-foreground">{a.groupId}</span>
              </td>
              <td className={td}>{a.modules.length ? a.modules.map(label).join(', ') : '—'}</td>
              <td className={td}>
                {a.role === 'administrator' ? <ToneBadge tone="info">Module administrator</ToneBadge>
                  : a.role === 'licensing-administrator' ? <ToneBadge tone="governance">Licensing administrator</ToneBadge>
                  : 'User'}
              </td>
              <td className={td}><ToneBadge tone={a.enabled ? 'success' : 'neutral'}>{a.enabled ? 'Enabled' : 'Disabled'}</ToneBadge></td>
              <td className={td}>{a.expiresAt ? formatWhen(a.expiresAt, false) : '—'}</td>
              <td className={td}>{formatWhen(a.updatedAt)}<span className="block text-xs text-muted-foreground">{shortUpn(a.createdBy)}</span></td>
              <td className={`${td} text-right whitespace-nowrap`}>
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${a.groupName}`} onClick={() => setEditing(a)} disabled={busy}><Pencil /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Remove ${a.groupName}`} disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Remove ${a.groupName}'s assignment? Its members lose these modules unless another group grants them.`))
                            void act(() => deleteAssignment(a.id))
                        }}><Trash2 /></Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <AssignmentDialog
          initial={editing === 'new' ? null : editing}
          licensed={licensed}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            const id = editing === 'new' ? null : editing.id
            await act(() => (id ? updateAssignment(id, input) : createAssignment(input)))
            setEditing(null)
          }}
        />
      )}
    </Panel>
  )
}

function AssignmentDialog({ initial, licensed, onClose, onSave }: {
  initial: Assignment | null
  licensed: Set<ModuleId>
  onClose: () => void
  onSave: (input: AssignmentInput) => Promise<void>
}) {
  const [group, setGroup] = useState<{ id: string; name: string } | null>(
    initial ? { id: initial.groupId, name: initial.groupName } : null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DirectoryPrincipal[]>([])
  const [modules, setModules] = useState<Set<ModuleId>>(new Set(initial?.modules ?? []))
  const [role, setRole] = useState<AssignmentRole>(initial?.role ?? 'user')
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [expires, setExpires] = useState(initial?.expiresAt?.slice(0, 10) ?? '')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (initial || query.trim().length < 2) {
      setResults([])
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchPrincipals(query.trim(), controller.signal)
        .then((r) => setResults(r.filter((p) => p.kind === 'group' && p.groupType !== 'SharePoint')))
        .catch(() => setResults([]))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, initial])

  const licensingRole = role === 'licensing-administrator'
  const canSave = !!group && (licensingRole || modules.size > 0) && !saving
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit ${initial.groupName}` : 'Assign a group'}</DialogTitle>
          <DialogDescription>
            Members of the group, including members of nested groups, may use the modules you choose. A user assignment
            never makes anyone an administrator, and no assignment grants access to Microsoft 365 content.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {!initial && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor="licence-group">Entra ID group</label>
              {group ? (
                <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span>{group.name}<span className="block font-mono text-[11px] text-muted-foreground">{group.id}</span></span>
                  <Button size="sm" variant="ghost" onClick={() => setGroup(null)}>Change</Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
                    <Input id="licence-group" className="pl-8" placeholder="Type at least two letters of the group name"
                           value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
                  </div>
                  {results.length > 0 && (
                    <ul className="max-h-48 overflow-y-auto rounded-md border text-sm" role="listbox">
                      {results.map((r) => (
                        <li key={r.id}>
                          <button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted"
                                  onClick={() => setGroup({ id: r.id, name: r.displayName })}>
                            {r.displayName} <span className="text-xs text-muted-foreground">{r.groupType}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
          <fieldset className="flex flex-col gap-1.5" disabled={licensingRole}>
            <legend className="mb-1 text-sm font-medium">Modules</legend>
            {licensingRole && <p className="text-xs text-muted-foreground">A licensing administrator gets no modules from this assignment.</p>}
            {!licensingRole && MODULES.map((m) => {
              const allowed = licensed.has(m.id)
              return (
                <label key={m.id} className={`flex items-center gap-2 text-sm ${allowed ? '' : 'text-muted-foreground'}`}>
                  <Checkbox checked={modules.has(m.id)} disabled={!allowed}
                            onCheckedChange={(on) => setModules((s) => {
                              const next = new Set(s)
                              if (on) next.add(m.id)
                              else next.delete(m.id)
                              return next
                            })} />
                  {m.label}
                  {!allowed && <span className="text-xs">(not licensed — contact REN-IT)</span>}
                </label>
              )
            })}
          </fieldset>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">Role</legend>
            <RadioGroup value={role} onValueChange={(v) => setRole(v as AssignmentRole)} className="flex flex-col gap-2">
              <label className="flex items-start gap-2 text-sm">
                <RadioGroupItem value="user" className="mt-0.5" />
                <span>User<span className="block text-xs text-muted-foreground">Self-service in these modules.</span></span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <RadioGroupItem value="administrator" className="mt-0.5" />
                <span>Module administrator<span className="block text-xs text-muted-foreground">Administration of these modules only: not the rest of Administration, and not licensing.</span></span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <RadioGroupItem value="licensing-administrator" className="mt-0.5" />
                <span>Licensing administrator<span className="block text-xs text-muted-foreground">May allocate licensed modules to groups on this page. Only a licensing administrator named in the deployment can grant this.</span></span>
              </label>
            </RadioGroup>
          </fieldset>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={enabled} onCheckedChange={setEnabled} /> Enabled</label>
            <label className="flex items-center gap-2 text-sm">
              Ends
              <Input type="date" className="h-8 w-40" value={expires} onChange={(e) => setExpires(e.target.value)} />
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canSave} onClick={async () => {
            if (!group) return
            setSaving(true)
            await onSave({
              groupId: group.id, groupName: group.name,
              modules: licensingRole ? [] : MODULES.map((m) => m.id).filter((m) => modules.has(m)),
              role, enabled, expiresAt: expires ? new Date(`${expires}T23:59:59Z`).toISOString() : null,
            })
            setSaving(false)
          }}>{initial ? 'Save' : 'Assign'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function UsersTab() {
  const users = useLoad((s) => getLicensedUsers(s))
  const licence = useLoad((s) => getTenantLicence(false, s))
  const [filter, setFilter] = useState<ModuleId | 'all' | 'overlap'>('all')
  const [upn, setUpn] = useState('')
  const [check, setCheck] = useState<UserCheck | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)

  const rows = useMemo(() => (users.data?.users ?? []).filter((u) =>
    filter === 'all' ? true : filter === 'overlap' ? u.overlapping.length > 0 : u.modules.includes(filter)), [users.data, filter])

  function exportCsv(data: LicensedUsers) {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [['Name', 'Email', ...MODULES.map((m) => m.label), 'Administrator of'].map(esc).join(',')]
    for (const u of data.users) {
      lines.push([u.displayName, u.email ?? '', ...MODULES.map((m) => (u.via[m.id] ?? []).join(' / ')),
                  u.administratorOf.map(label).join(', ')].map(esc).join(','))
    }
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'renorys-licensed-users.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Consumption" description="Distinct people entitled to each module through an assignment. Someone in several assigned groups counts once.">
        {!users.data ? <LoadingRows rows={3} /> : (
          <Table head={['Module', 'People', 'Seats']}>
            {MODULES.map((m) => {
              const seats = licence.data?.modules.find((x) => x.id === m.id)?.seats ?? null
              const used = users.data!.consumed[m.id] ?? 0
              return (
                <tr key={m.id}>
                  <td className={td}>{m.label}</td>
                  <td className={td}>{used}{seats != null && used > seats && <ToneBadge tone="danger" className="ml-2">Over licence</ToneBadge>}</td>
                  <td className={td}>{seats ?? '—'}</td>
                </tr>
              )
            })}
          </Table>
        )}
        {users.data && users.data.incomplete.length > 0 && (
          <p className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
            Couldn&apos;t read every member of {users.data.incomplete.join(', ')}; their counts may be low.
          </p>
        )}
      </Panel>
      <Panel title="Check a person" description="What the service would allow this person now, and through which groups.">
        <form className="flex flex-wrap items-center gap-2 px-4 py-3" onSubmit={(e) => {
          e.preventDefault()
          setCheckError(null)
          checkUserEntitlement(upn).then(setCheck).catch((c) => { setCheck(null); setCheckError(errorText(c, "Couldn't check that person.")) })
        }}>
          <Input className="h-8 w-80" placeholder="name@organisation.com" value={upn} onChange={(e) => setUpn(e.target.value)} aria-label="User principal name" />
          <Button size="sm" variant="outline" type="submit" disabled={upn.trim().length < 3}>Check</Button>
        </form>
        {checkError && <p className="px-4 pb-3 text-sm text-destructive">{checkError}</p>}
        {check && (
          <div className="flex flex-col gap-1 px-4 pb-3 text-sm" data-testid="entitlement-check">
            {check.unverified && <p className="text-destructive">{check.unverified}</p>}
            {check.modules.length === 0 ? <p>No RENORYS modules.</p> : check.modules.map((m) => (
              <p key={m}>
                <span className="font-medium">{label(m)}</span>
                {check.adminModules.includes(m) && <ToneBadge tone="info" className="ml-2">Administrator</ToneBadge>}
                <span className="text-muted-foreground"> — {check.sources[m]?.join(', ') ?? (check.enforced ? '' : 'every licensed module while entitlements are not enforced')}</span>
              </p>
            ))}
          </div>
        )}
      </Panel>
      <Panel title="Licensed users"
             actions={
               <>
                 <select className="h-8 rounded-md border bg-background px-2 text-sm" value={filter} aria-label="Filter"
                         onChange={(e) => setFilter(e.target.value as typeof filter)}>
                   <option value="all">All modules</option>
                   {MODULES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                   <option value="overlap">Overlapping groups</option>
                 </select>
                 <Button size="sm" variant="outline" disabled={!users.data} onClick={() => users.data && exportCsv(users.data)}>
                   <Download /> Export CSV
                 </Button>
               </>
             }>
        {users.error && <p className="px-4 py-3 text-sm text-destructive">{users.error}</p>}
        {users.loading && !users.data && <LoadingRows rows={5} />}
        {users.data && rows.length === 0 && <EmptyNote>No one matches.</EmptyNote>}
        {rows.length > 0 && (
          <Table head={['Person', 'Modules', 'Through groups']} min={720}>
            {rows.map((u) => (
              <tr key={u.id}>
                <td className={td}>{u.displayName}<span className="block text-xs text-muted-foreground">{u.email}</span></td>
                <td className={td}>
                  {u.modules.map((m) => (
                    <span key={m} className="mr-1 inline-block">
                      <ToneBadge tone={u.administratorOf.includes(m) ? 'info' : 'neutral'}>{label(m)}</ToneBadge>
                    </span>
                  ))}
                </td>
                <td className={td}>
                  {u.modules.map((m) => (
                    <span key={m} className="block text-xs">
                      {label(m)}: {(u.via[m] ?? []).join(', ')}
                      {u.overlapping.includes(m) && <span className="text-muted-foreground"> (overlap, counted once)</span>}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  )
}

const READINESS_TONE: Record<string, Tone> = {
  Ready: 'success',
  'Ready (some prerequisites not verified)': 'info',
  'Configuration required': 'warning',
  'API permission required': 'warning',
  'Microsoft licence required': 'warning',
  'RENORYS licence required': 'neutral',
  'Not available from Microsoft': 'neutral',
  Operational: 'success',
  'Partially operational': 'warning',
  'Awaiting prerequisites': 'warning',
}

const PREREQ_TONE: Record<string, Tone> = {
  granted: 'success', present: 'success', configured: 'success',
  missing: 'danger', 'not found': 'danger', 'not configured': 'warning', 'not verified': 'neutral',
}

/**
 * What each capability needs beyond a RENORYS licence, checked where RENORYS can (the tenant's
 * subscriptions, the app's Graph permissions, this deployment's settings). What it can't check is
 * "not verified", never assumed. A module with one optional capability unavailable stays usable.
 */
function ReadinessTab() {
  // Refresh asks Microsoft again rather than reusing the ten-minute answer.
  const force = useRef(false)
  const ready = useLoad((s) => getReadiness(force.current, s))
  const data = ready.data
  return (
    <Panel
      title="Module readiness"
      description="A RENORYS licence doesn't bring the Microsoft licence, API permission or Azure service a capability needs. Each is shown separately; what RENORYS can't check is marked not verified."
      actions={
        <RefreshButton
          onClick={() => {
            force.current = true
            ready.reload()
          }}
          loading={ready.loading}
        />
      }
    >
      {ready.error && <p className="px-4 py-3 text-sm text-destructive">{ready.error}</p>}
      {ready.loading && !data && <div className="p-4"><LoadingRows rows={4} /></div>}
      {data?.microsoft.error && (
        <p className="px-4 py-2 text-xs text-muted-foreground" data-testid="readiness-microsoft-error">
          {data.microsoft.error} Microsoft licences and permissions are shown as not verified.
        </p>
      )}
      {data && (
        <div className="flex flex-col divide-y divide-border/60" data-testid="module-readiness">
          {data.modules.map((m) => (
            <details key={m.module} className="px-4 py-3" open={m.module === 'workspace'}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{m.label}</span>
                <StatusIndicator tone={READINESS_TONE[m.status] ?? 'neutral'}>{m.status}</StatusIndicator>
                <span className="text-xs text-muted-foreground">
                  RENORYS licence: {STATE_TEXT[m.licenceState] ?? m.licenceState}
                  {m.youMayUse != null && ` · you ${m.youMayUse ? 'may' : 'may not'} use it`}
                </span>
              </summary>
              <ul className="mt-2 flex flex-col gap-3">
                {m.capabilities.map((c) => (
                  <li key={c.key} className="flex flex-col gap-1 text-sm" data-testid="capability-readiness">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-foreground">{c.label}</span>
                      {c.optional && <span className="text-xs text-muted-foreground">(optional)</span>}
                      <StatusIndicator tone={READINESS_TONE[c.status] ?? 'neutral'}>{c.status}</StatusIndicator>
                    </div>
                    {c.why && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{c.why}</p>}
                    <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {c.microsoftLicence.required && (
                        <li>
                          Microsoft licence: {c.microsoftLicence.required} ·{' '}
                          <StatusIndicator tone={PREREQ_TONE[c.microsoftLicence.status] ?? 'neutral'}>
                            {c.microsoftLicence.status}
                          </StatusIndicator>
                        </li>
                      )}
                      {c.permissions.map((p) => (
                        <li key={p.anyOf.join('|')}>
                          Permission: {p.grantedAs ?? p.anyOf.join(' or ')} ·{' '}
                          <StatusIndicator tone={PREREQ_TONE[p.status] ?? 'neutral'}>{p.status}</StatusIndicator>
                        </li>
                      ))}
                      {c.infrastructure.map((i) => (
                        <li key={i.need}>
                          Infrastructure: {i.need} ·{' '}
                          <StatusIndicator tone={PREREQ_TONE[i.status] ?? 'neutral'}>{i.status}</StatusIndicator>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
    </Panel>
  )
}

function RolesTab() {
  return (
    <Panel title="How access is decided" description="Every layer must allow an operation, and the service checks each on every request. Roles never add modules or seats, never widen Microsoft 365 permissions, and never bypass approvals.">
      <Table head={['Layer', 'Decides', 'Set by']} min={640}>
        <tr><td className={td}>1. Commercial licence</td><td className={td}>Which modules, and how many seats, the organisation can use at all</td><td className={td}>REN-IT, as a signed licence installed in the deployment</td></tr>
        <tr><td className={td}>2. Account</td><td className={td}>Enabled in Microsoft Entra ID, and eligible (guests and service accounts only when the eligibility policy allows)</td><td className={td}>Microsoft Entra ID; RBAC or licensing administrators for the policy</td></tr>
        <tr><td className={td}>3. Role assignment</td><td className={td}>Which permissions a person holds, directly or through Entra ID groups (nested groups included), and for how long</td><td className={td}>RBAC and licensing administrators, under Role Assignments</td></tr>
        <tr><td className={td}>4. Module entitlement and seat</td><td className={td}>A role in a licensed module entitles the person to it; one seat per person per module, however many roles they hold</td><td className={td}>Derived from role assignments; seat policy on Tenant Licensing</td></tr>
        <tr><td className={td}>5. Resource scope</td><td className={td}>Where each permission applies: own resources, a division, a workspace, a migration project, an archive job, a storage account or an environment. Scopes are never merged across roles.</td><td className={td}>The scope chosen when the role is assigned</td></tr>
        <tr><td className={td}>6. Resource rules</td><td className={td}>Ownership, Microsoft 365 permissions, owner approval and approval routing</td><td className={td}>Microsoft 365 and each module&apos;s own workflow</td></tr>
      </Table>
    </Panel>
  )
}

function AuditTab() {
  const audit = useLoad((s) => getEntitlementAudit(s))
  return (
    <Panel title="Entitlement audit" description="Every change to assignments and enforcement, newest first."
           actions={<RefreshButton onClick={audit.reload} loading={audit.loading} />}>
      {audit.loading && !audit.data && <LoadingRows rows={4} />}
      {audit.error && <p className="px-4 py-3 text-sm text-destructive">{audit.error}</p>}
      {audit.data && audit.data.length === 0 && <EmptyNote>No changes yet.</EmptyNote>}
      {audit.data && audit.data.length > 0 && (
        <Table head={['When', 'Who', 'What', 'Detail']} min={720}>
          {audit.data.map((e) => (
            <tr key={e.id}>
              <td className={`${td} whitespace-nowrap`}>{formatWhen(e.occurredAt)}</td>
              <td className={td}>{shortUpn(e.actor)}</td>
              <td className={td}>{e.action}</td>
              <td className={td}>{e.detail}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}
