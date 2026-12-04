'use client'

/**
 * Administration → Identity, Roles & Licensing (both themes).
 *
 * Overview, Users (the Entra directory, paged on the server), Groups, Roles
 * (built-in and custom), Role Assignments, Licences & Consumption (the
 * Phase 1–6 licensing page, embedded), Effective Permissions and Audit
 * History. What a person may change follows their authority as the service
 * reports it; the service checks every change again.
 */

import { useEffect, useMemo, useState } from 'react'
import { Copy, Download, Pencil, Plus, Power, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react'

import {
  cloneRole,
  createRole,
  decideAssignment,
  deleteRole,
  exportUsers,
  getCatalogue,
  getConsumption,
  getDepartments,
  getIdentityAudit,
  getOverview,
  getRole,
  getUser,
  listGroups,
  listRoleAssignments,
  listRoles,
  listUsers,
  reassignRole,
  removeAssignment,
  setEligibility,
  setRoleEnabled,
  syncDirectory,
  updateRole,
  type Catalogue,
  type DirectoryUserRow,
  type GroupRow,
  type Overview,
  type Role,
  type RoleAssignment,
  type UserFilters,
} from '@/lib/api/identity'
import { forgetEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { LicensingSections } from '@/components/shared/governance/licensing-page'
import {
  AccountBadge,
  AssignDialog,
  ExplainPanel,
  GrantsTable,
  GroupSheet,
  MODULE_LABEL,
  Panel,
  RoleEditor,
  STATE_TEXT,
  STATE_TONE,
  Select,
  Table,
  UserSheet,
  td,
  type ChosenPrincipal,
} from '@/components/shared/governance/identity-parts'
import {
  ActionError,
  EmptyNote,
  Figure,
  GovernancePage,
  InfoTip,
  LoadingRows,
  RefreshButton,
  errorText,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const MODULES = ['workspace', 'migration', 'archive', 'copilot', 'agents', 'environments'] as const

interface Shared {
  catalogue: Catalogue | null
  roles: Role[]
  overview: Overview | null
  /** May assign roles (root, deployment or delegated authority). */
  canAssign: boolean
  /** May create and change custom roles. */
  canManageRoles: boolean
  assign: (initial?: { principals?: ChosenPrincipal[]; roleId?: string }) => void
  changed: () => void
  notify: (m: string) => void
  fail: (m: string) => void
}

export function IdentityPage(_: { navigate: Navigate }) {
  const overview = useLoad((s) => getOverview(s))
  const roles = useLoad((s) => listRoles(s))
  const catalogue = useLoad((s) => getCatalogue(s))
  const [tick, setTick] = useState(0)
  const [assigning, setAssigning] = useState<{ principals?: ChosenPrincipal[]; roleId?: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const authority = overview.data?.you.authority ?? null
  const shared: Shared = {
    catalogue: catalogue.data,
    roles: roles.data ?? [],
    overview: overview.data,
    canAssign: authority !== null,
    canManageRoles: authority === 'root' || authority === 'deployment' || !!overview.data?.you.manageRoles,
    assign: (initial) => setAssigning(initial ?? {}),
    changed: () => {
      forgetEntitlements()
      overview.reload()
      roles.reload()
      setTick((t) => t + 1)
    },
    notify: (m) => { setError(null); setNotice(m) },
    fail: (m) => { setNotice(null); setError(m) },
  }

  return (
    <GovernancePage
      title="Identity, Roles & Licensing"
      description="Who in your organisation may use RENORYS, with which roles and where — within the modules and seats your licence includes."
      actions={
        <>
          {shared.canAssign && (
            <Button size="sm" onClick={() => shared.assign()} data-testid="assign-role"><UserPlus /> Assign role</Button>
          )}
          <RefreshButton onClick={shared.changed} loading={overview.loading} />
        </>
      }
      error={overview.error}
      testId="identity-page"
    >
      {notice && <p role="status" className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm">{notice}</p>}
      <ActionError message={error} />
      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap group-data-horizontal/tabs:h-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="assignments">Role Assignments</TabsTrigger>
          <TabsTrigger value="licences">Licences &amp; Consumption</TabsTrigger>
          <TabsTrigger value="effective">Effective Permissions</TabsTrigger>
          <TabsTrigger value="audit">Audit History</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="flex flex-col gap-4"><OverviewTab s={shared} /></TabsContent>
        <TabsContent value="users"><UsersTab s={shared} tick={tick} /></TabsContent>
        <TabsContent value="groups"><GroupsTab s={shared} tick={tick} /></TabsContent>
        <TabsContent value="roles"><RolesTab s={shared} loading={roles.loading} /></TabsContent>
        <TabsContent value="assignments"><AssignmentsTab s={shared} tick={tick} /></TabsContent>
        <TabsContent value="licences"><LicensingSections extra={<ConsumptionPanel tick={tick} />} /></TabsContent>
        <TabsContent value="effective"><EffectiveTab s={shared} /></TabsContent>
        <TabsContent value="audit"><AuditTab tick={tick} /></TabsContent>
      </Tabs>
      {assigning && (
        <AssignDialog roles={shared.roles} catalogue={shared.catalogue} initial={assigning}
                      onClose={() => setAssigning(null)}
                      onDone={(m) => { setAssigning(null); shared.notify(m); shared.changed() }} />
      )}
    </GovernancePage>
  )
}

// --------------------------------------------------------------------------- overview

/** Requested by the person looking: a second administrator must decide it (the service refuses self-approval). */
function mine(s: Shared, a: RoleAssignment): boolean {
  return !!s.overview && a.createdBy.toLowerCase() === s.overview.you.upn.toLowerCase()
}

const AUTHORITY_TEXT: Record<string, string> = {
  root: 'Platform administrator (named in the deployment): may assign every role tenant-wide.',
  deployment: 'Licensing administrator named in the deployment: may assign every role tenant-wide.',
  delegated: 'Delegated RBAC administrator: may assign roles within your scopes; high-privilege assignments need a second administrator.',
}

function OverviewTab({ s }: { s: Shared }) {
  const o = s.overview
  const [busy, setBusy] = useState(false)
  if (!o) return <LoadingRows rows={6} />
  const d = o.directory
  async function decide(a: RoleAssignment, approve: boolean) {
    const note = approve ? undefined : window.prompt(`Reject ${a.roleName} for ${a.principalName}? Say why:`) ?? undefined
    if (!approve && !note) return
    setBusy(true)
    try {
      await decideAssignment(a.id, approve, note)
      s.notify(`${a.roleName} for ${a.principalName} ${approve ? 'approved' : 'rejected'}.`)
      s.changed()
    } catch (c) {
      s.fail(errorText(c, "That decision wasn't saved."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="identity-figures">
        <Figure label="People in the directory" value={d.users} hint={`${d.users - d.disabled} enabled`} />
        <Figure label="Disabled accounts" value={d.disabled} tip="Disabled accounts hold no roles and take no seats." />
        <Figure label="Guests" value={d.guests} />
        <Figure label="Service accounts" value={d.service} />
        <Figure label="Security groups" value={d.groups} />
        <Figure label="Awaiting approval" value={o.pending.length} tone={o.pending.length ? 'warning' : undefined} />
      </div>
      <Panel title="Your authority" description={o.you.authority ? AUTHORITY_TEXT[o.you.authority] : 'Read-only: you may view identities, roles and licensing, but not change them.'}>
        <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 py-3 text-sm">
          <span>Scopes: {o.you.scopes.length ? o.you.scopes.join(', ') : '—'}</span>
          <span>Custom roles: {o.you.manageRoles || o.you.authority === 'root' || o.you.authority === 'deployment' ? 'may manage' : 'view only'}</span>
          <span>Roles: {o.roles.builtin} built-in · {o.roles.custom} custom{o.roles.disabled ? ` · ${o.roles.disabled} disabled` : ''}</span>
          <span>Assignments: {o.assignments.users} to users · {o.assignments.groups} to groups</span>
          <span>Enforcement: {o.enforced ? 'on' : 'off (everyone keeps every licensed module as a user)'}{o.breakGlass ? ' · break-glass recovery on' : ''}</span>
        </div>
      </Panel>
      {o.pending.length > 0 && (
        <Panel title="Awaiting approval" description="High-privilege assignments requested by delegated administrators. Someone other than the requester and the person concerned must decide." testId="pending-approvals">
          <Table head={['Role', 'For', 'Scope', 'Requested by', 'Justification', '']} min={820}>
            {o.pending.map((a) => (
              <tr key={a.id}>
                <td className={td}>{a.roleName}</td>
                <td className={td}>{a.principalType === 'group' ? 'Group ' : ''}{a.principalName}</td>
                <td className={td}>{a.scopeLabel}</td>
                <td className={td}>{shortUpn(a.createdBy)}<span className="block text-xs text-muted-foreground">{formatWhen(a.createdAt)}</span></td>
                <td className={td}>{a.justification}</td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  {s.canAssign && !mine(s, a) && (
                    <>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(a, false)}>Reject</Button>{' '}
                      <Button size="sm" disabled={busy} onClick={() => decide(a, true)}>Approve</Button>
                    </>
                  )}
                  {mine(s, a) && <span className="text-xs text-muted-foreground">Waiting for another administrator</span>}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
      <Panel title="Licensed modules" description="Eligible people (holding a role in the module) beside seats held. Each person counts once per module however many roles they hold.">
        <Table head={['Module', 'Licence', 'Eligible', 'Seats']} min={560}>
          {o.modules.map((m) => (
            <tr key={m.id}>
              <td className={td}>{m.label}</td>
              <td className={td}><ToneBadge tone={m.state === 'active' ? 'success' : m.state === 'grace' ? 'warning' : m.state === 'expired' ? 'danger' : 'neutral'}>{m.state === 'unlicensed' ? 'Not licensed' : m.state}</ToneBadge></td>
              <td className={td}>{m.state === 'unlicensed' ? '—' : m.eligible}</td>
              <td className={td}>{m.seats == null ? (m.state === 'unlicensed' ? '—' : 'Unlimited') : `${m.held ?? 0} held of ${m.seats}`}</td>
            </tr>
          ))}
        </Table>
      </Panel>
      <EligibilityPanel s={s} />
      <Panel title="Migration from group entitlements" description="Phase 1–6 group entitlements were mapped to built-in roles with exactly the same access. Groups, modules, end dates, seats and audit history were kept.">
        <div className="flex flex-col gap-2 px-4 py-3 text-sm" data-testid="migration-report">
          <p>{o.migration.migrated} group entitlement(s) mapped.{o.migration.review.length === 0 && ' Nothing needs review.'}</p>
          {o.migration.review.map((r) => (
            <p key={r.legacyId} className="text-destructive">Needs review — {r.group}: {r.reason}</p>
          ))}
          {o.migration.notes.map((n) => (
            <p key={n.legacyId} className="text-muted-foreground">{n.group}: {n.note}</p>
          ))}
        </div>
      </Panel>
      <DirectoryPanel s={s} />
    </>
  )
}

function EligibilityPanel({ s }: { s: Shared }) {
  const o = s.overview!
  const editable = o.you.authority === 'root' || o.you.authority === 'deployment'
  const [busy, setBusy] = useState(false)
  async function set(body: { allowGuests?: boolean; allowServiceAccounts?: boolean }) {
    setBusy(true)
    try {
      await setEligibility(body)
      s.changed()
    } catch (c) {
      s.fail(errorText(c, "The eligibility policy wasn't changed."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Eligibility policy" description="Which kinds of account may hold RENORYS roles. Disabled accounts never may.">
      <div className="flex flex-wrap gap-6 px-4 py-3 text-sm">
        <label className="flex items-center gap-2">
          <Switch checked={o.eligibility.allowGuests} disabled={!editable || busy} aria-label="Allow guest accounts"
                  onCheckedChange={(v) => set({ allowGuests: v })} /> Guest accounts
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={o.eligibility.allowServiceAccounts} disabled={!editable || busy} aria-label="Allow service accounts"
                  onCheckedChange={(v) => set({ allowServiceAccounts: v })} /> Service accounts
          <InfoTip label="About service accounts">
            Accounts whose employee type is “Service”, or whose name starts with svc-, sa- or similar. Check the Users list before allowing them.
          </InfoTip>
        </label>
        {!editable && <span className="text-xs text-muted-foreground">Only administrators named in the deployment change this.</span>}
      </div>
    </Panel>
  )
}

function DirectoryPanel({ s }: { s: Shared }) {
  const last = s.overview!.directory.lastSync
  const [busy, setBusy] = useState(false)
  return (
    <Panel title="Directory" description="Users and security groups are read from Microsoft Entra ID (User.Read.All and Group.Read.All, already granted). Nothing is written back."
           actions={s.canAssign && (
             <Button size="sm" variant="outline" disabled={busy} data-testid="sync-directory" onClick={async () => {
               setBusy(true)
               try {
                 await syncDirectory()
                 s.notify('Directory refresh started. Figures update when it finishes.')
                 setTimeout(s.changed, 2500)
               } catch (c) {
                 s.fail(errorText(c, "The directory refresh didn't start."))
               } finally {
                 setBusy(false)
               }
             }}><RefreshCw /> Refresh directory</Button>
           )}>
      <p className="px-4 py-3 text-sm">
        {!last ? 'Not refreshed yet.'
          : last.status === 'running' ? 'Refreshing now…'
          : last.status === 'failed' ? <span className="text-destructive">Last refresh failed: {last.error}</span>
          : `Last refreshed ${formatWhen(last.finishedAt)} by ${shortUpn(last.actor)} from ${last.source === 'demo' ? 'the demo directory' : 'Microsoft Graph'}: ${last.users} users, ${last.groups} groups.`}
      </p>
    </Panel>
  )
}

// --------------------------------------------------------------------------- users

function UsersTab({ s, tick }: { s: Shared; tick: number }) {
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState<UserFilters>({})
  const [rows, setRows] = useState<DirectoryUserRow[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Map<string, DirectoryUserRow>>(new Map())
  const [open, setOpen] = useState<string | null>(null)
  const departments = useLoad((sig) => getDepartments(sig))
  const f = useMemo(() => ({ ...filters, q: q.trim() || undefined }), [filters, q])

  useEffect(() => {
    const c = new AbortController()
    const t = setTimeout(() => {
      setLoading(true)
      listUsers(f, null, 25, c.signal).then((p) => {
        setRows(p.items)
        setTotal(p.total)
        setCursor(p.nextCursor)
        setError(null)
      }).catch((e) => !c.signal.aborted && setError(errorText(e, "Couldn't read the directory."))).finally(() => setLoading(false))
    }, 250)
    return () => { clearTimeout(t); c.abort() }
  }, [f, tick])

  function more() {
    if (!cursor) return
    setLoading(true)
    listUsers(f, cursor, 25).then((p) => {
      setRows((r) => [...r, ...p.items])
      setCursor(p.nextCursor)
    }).catch((e) => setError(errorText(e, "Couldn't read more."))).finally(() => setLoading(false))
  }

  const set = (k: keyof UserFilters, v: string | boolean) =>
    setFilters((x) => ({ ...x, [k]: v === '' || v === false ? undefined : v }))
  const toggle = (u: DirectoryUserRow, on: boolean) => setSelected((m) => {
    const next = new Map(m)
    if (on) next.set(u.id, u)
    else next.delete(u.id)
    return next
  })
  return (
    <Panel title="Users" description="People in your Microsoft Entra ID directory. Search and filters run on the server; identities are matched by object id."
           actions={
             <>
               {s.canAssign && (
                 <Button size="sm" disabled={selected.size === 0} data-testid="bulk-assign" onClick={() => s.assign({
                   principals: [...selected.values()].filter((u) => u.enabled !== false)
                     .map((u) => ({ type: 'user', id: u.id, name: u.displayName, detail: u.upn })),
                 })}><UserPlus /> Assign role{selected.size ? ` (${selected.size})` : ''}</Button>
               )}
               <Button size="sm" variant="outline" onClick={() => exportUsers(f).catch((e) => s.fail(errorText(e, "The export failed.")))}>
                 <Download /> Export
               </Button>
             </>
           }
           testId="identity-users">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input className="h-8 w-64 pl-8" placeholder="Name, UPN or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        </div>
        <Select value={filters.department ?? ''} onChange={(v) => set('department', v)} label="Department">
          <option value="">All departments</option>
          {(departments.data ?? []).map((d) => <option key={d} value={d}>{d}</option>)}
        </Select>
        <Select value={filters.status ?? ''} onChange={(v) => set('status', v)} label="Status">
          <option value="">Enabled and disabled</option>
          <option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option>
        </Select>
        <Select value={filters.accountType ?? ''} onChange={(v) => set('accountType', v)} label="Account type">
          <option value="">All account types</option>
          <option value="member">Members</option>
          <option value="guest">Guests</option>
          <option value="service">Service accounts</option>
        </Select>
        <Select value={filters.role ?? ''} onChange={(v) => set('role', v)} label="Role">
          <option value="">Any role</option>
          {s.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <Select value={filters.module ?? ''} onChange={(v) => set('module', v)} label="Module">
          <option value="">Any module</option>
          {MODULES.map((m) => <option key={m} value={m}>{MODULE_LABEL[m]}</option>)}
        </Select>
        <label className="flex items-center gap-1.5 text-sm">
          <Checkbox checked={!!filters.noRole} onCheckedChange={(v) => set('noRole', !!v)} /> No role
        </label>
      </div>
      {error && <p className="px-4 pb-3 text-sm text-destructive">{error}</p>}
      {loading && rows.length === 0 && <LoadingRows rows={6} />}
      {!loading && rows.length === 0 && !error && <EmptyNote>No one matches.</EmptyNote>}
      {rows.length > 0 && (
        <Table min={1280} head={[
          <Checkbox key="all" aria-label="Select all shown" checked={rows.length > 0 && rows.every((u) => selected.has(u.id))}
                    onCheckedChange={(v) => rows.forEach((u) => toggle(u, !!v))} />,
          'Name', 'Department', 'Job title', 'Account', 'Assigned roles', 'Inherited roles', 'Licensed modules', 'Consumption', 'Last synced',
        ]}>
          {rows.map((u) => (
            <tr key={u.id} data-testid={`user-row-${u.upn}`} className={u.enabled === false ? 'text-muted-foreground' : ''}>
              <td className={td}><Checkbox aria-label={`Select ${u.displayName}`} checked={selected.has(u.id)} onCheckedChange={(v) => toggle(u, !!v)} /></td>
              <td className={td}>
                <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setOpen(u.id)}>{u.displayName}</button>
                <span className="block text-xs text-muted-foreground">{u.upn}</span>
                {u.mail && u.mail !== u.upn && <span className="block text-xs text-muted-foreground">{u.mail}</span>}
              </td>
              <td className={td}>{u.department ?? '—'}</td>
              <td className={td}>{u.jobTitle ?? '—'}</td>
              <td className={td}><span className="flex flex-wrap gap-1"><AccountBadge type={u.accountType} />{u.enabled === false && <ToneBadge tone="danger">Disabled</ToneBadge>}</span></td>
              <td className={td}>{u.directRoles.length ? u.directRoles.map((r) => <span key={r.assignmentId} className="block text-xs">{r.roleName} <span className="text-muted-foreground">({r.scope})</span></span>) : '—'}</td>
              <td className={td}>{u.inheritedRoles.length ? u.inheritedRoles.map((r) => <span key={r.assignmentId} className="block text-xs">{r.roleName} <span className="text-muted-foreground">via {r.viaGroupName}</span></span>) : '—'}</td>
              <td className={td}>{u.modules.length ? u.modules.map((m) => MODULE_LABEL[m]).join(', ') : '—'}</td>
              <td className={td}>{Object.values(u.consumption).includes('seat-held') ? 'Seat held' : u.enabled === false ? 'Not counted' : u.modules.length ? 'Eligible' : '—'}</td>
              <td className={`${td} whitespace-nowrap text-xs`}>{formatWhen(u.lastSynced)}</td>
            </tr>
          ))}
        </Table>
      )}
      <div className="flex items-center justify-between px-4 py-2 text-xs text-muted-foreground">
        <span>Showing {rows.length}{total != null ? ` of ${total}` : ''}</span>
        {cursor && <Button size="sm" variant="outline" disabled={loading} onClick={more}>Show more</Button>}
      </div>
      {open && (
        <UserSheet userId={open} catalogue={s.catalogue} canAssign={s.canAssign} onClose={() => setOpen(null)}
                   onAssign={(p) => { setOpen(null); s.assign({ principals: [p] }) }} onChanged={s.changed} />
      )}
    </Panel>
  )
}

// --------------------------------------------------------------------------- groups

function GroupsTab({ s, tick }: { s: Shared; tick: number }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<GroupRow[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [onlyAssigned, setOnlyAssigned] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    const t = setTimeout(() => {
      setLoading(true)
      listGroups(q.trim(), null, 50, c.signal).then((p) => { setRows(p.items); setCursor(p.nextCursor); setTotal(p.total); setError(null) })
        .catch((e) => !c.signal.aborted && setError(errorText(e, "Couldn't read groups."))).finally(() => setLoading(false))
    }, 250)
    return () => { clearTimeout(t); c.abort() }
  }, [q, tick])
  const shown = onlyAssigned ? rows.filter((g) => g.roles.length) : rows
  return (
    <Panel title="Groups" description="Entra ID security groups, reused as they are. Members of nested groups inherit the group's roles. RENORYS never creates or changes groups." testId="identity-groups">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input className="h-8 w-64 pl-8" placeholder="Group name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search groups" />
        </div>
        <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={onlyAssigned} onCheckedChange={(v) => setOnlyAssigned(!!v)} /> Only groups with roles</label>
      </div>
      {error && <p className="px-4 pb-3 text-sm text-destructive">{error}</p>}
      {loading && rows.length === 0 && <LoadingRows rows={5} />}
      {!loading && shown.length === 0 && <EmptyNote>No groups match.</EmptyNote>}
      {shown.length > 0 && (
        <Table head={['Group', 'Type', 'Members', 'Roles', '']} min={820}>
          {shown.map((g) => (
            <tr key={g.id} data-testid={`group-row-${g.displayName}`}>
              <td className={td}>
                <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setOpen(g.id)}>{g.displayName}</button>
                <span className="block font-mono text-[11px] text-muted-foreground">{g.id}</span>
              </td>
              <td className={td}>{g.groupType}{g.onPremises && <span className="block text-xs text-muted-foreground">Synced from on-premises</span>}</td>
              <td className={td}>{g.members ?? '—'}{g.incomplete && <span className="block text-xs text-muted-foreground">partial</span>}</td>
              <td className={td}>{g.roles.length ? g.roles.map((a) => (
                <span key={a.id} className="block text-xs">{a.roleName} <span className="text-muted-foreground">({a.scopeLabel}{a.state !== 'active' ? `, ${STATE_TEXT[a.state].toLowerCase()}` : ''})</span></span>
              )) : '—'}</td>
              <td className={`${td} text-right`}>
                {s.canAssign && g.securityEnabled && (
                  <Button size="sm" variant="outline" onClick={() => s.assign({ principals: [{ type: 'group', id: g.id, name: g.displayName }] })}>Assign role</Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <div className="flex items-center justify-between px-4 py-2 text-xs text-muted-foreground">
        <span>Showing {rows.length}{total != null ? ` of ${total}` : ''}</span>
        {cursor && <Button size="sm" variant="outline" onClick={() => listGroups(q.trim(), cursor, 50).then((p) => { setRows((r) => [...r, ...p.items]); setCursor(p.nextCursor) })}>Show more</Button>}
      </div>
      {open && (
        <GroupSheet groupId={open} canAssign={s.canAssign} onClose={() => setOpen(null)}
                    onAssign={(p) => { setOpen(null); s.assign({ principals: [p] }) }} onChanged={s.changed} />
      )}
    </Panel>
  )
}

// --------------------------------------------------------------------------- roles

function RolesTab({ s, loading }: { s: Shared; loading: boolean }) {
  const [editing, setEditing] = useState<Role | 'new' | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const byCategory = useMemo(() => {
    const m = new Map<string, Role[]>()
    for (const r of s.roles) m.set(r.builtin ? r.category : 'Custom roles', [...(m.get(r.builtin ? r.category : 'Custom roles') ?? []), r])
    return [...m.entries()]
  }, [s.roles])
  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await fn()
      s.notify(done)
      s.changed()
    } catch (c) {
      s.fail(errorText(c, "That change wasn't saved."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-4" data-testid="identity-roles">
      <Panel title="Roles" description={`Built-in roles are defined by REN-IT (version ${s.catalogue?.builtinVersion ?? '…'}) and can't be changed; clone one to make a custom role.`}
             actions={s.canManageRoles && <Button size="sm" onClick={() => setEditing('new')} disabled={!s.catalogue}><Plus /> New custom role</Button>}>
        {loading && !s.roles.length && <LoadingRows rows={6} />}
        {byCategory.map(([cat, roles]) => (
          <div key={cat}>
            <p className="bg-muted/40 px-4 py-1.5 text-xs font-semibold">{cat}</p>
            <Table head={['Role', 'Modules', 'Scopes', 'Assigned', '']} min={900}>
              {roles.map((r) => (
                <tr key={r.id} data-testid={`role-row-${r.id}`}>
                  <td className={td}>
                    <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setViewing(r.id)}>{r.name}</button>
                    <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
                      {r.builtin ? <ToneBadge tone="neutral">Built-in</ToneBadge> : <ToneBadge tone="info">Custom v{r.version}</ToneBadge>}
                      {r.privileged && <ToneBadge tone="warning">Privileged</ToneBadge>}
                      {r.platformOnly && <ToneBadge tone="governance">No seat</ToneBadge>}
                      {r.status === 'disabled' && <ToneBadge tone="danger">Disabled</ToneBadge>}
                    </span>
                    <span className="block text-xs text-muted-foreground">{r.description}</span>
                  </td>
                  <td className={td}>{r.modules.length ? r.modules.map((m) => MODULE_LABEL[m]).join(', ') : 'Platform'}</td>
                  <td className={td}>{r.systemOnly ? 'Deployment only' : r.scopes.map((k) => s.catalogue?.scopes.find((x) => x.id === k)?.label ?? k).join(', ')}</td>
                  <td className={td}>{r.users} users · {r.groups} groups{r.pending ? ` · ${r.pending} pending` : ''}</td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {s.canAssign && !r.systemOnly && r.status === 'active' && (
                      <Button size="icon-sm" variant="ghost" aria-label={`Assign ${r.name}`} title="Assign" onClick={() => s.assign({ roleId: r.id })}><UserPlus /></Button>
                    )}
                    {s.canManageRoles && r.cloneable && (
                      <Button size="icon-sm" variant="ghost" aria-label={`Clone ${r.name}`} title="Clone" disabled={busy} onClick={() => {
                        const name = window.prompt('Name of the new role', `${r.name} (copy)`)
                        if (name) void act(() => cloneRole(r.id, name), `${name} created from ${r.name}.`)
                      }}><Copy /></Button>
                    )}
                    {s.canManageRoles && !r.builtin && (
                      <>
                        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${r.name}`} title="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label={`${r.status === 'active' ? 'Disable' : 'Enable'} ${r.name}`} title={r.status === 'active' ? 'Disable' : 'Enable'} disabled={busy}
                                onClick={() => act(() => setRoleEnabled(r.id, r.status !== 'active'), `${r.name} ${r.status === 'active' ? 'disabled: its assignments grant nothing' : 'enabled'}.`)}><Power /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label={`Delete ${r.name}`} title="Delete" disabled={busy} onClick={() => {
                          if (r.users + r.groups + r.pending > 0) {
                            const to = window.prompt(`${r.name} is assigned. Move its assignments to which role? Enter the role id (for example builtin:migration-engineer):`)
                            if (!to) return
                            const why = window.prompt('Justification for the reassignment:')
                            if (!why) return
                            void act(async () => {
                              const res = await reassignRole(r.id, to, why)
                              if (res.failed.length) throw new Error(`${res.moved.length} moved; ${res.failed.length} couldn't be: ${res.failed.map((f) => `${f.principal} (${f.reason})`).join('; ')}`)
                            }, `Assignments of ${r.name} moved. Delete it now that it's unassigned.`)
                            return
                          }
                          if (window.confirm(`Delete ${r.name}? This can't be undone.`)) void act(() => deleteRole(r.id), `${r.name} deleted.`)
                        }}><Trash2 /></Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        ))}
      </Panel>
      {editing && s.catalogue && (
        <RoleEditor catalogue={s.catalogue} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
                    onSave={async (input) => {
                      if (editing === 'new') await createRole(input)
                      else await updateRole(editing.id, input)
                      setEditing(null)
                      s.notify(`${input.name} saved.`)
                      s.changed()
                    }} />
      )}
      {viewing && <RoleSheet id={viewing} s={s} onClose={() => setViewing(null)} />}
    </div>
  )
}

function RoleSheet({ id, s, onClose }: { id: string; s: Shared; onClose: () => void }) {
  const role = useLoad((sig) => getRole(id, sig))
  const r = role.data
  const labels = new Map(s.catalogue?.permissions.map((p) => [p.id, p]) ?? [])
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-2xl" data-testid="role-sheet">
        <SheetHeader className="border-b">
          <SheetTitle>{r?.name ?? 'Role'}</SheetTitle>
          <SheetDescription>{r?.description}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 p-4">
          {!r && <LoadingRows rows={4} />}
          {r && (
            <>
              <p className="text-xs text-muted-foreground">
                {r.builtin ? `Built-in, definition ${r.definitionVersion}` : `Custom, version ${r.version}, created by ${shortUpn(r.createdBy)} ${formatWhen(r.createdAt)}, changed ${formatWhen(r.updatedAt)}`}
                {r.clonedFrom ? ` · cloned from ${r.clonedFrom}` : ''} · id <span className="font-mono">{r.id}</span>
              </p>
              <Panel title={`Permissions (${r.permissions.length})`}>
                <ul className="flex flex-col gap-1 px-4 py-2 text-sm">
                  {r.permissions.map((p) => (
                    <li key={p}>{labels.get(p)?.label ?? p}{labels.get(p)?.privileged && <ToneBadge tone="warning" className="ml-1.5">Privileged</ToneBadge>}
                      <span className="block text-xs text-muted-foreground">{labels.get(p)?.description}</span></li>
                  ))}
                </ul>
              </Panel>
              <Panel title={`Assigned to (${r.assignments.length})`}>
                {r.assignments.length === 0 ? <EmptyNote>No one.</EmptyNote> : (
                  <Table head={['Who', 'Scope', 'State']} min={420}>
                    {r.assignments.map((a) => (
                      <tr key={a.id}><td className={td}>{a.principalType === 'group' ? 'Group ' : ''}{a.principalName}</td><td className={td}>{a.scopeLabel}</td>
                        <td className={td}><ToneBadge tone={STATE_TONE[a.state]}>{STATE_TEXT[a.state]}</ToneBadge></td></tr>
                    ))}
                  </Table>
                )}
              </Panel>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

// --------------------------------------------------------------------------- assignments

function AssignmentsTab({ s, tick }: { s: Shared; tick: number }) {
  const [state, setState] = useState('')
  const [role, setRole] = useState('')
  const list = useLoad((sig) => listRoleAssignments({ state: state || undefined, role: role || undefined }, sig))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => list.reload(), [state, role, tick])
  const [busy, setBusy] = useState(false)
  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await fn()
      s.notify(done)
      s.changed()
    } catch (c) {
      s.fail(errorText(c, "That change wasn't saved."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Role assignments" description="Every assignment, with its scope, period and justification. Removing a direct assignment keeps roles a person inherits from groups."
           actions={
             <>
               <Select value={state} onChange={setState} label="State">
                 <option value="">All states</option>
                 {Object.entries(STATE_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
               </Select>
               <Select value={role} onChange={setRole} label="Role">
                 <option value="">All roles</option>
                 {s.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
               </Select>
             </>
           }
           testId="identity-assignments">
      {list.loading && !list.data && <LoadingRows rows={5} />}
      {list.error && <p className="px-4 py-3 text-sm text-destructive">{list.error}</p>}
      {list.data && list.data.length === 0 && <EmptyNote>No assignments match.</EmptyNote>}
      {list.data && list.data.length > 0 && (
        <Table head={['Role', 'Assigned to', 'Scope', 'State', 'Period', 'By', 'Justification', '']} min={1180}>
          {list.data.map((a) => (
            <tr key={a.id} data-testid={`assignment-row-${a.roleId}`}>
              <td className={td}>{a.roleName}{a.highPrivilege && <ToneBadge tone="warning" className="ml-1.5">High privilege</ToneBadge>}</td>
              <td className={td}>{a.principalType === 'group' ? 'Group ' : ''}{a.principalName}<span className="block text-xs text-muted-foreground">{a.principalUpn ?? a.principalId}</span></td>
              <td className={td}>{a.scopeLabel}</td>
              <td className={td}><ToneBadge tone={STATE_TONE[a.state]}>{STATE_TEXT[a.state]}</ToneBadge></td>
              <td className={`${td} text-xs`}>{a.startsAt ? `From ${formatWhen(a.startsAt, false)}` : 'Now'}{a.endsAt ? ` until ${formatWhen(a.endsAt, false)}` : ''}</td>
              <td className={`${td} text-xs`}>{a.origin === 'migrated' ? 'Migrated' : shortUpn(a.createdBy)}{a.decidedBy && <span className="block text-muted-foreground">{a.status === 'rejected' ? 'Rejected' : 'Approved'} by {shortUpn(a.decidedBy)}</span>}</td>
              <td className={`${td} max-w-72 text-xs`}>{a.justification}{a.decisionNote && <span className="block text-muted-foreground">{a.decisionNote}</span>}</td>
              <td className={`${td} whitespace-nowrap text-right`}>
                {a.status === 'pending' && mine(s, a) && <span className="text-xs text-muted-foreground">Waiting for another administrator</span>}
                {s.canAssign && a.status === 'pending' && !mine(s, a) && (
                  <>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                      const note = window.prompt('Say why it is rejected:')
                      if (note) void act(() => decideAssignment(a.id, false, note), 'Assignment rejected.')
                    }}>Reject</Button>{' '}
                    <Button size="sm" disabled={busy} onClick={() => act(() => decideAssignment(a.id, true), 'Assignment approved.')}>Approve</Button>
                  </>
                )}
                {s.canAssign && a.status !== 'pending' && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Remove ${a.roleName} from ${a.principalName}`} disabled={busy} onClick={() => {
                    const reason = window.prompt(`Remove ${a.roleName} from ${a.principalName}? Reason (recorded):`)
                    if (reason !== null) void act(() => removeAssignment(a.id, reason), 'Assignment removed.')
                  }}><Trash2 /></Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}

// --------------------------------------------------------------------------- consumption, effective, audit

function ConsumptionPanel({ tick }: { tick: number }) {
  const c = useLoad((s) => getConsumption(s))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => c.reload(), [tick])
  if (!c.data) return c.error ? <p className="text-sm text-destructive">{c.error}</p> : <LoadingRows rows={4} />
  return (
    <Panel title="Eligibility and seats" description="Eligible: people holding a role in the module (direct or through groups), each counted once. Held: seats allocated on first use when the seat policy is “enforce”. Disabled accounts and platform-only roles take no seat." testId="consumption">
      <Table head={['Module', 'Licence', 'Eligible', 'Seats held', 'Licensed seats', 'Available']} min={720}>
        {c.data.modules.map((m) => (
          <tr key={m.id}>
            <td className={td}>{m.label}</td>
            <td className={td}>{m.state === 'unlicensed' ? 'Not licensed' : m.state}</td>
            <td className={td}>{m.state === 'unlicensed' ? '—' : m.eligible}{m.overLicence && <ToneBadge tone="danger" className="ml-2">Over licence</ToneBadge>}</td>
            <td className={td}>{m.held ?? '—'}</td>
            <td className={td}>{m.seats ?? (m.state === 'unlicensed' ? '—' : 'Unlimited')}</td>
            <td className={td}>{m.available ?? '—'}</td>
          </tr>
        ))}
      </Table>
      <p className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
        Seat policy: {c.data.seatsEnforced ? 'enforce — one seat per person per module; refused when none is free' : 'report — counted, never refused'}.
        {c.data.disabledInGroups > 0 && ` ${c.data.disabledInGroups} disabled account(s) in assigned groups are not counted.`}
        {c.data.incomplete.length > 0 && ` Some groups couldn't be read in full: ${c.data.incomplete.join(', ')}.`}
      </p>
    </Panel>
  )
}

function EffectiveTab({ s }: { s: Shared }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<DirectoryUserRow[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const user = useLoad((sig) => (userId ? getUser(userId, sig) : Promise.resolve(null)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => user.reload(), [userId])
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return }
    const c = new AbortController()
    const t = setTimeout(() => listUsers({ q: q.trim() }, null, 8, c.signal).then((p) => setResults(p.items)).catch(() => setResults([])), 250)
    return () => { clearTimeout(t); c.abort() }
  }, [q])
  return (
    <div className="flex flex-col gap-4" data-testid="identity-effective">
      <Panel title="Effective permissions" description="Everything a person may do now, with the scope and the source of each permission, as the service resolves it.">
        <div className="flex flex-col gap-2 px-4 py-3">
          <div className="relative w-80">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
            <Input className="h-8 pl-8" placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a person" />
          </div>
          {results.length > 0 && (
            <ul className="max-h-44 w-96 overflow-y-auto rounded-md border text-sm">
              {results.map((u) => (
                <li key={u.id}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => { setUserId(u.id); setResults([]); setQ(u.displayName) }}>
                  {u.displayName} <span className="text-xs text-muted-foreground">{u.upn}</span></button></li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
      {userId && user.loading && !user.data && <LoadingRows rows={5} />}
      {user.data && (
        <>
          <Panel title={`Explain access — ${user.data.displayName}`}>
            <div className="px-4 py-3"><ExplainPanel userId={user.data.id} catalogue={s.catalogue} /></div>
          </Panel>
          <Panel title={`Permissions — ${user.data.displayName}`} description={user.data.entitlement.enforced ? undefined : 'Entitlements are not enforced: everyone also holds each licensed module’s user permissions on their own resources.'}>
            <GrantsTable grants={user.data.permissions} />
          </Panel>
        </>
      )}
    </div>
  )
}

function AuditTab({ tick }: { tick: number }) {
  const audit = useLoad((s) => getIdentityAudit(s))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => audit.reload(), [tick])
  const [filter, setFilter] = useState('')
  const rows = (audit.data ?? []).filter((e) => !filter || e.area === filter)
  return (
    <Panel title="Audit history" description="Role, assignment, approval, directory and licensing changes, newest first. Exports are recorded too."
           actions={
             <Select value={filter} onChange={setFilter} label="Area">
               <option value="">All areas</option>
               <option value="Roles">Roles and assignments</option>
               <option value="Licensing">Licensing</option>
             </Select>
           }
           testId="identity-audit">
      {audit.loading && !audit.data && <LoadingRows rows={4} />}
      {audit.error && <p className="px-4 py-3 text-sm text-destructive">{audit.error}</p>}
      {audit.data && rows.length === 0 && <EmptyNote>No changes yet.</EmptyNote>}
      {rows.length > 0 && (
        <Table head={['When', 'Who', 'Area', 'What', 'Detail']} min={820}>
          {rows.map((e) => (
            <tr key={e.id}>
              <td className={`${td} whitespace-nowrap`}>{formatWhen(e.occurredAt)}</td>
              <td className={td}>{shortUpn(e.actor)}</td>
              <td className={td}>{e.area}</td>
              <td className={td}>{e.action}</td>
              <td className={td}>{e.detail}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}
