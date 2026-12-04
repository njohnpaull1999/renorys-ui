'use client'

/**
 * Pieces of Administration → Identity, Roles & Licensing (both themes): the
 * role assignment dialog with its licence-impact preview, the custom role
 * editor, the user details sheet with Explain Access, and the group sheet.
 * The service decides every rule; these only collect choices and show what it
 * reports.
 */

import { useEffect, useMemo, useState } from 'react'
import { Search, ShieldAlert, X } from 'lucide-react'

import { getDivisions } from '@/lib/api/client'
import type { Division } from '@/lib/api/types'
import type { ModuleId } from '@/lib/api/entitlements'
import {
  assignRole,
  explainAccess,
  getGroup,
  getUser,
  listGroups,
  listUsers,
  previewAssignment,
  refreshUser,
  removeAssignment,
  type Catalogue,
  type Explanation,
  type GrantOut,
  type PrincipalRef,
  type Preview,
  type Role,
  type RoleInput,
} from '@/lib/api/identity'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { ActionError, EmptyNote, LoadingRows, errorText, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'

export const MODULE_LABEL: Record<string, string> = {
  workspace: 'Workspace Governance',
  migration: 'Migration',
  archive: 'Archive & Restore',
  copilot: 'Copilot Governance',
  agents: 'Agent Governance',
  environments: 'Environment Governance',
  platform: 'Platform administration',
}

export const STATE_TONE: Record<string, Tone> = {
  active: 'success', scheduled: 'info', pending: 'warning', expired: 'neutral', rejected: 'danger', suspended: 'neutral',
}
export const STATE_TEXT: Record<string, string> = {
  active: 'Active', scheduled: 'Scheduled', pending: 'Awaiting approval', expired: 'Expired', rejected: 'Rejected',
  suspended: 'Suspended',
}
const SOURCE_TEXT: Record<string, string> = {
  direct: 'Direct', group: 'Inherited from group', deployment: 'Deployment setting', baseline: 'Not enforced (everyone)',
}
const CONSUMPTION_TEXT: Record<string, string> = {
  'seat-held': 'Seat held', eligible: 'Eligible (no seat yet)', counted: 'Counted', 'not-counted': 'Not counted (disabled)',
}

export const td = 'px-4 py-2 align-top'

export function Panel({ title, description, actions, children, testId }: {
  title: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
  testId?: string
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label={title} data-testid={testId}>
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

export function Table({ head, children, min = 640 }: { head: React.ReactNode[]; children: React.ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border/50 [&>tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  )
}

export function Select({ value, onChange, label, children, className = '' }: {
  value: string
  onChange: (v: string) => void
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <select className={`h-8 rounded-md border bg-background px-2 text-sm ${className}`} value={value} aria-label={label}
            onChange={(e) => onChange(e.target.value)}>
      {children}
    </select>
  )
}

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

// --------------------------------------------------------------------------- assignment dialog

export interface ChosenPrincipal extends PrincipalRef {
  name: string
  detail?: string
}

const SCOPE_HELP: Record<string, string> = {
  tenant: 'Everywhere in the organisation.',
  own: 'Only resources the person owns or requested.',
  division: 'Resources of one division.',
  workspace: 'One workspace (its sites and jobs).',
  migration: 'One migration project.',
  'archive-job': 'One archive job.',
  storage: 'One approved storage account, or account/container.',
  environment: 'One Power Platform environment.',
}

/** Assign a role to one or more users or groups, with the licence impact shown before it's applied. */
export function AssignDialog({ roles, catalogue, initial, onClose, onDone }: {
  roles: Role[]
  catalogue: Catalogue | null
  initial?: { principals?: ChosenPrincipal[]; roleId?: string }
  onClose: () => void
  onDone: (message: string) => void
}) {
  const assignable = roles.filter((r) => !r.systemOnly && r.status === 'active')
  const [roleId, setRoleId] = useState(initial?.roleId ?? '')
  const role = assignable.find((r) => r.id === roleId) ?? null
  const [principals, setPrincipals] = useState<ChosenPrincipal[]>(initial?.principals ?? [])
  const [kind, setKind] = useState<'user' | 'group'>('user')
  const [query, setQuery] = useState('')
  const debounced = useDebounced(query)
  const [results, setResults] = useState<ChosenPrincipal[]>([])
  const [scopeKind, setScopeKind] = useState('')
  const [scopeValue, setScopeValue] = useState('')
  const [starts, setStarts] = useState('')
  const [ends, setEnds] = useState('')
  const [justification, setJustification] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const divisions = useLoad((s) => getDivisions(s).catch(() => [] as Division[]))

  useEffect(() => {
    if (role && !role.scopes.includes(scopeKind)) {
      setScopeKind(role.scopes[0] ?? '')
      setScopeValue('')
    }
  }, [role, scopeKind])

  useEffect(() => {
    if (debounced.trim().length < 2) {
      setResults([])
      return
    }
    const c = new AbortController()
    const load = kind === 'user'
      ? listUsers({ q: debounced.trim(), status: 'enabled' }, null, 10, c.signal).then((p) => p.items.map((u) => ({
          type: 'user' as const, id: u.id, name: u.displayName,
          detail: `${u.upn}${u.accountType !== 'member' ? ` · ${u.accountType}` : ''}`,
        })))
      : listGroups(debounced.trim(), null, 10, c.signal).then((p) => p.items.filter((g) => g.securityEnabled).map((g) => ({
          type: 'group' as const, id: g.id, name: g.displayName, detail: g.members != null ? `${g.members} members` : g.groupType,
        })))
    load.then(setResults).catch(() => setResults([]))
    return () => c.abort()
  }, [debounced, kind])

  const scope = !scopeKind ? '' : scopeKind === 'tenant' || scopeKind === 'own' ? scopeKind : scopeValue.trim() ? `${scopeKind}:${scopeValue.trim()}` : ''
  const key = JSON.stringify([roleId, principals.map((p) => [p.type, p.id]), scope])
  const debouncedKey = useDebounced(key, 300)
  useEffect(() => {
    setPreview(null)
    setPreviewError(null)
    if (!roleId || !principals.length || !scope) return
    const c = new AbortController()
    previewAssignment({ roleId, principals: principals.map(({ type, id }) => ({ type, id })), scope, justification: '' }, c.signal)
      .then(setPreview).catch((e) => !c.signal.aborted && setPreviewError(errorText(e, "Couldn't work out the licence impact.")))
    return () => c.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedKey])

  const canSave = !!role && principals.length > 0 && !!scope && justification.trim().length >= 5 && !saving && !preview?.refusal
  const permissionLabels = useMemo(() => new Map(catalogue?.permissions.map((p) => [p.id, p.label]) ?? []), [catalogue])

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const made = await assignRole({
        roleId, principals: principals.map(({ type, id }) => ({ type, id })), scope,
        startsAt: starts ? new Date(`${starts}T00:00:00Z`).toISOString() : null,
        endsAt: ends ? new Date(`${ends}T23:59:59Z`).toISOString() : null,
        justification: justification.trim(),
      })
      const pending = made.filter((a) => a.status === 'pending').length
      onDone(pending
        ? `${role!.name}: ${pending} assignment(s) await a second administrator's approval.`
        : `${role!.name} assigned to ${made.length} ${made.length === 1 ? 'user or group' : 'users or groups'}.`)
    } catch (cause) {
      setError(errorText(cause, "The role wasn't assigned."))
    } finally {
      setSaving(false)
    }
  }

  const byCategory = useMemo(() => {
    const m = new Map<string, Role[]>()
    for (const r of assignable) m.set(r.category || 'Custom roles', [...(m.get(r.category || 'Custom roles') ?? []), r])
    return [...m.entries()]
  }, [assignable])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl" data-testid="assign-role-dialog">
        <DialogHeader>
          <DialogTitle>Assign a role</DialogTitle>
          <DialogDescription>
            Roles grant RENORYS permissions within a scope. They never change Entra ID groups, Microsoft 365
            permissions or the licence, and every assignment is audited.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Role
            <Select value={roleId} onChange={setRoleId} label="Role" className="h-9 w-full font-normal">
              <option value="">Choose a role…</option>
              {byCategory.map(([cat, rs]) => (
                <optgroup key={cat} label={cat}>
                  {rs.map((r) => <option key={r.id} value={r.id}>{r.name}{r.builtin ? '' : ' (custom)'}</option>)}
                </optgroup>
              ))}
            </Select>
          </label>
          {role && (
            <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground" data-testid="assign-role-summary">
              <p className="text-foreground">{role.description}</p>
              <p className="mt-1">
                {role.platformOnly ? 'Platform permissions only: takes no licence seat. ' : `Modules: ${role.modules.map((m) => MODULE_LABEL[m]).join(', ')}. `}
                {role.privileged && <span className="font-medium text-warning-foreground">Privileged. </span>}
                Permissions: {role.permissions.map((p) => permissionLabels.get(p) ?? p).join('; ')}.
              </p>
            </div>
          )}

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">Users and groups</legend>
            {principals.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Chosen users and groups">
                {principals.map((p) => (
                  <li key={`${p.type}:${p.id}`} className="flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pr-1 pl-2.5 text-xs">
                    {p.type === 'group' ? 'Group: ' : ''}{p.name}
                    <button type="button" aria-label={`Remove ${p.name}`} className="rounded-full p-0.5 hover:bg-muted"
                            onClick={() => setPrincipals((s) => s.filter((x) => !(x.type === p.type && x.id === p.id)))}>
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Select value={kind} onChange={(v) => setKind(v as 'user' | 'group')} label="Search users or groups">
                <option value="user">Users</option>
                <option value="group">Groups</option>
              </Select>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
                <Input className="h-8 pl-8" placeholder={`Type two letters of a ${kind === 'user' ? "person's name or UPN" : 'security group name'}`}
                       value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the directory" />
              </div>
            </div>
            {results.length > 0 && (
              <ul className="max-h-44 overflow-y-auto rounded-md border text-sm" role="listbox" aria-label="Directory results">
                {results.map((r) => {
                  const chosen = principals.some((p) => p.type === r.type && p.id === r.id)
                  return (
                    <li key={r.id}>
                      <button type="button" disabled={chosen} className="w-full px-3 py-1.5 text-left hover:bg-muted disabled:opacity-50"
                              onClick={() => setPrincipals((s) => [...s, r])}>
                        {r.name} <span className="text-xs text-muted-foreground">{r.detail}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </fieldset>

          {role && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">Scope</legend>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={scopeKind} onChange={(v) => { setScopeKind(v); setScopeValue('') }} label="Scope">
                  {role.scopes.map((k) => (
                    <option key={k} value={k}>{catalogue?.scopes.find((s) => s.id === k)?.label ?? k}</option>
                  ))}
                </Select>
                {scopeKind === 'division' && (
                  <Select value={scopeValue} onChange={setScopeValue} label="Division">
                    <option value="">Choose a division…</option>
                    {(divisions.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
                  </Select>
                )}
                {scopeKind && !['tenant', 'own', 'division'].includes(scopeKind) && (
                  <Input className="h-8 w-72" value={scopeValue} onChange={(e) => setScopeValue(e.target.value)}
                         placeholder={scopeKind === 'storage' ? 'account or account/container' : `${scopeKind} id`}
                         aria-label="Scope value" />
                )}
              </div>
              <p className="text-xs text-muted-foreground">{SCOPE_HELP[scopeKind] ?? ''}</p>
            </fieldset>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              Starts
              <Input type="date" className="h-8 w-40" value={starts} onChange={(e) => setStarts(e.target.value)} aria-label="Starts" />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Ends
              <Input type="date" className="h-8 w-40" value={ends} onChange={(e) => setEnds(e.target.value)} aria-label="Ends" />
            </label>
            <span className="text-xs text-muted-foreground">Leave empty for now / no end date.</span>
          </div>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Business justification
            <Textarea value={justification} onChange={(e) => setJustification(e.target.value)} maxLength={1000}
                      placeholder="Why this access is needed (recorded in the audit)" aria-label="Business justification" className="font-normal" />
          </label>

          <LicenceImpact preview={preview} error={previewError} waiting={!!roleId && principals.length > 0 && !!scope && !preview && !previewError} />
          <ActionError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canSave} onClick={save} data-testid="assign-role-submit">
            {preview?.requiresApproval ? 'Request assignment' : 'Assign'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function LicenceImpact({ preview, error, waiting }: { preview: Preview | null; error: string | null; waiting: boolean }) {
  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (waiting) return <p className="text-xs text-muted-foreground">Working out the licence impact…</p>
  if (!preview) return null
  return (
    <div className="flex flex-col gap-2 rounded-md border px-3 py-2 text-sm" data-testid="licence-impact">
      <p className="font-medium">Licence impact</p>
      {preview.refusal && (
        <p className="flex gap-1.5 text-destructive"><ShieldAlert className="mt-0.5 size-4 shrink-0" />{preview.refusal}</p>
      )}
      {preview.requiresApproval && !preview.refusal && (
        <p className="text-warning-foreground">High-privilege assignment: it takes effect once another RBAC administrator approves it.</p>
      )}
      <p className="text-xs text-muted-foreground">
        {preview.people} enabled {preview.people === 1 ? 'person' : 'people'} would hold this role.
        {preview.platformOnly && ' Platform roles take no licence seat.'}
        {preview.incomplete.length > 0 && ' Some group memberships couldn’t be read in full, so the counts may be low.'}
      </p>
      {preview.modules.length > 0 && (
        <table className="w-full text-xs">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Module</th><th>Eligible now</th><th>Newly eligible</th><th>Seats</th><th /></tr></thead>
          <tbody>
            {preview.modules.map((m) => (
              <tr key={m.module}>
                <td className="py-1">{m.label}</td>
                <td>{m.eligibleNow}</td>
                <td>+{m.additionalEligible}</td>
                <td>{m.seats == null ? 'Unlimited' : `${m.held ?? 0} held of ${m.seats}${m.available != null ? ` (${m.available} free)` : ''}`}</td>
                <td>
                  {!m.licensed && <ToneBadge tone="danger">Not licensed</ToneBadge>}
                  {m.overLimit && <ToneBadge tone="warning">Over the licensed seats</ToneBadge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-muted-foreground">
        Eligibility isn&apos;t allocation: {preview.seatsEnforced
          ? 'a seat is held from a person’s first use, one per module however many roles they have, and refused when none is free.'
          : 'seats are counted, and going over is flagged, but no one is refused (seat policy “report”).'}
      </p>
    </div>
  )
}

// --------------------------------------------------------------------------- role editor

export function RoleEditor({ catalogue, initial, onClose, onSave }: {
  catalogue: Catalogue
  initial: Role | null
  onClose: () => void
  onSave: (input: RoleInput) => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [perms, setPerms] = useState<Set<string>>(new Set(initial?.permissions ?? []))
  const [scopes, setScopes] = useState<Set<string>>(new Set(initial?.scopes ?? ['tenant']))
  const [assignableTo, setAssignableTo] = useState<RoleInput['assignableTo']>(initial?.assignableTo ?? 'both')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const groups = useMemo(() => {
    const m = new Map<string, typeof catalogue.permissions>()
    for (const p of catalogue.permissions) if (!p.reserved) m.set(p.module, [...(m.get(p.module) ?? []), p])
    return [...m.entries()]
  }, [catalogue])
  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(id)
    else next.delete(id)
    return next
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl" data-testid="role-editor">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit ${initial.name}` : 'New custom role'}</DialogTitle>
          <DialogDescription>
            Custom roles combine permissions from the catalogue. They can&apos;t include platform administration
            (assigning roles, managing roles, licensing), and they never add modules or seats to the licence.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">Name
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="font-normal" aria-label="Role name" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">Assignable to
              <Select value={assignableTo} onChange={(v) => setAssignableTo(v as RoleInput['assignableTo'])} label="Assignable to" className="h-9 font-normal">
                <option value="both">Users and groups</option>
                <option value="users">Users only</option>
                <option value="groups">Groups only</option>
              </Select>
            </label>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Description
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} className="font-normal" aria-label="Role description" />
          </label>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Scopes it may be assigned at</legend>
            <div className="flex flex-wrap gap-3">
              {catalogue.scopes.map((s) => (
                <label key={s.id} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={scopes.has(s.id)} onCheckedChange={(on) => setScopes((x) => toggle(x, s.id, !!on))} />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-medium">Permissions ({perms.size})</legend>
            {groups.map(([module, list]) => (
              <div key={module}>
                <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase">{MODULE_LABEL[module] ?? module}</p>
                <div className="grid gap-1 sm:grid-cols-2">
                  {list.map((p) => (
                    <label key={p.id} className="flex items-start gap-2 text-sm" title={p.description}>
                      <Checkbox className="mt-0.5" checked={perms.has(p.id)} onCheckedChange={(on) => setPerms((x) => toggle(x, p.id, !!on))} />
                      <span>
                        {p.label}{p.privileged && <ToneBadge tone="warning" className="ml-1.5">Privileged</ToneBadge>}
                        <span className="block font-mono text-[11px] text-muted-foreground">{p.id}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          <ActionError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={saving || name.trim().length < 3 || perms.size === 0 || scopes.size === 0} data-testid="role-editor-save"
                  onClick={async () => {
                    setSaving(true)
                    setError(null)
                    try {
                      await onSave({ name: name.trim(), description: description.trim(), permissions: [...perms], scopes: [...scopes],
                                     assignableTo, version: initial?.version })
                    } catch (cause) {
                      setError(errorText(cause, "The role wasn't saved."))
                    } finally {
                      setSaving(false)
                    }
                  }}>
            {initial ? 'Save' : 'Create role'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// --------------------------------------------------------------------------- user sheet

export function GrantsTable({ grants }: { grants: GrantOut[] }) {
  if (!grants.length) return <EmptyNote>No permissions.</EmptyNote>
  const byModule = new Map<string, GrantOut[]>()
  for (const g of grants) byModule.set(g.module, [...(byModule.get(g.module) ?? []), g])
  return (
    <Table head={['Permission', 'Scope', 'Role', 'Source']} min={560}>
      {[...byModule.entries()].flatMap(([module, list]) => [
        <tr key={`h-${module}`} className="bg-muted/40"><td colSpan={4} className="px-4 py-1 text-xs font-semibold">{MODULE_LABEL[module] ?? module}</td></tr>,
        ...list.map((g, i) => (
          <tr key={`${module}-${i}`}>
            <td className={td}>{g.label}<span className="block font-mono text-[11px] text-muted-foreground">{g.permission}</span></td>
            <td className={td}>{g.scopeLabel}</td>
            <td className={td}>{g.roleName}</td>
            <td className={td}>{SOURCE_TEXT[g.source] ?? g.source}{g.source === 'group' && <span className="block text-xs text-muted-foreground">{g.via}</span>}</td>
          </tr>
        )),
      ])}
    </Table>
  )
}

export function ExplainPanel({ userId, catalogue }: { userId: string; catalogue: Catalogue | null }) {
  const [permission, setPermission] = useState('')
  const [kind, setKind] = useState('')
  const [rid, setRid] = useState('')
  const [result, setResult] = useState<Explanation | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-2" data-testid="explain-access">
      <p className="text-xs text-muted-foreground">
        Why can or can&apos;t this person do something? Each layer is checked as the service would check it now.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={permission} onChange={setPermission} label="Operation" className="max-w-72">
          <option value="">Choose an operation…</option>
          {(catalogue?.permissions ?? []).map((p) => <option key={p.id} value={p.id}>{MODULE_LABEL[p.module]}: {p.label}</option>)}
        </Select>
        <Select value={kind} onChange={(v) => { setKind(v); setRid('') }} label="Resource">
          <option value="">Any resource</option>
          <option value="tenant">Tenant-wide</option>
          <option value="division">A division</option>
          <option value="workspace">A workspace</option>
          <option value="migration">A migration</option>
        </Select>
        {kind && kind !== 'tenant' && (
          <Input className="h-8 w-44" value={rid} onChange={(e) => setRid(e.target.value)} aria-label="Resource id"
                 placeholder={kind === 'division' ? 'Division code, e.g. FIN' : `${kind} id`} />
        )}
        <Button size="sm" variant="outline" disabled={!permission} data-testid="explain-run" onClick={() => {
          setError(null)
          explainAccess(userId, { permission, resourceKind: kind || undefined, resourceId: rid || undefined })
            .then(setResult).catch((c) => { setResult(null); setError(errorText(c, "Couldn't explain that.")) })
        }}>Explain access</Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {result && (
        <div className="rounded-md border px-3 py-2 text-sm" data-testid="explain-result">
          <p className="mb-1 font-medium">
            {result.label}: {result.allowed ? <ToneBadge tone="success">Allowed</ToneBadge> : <ToneBadge tone="danger">Not allowed</ToneBadge>}
          </p>
          <ol className="flex flex-col gap-1">
            {result.steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className={s.passed ? 'text-success' : 'text-destructive'} aria-hidden>{s.passed ? '✓' : '✗'}</span>
                <span><span className="font-medium">{s.layer}.</span> {s.detail}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

export function UserSheet({ userId, catalogue, canAssign, onClose, onAssign, onChanged }: {
  userId: string
  catalogue: Catalogue | null
  canAssign: boolean
  onClose: () => void
  onAssign: (p: ChosenPrincipal) => void
  onChanged: () => void
}) {
  const user = useLoad((s) => getUser(userId, s))
  const [error, setError] = useState<string | null>(null)
  const u = user.data
  async function remove(id: string, name: string) {
    const reason = window.prompt(`Remove ${name}? Give a reason (recorded in the audit).`)
    if (reason === null) return
    try {
      await removeAssignment(id, reason)
      user.reload()
      onChanged()
    } catch (c) {
      setError(errorText(c, "The assignment wasn't removed."))
    }
  }
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-2xl" data-testid="user-sheet">
        <SheetHeader className="border-b">
          <SheetTitle>{u?.displayName ?? 'User'}</SheetTitle>
          <SheetDescription>{u?.upn}</SheetDescription>
          <div className="flex flex-wrap gap-2 pt-1">
            {canAssign && u && u.enabled !== false && (
              <Button size="sm" onClick={() => onAssign({ type: 'user', id: u.id, name: u.displayName, detail: u.upn })}>Assign role</Button>
            )}
            <Button size="sm" variant="outline" onClick={() => refreshUser(userId).then(() => user.reload()).catch((c) => setError(errorText(c, "Couldn't refresh.")))}>
              Refresh from Entra ID
            </Button>
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-4">
          <ActionError message={error} />
          {!u && user.loading && <LoadingRows rows={5} />}
          {user.error && <p className="text-sm text-destructive">{user.error}</p>}
          {u && (
            <Tabs defaultValue="overview">
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="roles">Assigned Roles</TabsTrigger>
                <TabsTrigger value="permissions">Effective Permissions</TabsTrigger>
                <TabsTrigger value="modules">Licensed Modules</TabsTrigger>
                <TabsTrigger value="groups">Group Membership</TabsTrigger>
                <TabsTrigger value="history">Assignment History</TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="flex flex-col gap-3">
                <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Object id</dt><dd className="font-mono text-xs">{u.id}</dd>
                  <dt className="text-muted-foreground">Email</dt><dd>{u.mail ?? '—'}</dd>
                  <dt className="text-muted-foreground">Department</dt><dd>{u.department ?? '—'}</dd>
                  <dt className="text-muted-foreground">Job title</dt><dd>{u.jobTitle ?? '—'}</dd>
                  <dt className="text-muted-foreground">Account</dt>
                  <dd className="flex gap-1.5">
                    <AccountBadge type={u.accountType} />
                    <ToneBadge tone={u.enabled === false ? 'danger' : 'success'}>{u.enabled === false ? 'Disabled' : 'Enabled'}</ToneBadge>
                  </dd>
                  <dt className="text-muted-foreground">Last synced</dt><dd>{formatWhen(u.lastSynced)}</dd>
                  <dt className="text-muted-foreground">Enforcement</dt><dd>{u.entitlement.enforced ? 'On' : 'Off — everyone keeps every licensed module as a user'}</dd>
                </dl>
                {u.entitlement.unverified && <p className="text-sm text-destructive">{u.entitlement.unverified}</p>}
                <ExplainPanel userId={u.id} catalogue={catalogue} />
              </TabsContent>
              <TabsContent value="roles">
                {u.directRoles.length + u.inheritedRoles.length === 0 ? <EmptyNote>No roles assigned.</EmptyNote> : (
                  <Table head={['Role', 'Scope', 'How', 'State', '']} min={520}>
                    {u.directRoles.map((r) => (
                      <tr key={r.assignmentId}>
                        <td className={td}>{r.roleName}</td><td className={td}>{r.scope}</td><td className={td}>Direct</td>
                        <td className={td}><ToneBadge tone={STATE_TONE[r.state]}>{STATE_TEXT[r.state]}</ToneBadge></td>
                        <td className={`${td} text-right`}>{canAssign && <Button size="sm" variant="ghost" onClick={() => remove(r.assignmentId, r.roleName)}>Remove</Button>}</td>
                      </tr>
                    ))}
                    {u.inheritedRoles.map((r) => (
                      <tr key={r.assignmentId}>
                        <td className={td}>{r.roleName}</td><td className={td}>{r.scope}</td>
                        <td className={td}>Inherited from {r.viaGroupName}</td>
                        <td className={td}><ToneBadge tone={STATE_TONE[r.state]}>{STATE_TEXT[r.state]}</ToneBadge></td>
                        <td className={`${td} text-right text-xs text-muted-foreground`}>Change it on the group</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </TabsContent>
              <TabsContent value="permissions"><GrantsTable grants={u.permissions} /></TabsContent>
              <TabsContent value="modules">
                <Table head={['Module', 'Entitled', 'Licence consumption']} min={480}>
                  {Object.keys(MODULE_LABEL).filter((m) => m !== 'platform').map((m) => (
                    <tr key={m}>
                      <td className={td}>{MODULE_LABEL[m]}</td>
                      <td className={td}>{u.entitlement.modules.includes(m as ModuleId) ? 'Yes'
                        : u.entitlement.noSeat.includes(m as ModuleId) ? 'No seat free' : 'No'}</td>
                      <td className={td}>{u.consumption[m as ModuleId] ? CONSUMPTION_TEXT[u.consumption[m as ModuleId]!] : '—'}</td>
                    </tr>
                  ))}
                </Table>
              </TabsContent>
              <TabsContent value="groups">
                {u.groups === null ? <p className="text-sm text-muted-foreground">Group membership couldn&apos;t be read from Microsoft Entra ID.</p>
                  : u.groups.length === 0 ? <EmptyNote>No group memberships.</EmptyNote> : (
                    <Table head={['Group', 'Grants roles here']} min={420}>
                      {u.groups.map((g) => (
                        <tr key={g.id}><td className={td}>{g.name}<span className="block font-mono text-[11px] text-muted-foreground">{g.id}</span></td>
                          <td className={td}>{g.assigned ? <ToneBadge tone="info">Yes</ToneBadge> : '—'}</td></tr>
                      ))}
                    </Table>
                  )}
              </TabsContent>
              <TabsContent value="history">
                {u.history.length === 0 ? <EmptyNote>No changes recorded.</EmptyNote> : (
                  <Table head={['When', 'Who', 'What']} min={520}>
                    {u.history.map((h) => (
                      <tr key={h.id}><td className={`${td} whitespace-nowrap`}>{formatWhen(h.occurredAt)}</td><td className={td}>{shortUpn(h.actor)}</td>
                        <td className={td}><span className="font-medium">{h.action}</span><span className="block text-xs text-muted-foreground">{h.detail}</span></td></tr>
                    ))}
                  </Table>
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function AccountBadge({ type }: { type: string }) {
  if (type === 'guest') return <ToneBadge tone="warning">Guest</ToneBadge>
  if (type === 'service') return <ToneBadge tone="governance">Service</ToneBadge>
  return <ToneBadge tone="neutral">Member</ToneBadge>
}

// --------------------------------------------------------------------------- group sheet

export function GroupSheet({ groupId, canAssign, onClose, onAssign, onChanged }: {
  groupId: string
  canAssign: boolean
  onClose: () => void
  onAssign: (p: ChosenPrincipal) => void
  onChanged: () => void
}) {
  const g = useLoad((s) => getGroup(groupId, s))
  const [error, setError] = useState<string | null>(null)
  const d = g.data
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-2xl" data-testid="group-sheet">
        <SheetHeader className="border-b">
          <SheetTitle>{d?.displayName ?? 'Group'}</SheetTitle>
          <SheetDescription>
            Entra ID security group. RENORYS never creates or changes groups: removing a role here leaves the group and its members as they are.
          </SheetDescription>
          {canAssign && d && (
            <div className="pt-1"><Button size="sm" onClick={() => onAssign({ type: 'group', id: d.id, name: d.displayName })}>Assign role to group</Button></div>
          )}
        </SheetHeader>
        <div className="flex flex-col gap-4 p-4">
          <ActionError message={error} />
          {!d && g.loading && <LoadingRows rows={4} />}
          {g.error && <p className="text-sm text-destructive">{g.error}</p>}
          {d && (
            <>
              <p className="text-sm">
                {d.memberCount == null ? 'Members couldn’t be read.' : `${d.memberCount} enabled members, nested groups included`}
                {d.disabledMembers ? ` (${d.disabledMembers} disabled, not counted)` : ''}{d.truncated ? ' — partial list' : ''}.
              </p>
              <Panel title="Roles assigned to this group">
                {d.roles.length === 0 ? <EmptyNote>None.</EmptyNote> : (
                  <Table head={['Role', 'Scope', 'State', '']} min={420}>
                    {d.roles.map((a) => (
                      <tr key={a.id}>
                        <td className={td}>{a.roleName}{a.origin === 'migrated' && <span className="block text-xs text-muted-foreground">Migrated from Phase 1–6</span>}</td>
                        <td className={td}>{a.scopeLabel}</td>
                        <td className={td}><ToneBadge tone={STATE_TONE[a.state]}>{STATE_TEXT[a.state]}</ToneBadge></td>
                        <td className={`${td} text-right`}>
                          {canAssign && (
                            <Button size="sm" variant="ghost" onClick={async () => {
                              const reason = window.prompt(`Remove ${a.roleName} from ${d.displayName}? Members keep any role they hold another way. Reason:`)
                              if (reason === null) return
                              try {
                                await removeAssignment(a.id, reason)
                                g.reload()
                                onChanged()
                              } catch (c) {
                                setError(errorText(c, "The assignment wasn't removed."))
                              }
                            }}>Remove</Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Panel>
              {d.overlaps.length > 0 && (
                <Panel title="Overlaps" description="Other assignments of the same role reaching the same people. Each person still counts once per module.">
                  <Table head={['Role', 'Also assigned to', 'Scope', 'People in both']} min={480}>
                    {d.overlaps.map((o, i) => (
                      <tr key={i}><td className={td}>{o.roleName}</td><td className={td}>{o.withType === 'group' ? 'Group ' : ''}{o.with}</td>
                        <td className={td}>{o.scope}</td><td className={td}>{o.people}</td></tr>
                    ))}
                  </Table>
                </Panel>
              )}
              <Panel title="Nested groups">
                {d.nested === null ? <p className="px-4 py-3 text-sm text-muted-foreground">Couldn&apos;t be read.</p>
                  : d.nested.length === 0 ? <EmptyNote>None.</EmptyNote> : (
                    <ul className="px-4 py-2 text-sm">{d.nested.map((n) => <li key={n.id}>{n.name}{n.members != null && <span className="text-muted-foreground"> · {n.members} members</span>}</li>)}</ul>
                  )}
              </Panel>
              <Panel title="Members" description="The first 50 people, nested groups included.">
                {d.members.length === 0 ? <EmptyNote>No members.</EmptyNote> : (
                  <ul className="px-4 py-2 text-sm">
                    {d.members.map((m) => (
                      <li key={m.id} className={m.enabled === false ? 'text-muted-foreground line-through' : ''}>{m.name}<span className="text-muted-foreground"> · {m.email ?? m.id}</span></li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
