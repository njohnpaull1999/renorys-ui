'use client'

/**
 * Settings → access policies (both themes; Service Administrators change them, others don't see them).
 * Three independent configurations, each saved on its own with a reason (audited by the service):
 *
 * - Information barriers: segments (an Entra security group and the workspace divisions that belong to
 *   it) and two-way barriers between segments. Checked for people and groups, nested membership
 *   included, on access requests, direct permission changes and Business Owner nominations.
 * - Workspace creation restrictions: Entra groups whose members may not create given workspace types.
 * - Initial governance approval: by division, workspace template or both, decided by a member of an
 *   Entra group before the sequential Primary and Secondary Business Owner approvals.
 */

import { useEffect, useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'

import { isApiConfigured } from '@/lib/api/client'
import {
  getCreationRestrictions,
  getInformationBarriers,
  getInitialApprovals,
  setCreationRestrictions,
  setInformationBarriers,
  setInitialApprovals,
  type BarrierSegment,
  type CreationRestriction,
  type CreationRestrictions,
  type InformationBarriers,
  type InitialApprovalRule,
  type InitialApprovals,
} from '@/lib/api/governance'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { errorText } from '@/components/shared/governance/kit-page'
import { BarrierMatrixView } from '@/components/shared/governance/barrier-matrix'
import { useUnsavedChanges } from '@/lib/unsaved-guard'

const select = 'h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground'

function Shell({ title, description, testId, children }: { title: string; description: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label={title} data-testid={testId}>
      <header className="flex flex-col gap-1 px-4 pt-3 pb-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </header>
      <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-3">{children}</div>
    </section>
  )
}

/** The chosen Entra group, or a group-only search to choose one. */
function GroupChoice({ id, name, onChange, label }: { id: string; name: string; onChange: (g: DirectoryPrincipal) => void; label: string }) {
  const [picking, setPicking] = useState(!id)
  if (id && !picking) {
    return (
      <span className="flex items-center gap-2 text-xs">
        <span className="font-medium text-foreground" title={id}>{name || id}</span>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setPicking(true)}>Change</Button>
      </span>
    )
  }
  return (
    <div className="min-w-56">
      <PrincipalPicker
        value={null}
        kinds={['group']}
        label={label}
        placeholder="Search Entra security groups…"
        onChange={(g) => {
          if (!g) return
          onChange(g)
          setPicking(false)
        }}
      />
    </div>
  )
}

/** Section Save and Discard: Discard puts back the saved values; Save needs a reason (audited). */
function SaveBar({ changed, minReason, busy, onSave, onDiscard, label, error, message }: {
  changed: boolean; minReason: number; busy: boolean; onSave: (reason: string) => Promise<boolean>; onDiscard: () => void; label: string
  error: string | null; message: string | null
}) {
  const [reason, setReason] = useState('')
  return (
    <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
      {error && <span className="text-xs text-destructive" role="alert">{error}</span>}
      {message && !changed && <span className="text-xs text-muted-foreground" role="status">{message}</span>}
      <span className="flex flex-wrap items-center justify-end gap-2">
        {changed && (
          <Input
            className="h-8 w-72 text-xs"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={`Reason (at least ${minReason} characters)`}
            aria-label={`Reason for changing ${label}`}
          />
        )}
        <Button size="sm" variant="outline" disabled={busy || !changed} onClick={() => { onDiscard(); setReason('') }} data-testid="section-discard">
          Discard
        </Button>
        <Button
          size="sm"
          disabled={busy || !changed || reason.trim().length < minReason}
          onClick={async () => {
            if (await onSave(reason.trim())) setReason('')
          }}
          data-testid="section-save"
        >
          Save
        </Button>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ information barriers */

const segmentGrid = 'grid grid-cols-[minmax(9rem,1fr)_minmax(14rem,1.4fr)_minmax(16rem,1.6fr)_2.5rem] items-center gap-3'
const restrictionGrid = 'grid grid-cols-[minmax(14rem,1.2fr)_minmax(14rem,1.4fr)_minmax(14rem,1.4fr)_2.5rem] items-center gap-3'
const ruleGrid = 'grid grid-cols-[minmax(10rem,1fr)_1.5rem_minmax(10rem,1fr)_2.5rem] items-center gap-3'

/** Divisions for one segment: the chosen ones as blue badges, chosen from a multi-select dropdown. */
function DivisionSelect({ all, value, onChange, label, empty = 'No division', badgeTestId = 'division-badge' }: {
  all: { code: string; name: string }[]; value: string[]; onChange: (v: string[]) => void; label: string
  empty?: string; badgeTestId?: string
}) {
  const chosen = all.filter((d) => value.includes(d.code))
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chosen.map((d) => (
        <span
          key={d.code}
          data-testid={badgeTestId}
          title={d.name}
          className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
        >
          {d.name === d.code ? d.code : `${d.code} · ${d.name}`}
        </span>
      ))}
      {chosen.length === 0 && <span className="text-xs text-muted-foreground">{empty}</span>}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" aria-label={label} />}>
          {chosen.length ? 'Change' : 'Choose'} <ChevronDown className="size-3.5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
          {all.map((d) => (
            <DropdownMenuCheckboxItem
              key={d.code}
              checked={value.includes(d.code)}
              onCheckedChange={(on) =>
                onChange(on ? all.filter((x) => x.code === d.code || value.includes(x.code)).map((x) => x.code) : value.filter((c) => c !== d.code))
              }
            >
              {d.name === d.code ? d.name : `${d.name} (${d.code})`}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

let seq = 0
const newId = () => `segment-${Date.now().toString(36)}-${seq++}`

export function InformationBarriersPanel() {
  const [saved, setSaved] = useState<InformationBarriers | null>(null)
  const [segments, setSegments] = useState<BarrierSegment[]>([])
  const [barriers, setBarriers] = useState<{ a: string; b: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const reset = (s: InformationBarriers) => {
    setSaved(s)
    setSegments(s.segments)
    setBarriers(s.barriers)
  }

  useEffect(() => {
    const controller = new AbortController()
    getInformationBarriers(controller.signal)
      .then(reset)
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the information barriers.")))
    return () => controller.abort()
  }, [])

  const changed = !!saved && JSON.stringify({ segments, barriers }) !== JSON.stringify({ segments: saved.segments, barriers: saved.barriers })
  useUnsavedChanges('information-barriers', 'Information Barriers', changed)
  if (!saved?.canChange) return error ? <span className="text-xs text-destructive">{error}</span> : null
  const patch = (i: number, p: Partial<BarrierSegment>) => setSegments((all) => all.map((s, j) => (j === i ? { ...s, ...p } : s)))

  const save = async (reason: string) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      reset(await setInformationBarriers(segments, barriers, reason))
      setMessage('Saved. Applies to every access change and nomination from now on.')
      return true
    } catch (e) {
      setError(errorText(e, "Couldn't save the information barriers."))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      title="Information barriers"
      testId="information-barriers"
      description={
        'A segment is an Entra security group (dynamic groups too) and the workspace divisions that belong to it. A barrier keeps two ' +
        'segments apart both ways: members of either group can’t be given access to, or be nominated as Business Owner of, the other ' +
        'segment’s workspaces. Groups are checked through every nested group; one barred member refuses the whole group. Segments with no ' +
        'barrier between them are compatible, and everyone else follows the normal access and approval processes. RENORYS can’t stop ' +
        'changes made directly in Microsoft 365.'
      }
    >
      <div className="flex flex-col gap-2" data-testid="barrier-segments">
        <h3 className="text-sm font-semibold text-foreground">Information Barrier Segments</h3>
        {segments.length === 0 ? (
          <p className="text-xs text-muted-foreground">No segments. No information barrier applies.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[44rem]" role="table" aria-label="Information barrier segments">
              <div role="row" className={`${segmentGrid} border-b border-border/70 pb-1.5 text-xs font-semibold text-muted-foreground`}>
                <span role="columnheader">Segment Name</span>
                <span role="columnheader">Entra Security Group</span>
                <span role="columnheader">Associated Divisions</span>
                <span role="columnheader" className="sr-only">Remove</span>
              </div>
              {segments.map((s, i) => (
                <div key={s.id ?? i} role="row" className={`${segmentGrid} border-b border-border/50 py-2 last:border-0`} data-testid="barrier-segment">
                  <span role="cell">
                    <Input
                      className="h-8 w-full text-xs"
                      value={s.name}
                      onChange={(e) => patch(i, { name: e.target.value })}
                      placeholder="Segment name"
                      aria-label="Segment name"
                    />
                  </span>
                  <span role="cell">
                    <GroupChoice
                      id={s.groupId}
                      name={s.groupName}
                      label={`Entra group for ${s.name || 'the segment'}`}
                      onChange={(g) => patch(i, { groupId: g.id, groupName: g.displayName })}
                    />
                  </span>
                  <span role="cell">
                    <DivisionSelect
                      all={saved.divisions}
                      value={s.divisions}
                      onChange={(v) => patch(i, { divisions: v })}
                      label={`Divisions of ${s.name || 'the segment'}`}
                    />
                  </span>
                  <span role="cell" className="flex justify-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove segment ${s.name}`}
                      onClick={() => {
                        setSegments((all) => all.filter((_, j) => j !== i))
                        setBarriers((all) => all.filter((b) => b.a !== s.id && b.b !== s.id))
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => setSegments((all) => [...all, { id: newId(), name: '', groupId: '', groupName: '', divisions: [] }])}
        >
          <Plus className="size-4" /> Add segment
        </Button>
      </div>
      <div className="flex flex-col gap-2" data-testid="barrier-rules">
        <h3 className="text-sm font-semibold text-foreground">Information Barrier Rules</h3>
        <p className="text-xs text-muted-foreground">
          Each rule restricts access in both directions. Segments with no rule between them are compatible.
        </p>
        {barriers.length === 0 ? (
          <p className="text-xs text-muted-foreground">No rules.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[30rem]" role="table" aria-label="Information barrier rules">
              <div role="row" className={`${ruleGrid} border-b border-border/70 pb-1.5 text-xs font-semibold text-muted-foreground`}>
                <span role="columnheader">Segment</span>
                <span role="columnheader" className="sr-only">Restricted both ways</span>
                <span role="columnheader">Segment</span>
                <span role="columnheader" className="sr-only">Remove</span>
              </div>
              {barriers.map((b, i) => (
                <div key={i} role="row" className={`${ruleGrid} border-b border-border/50 py-2 text-xs last:border-0`} data-testid="barrier-pair">
                  {(['a', 'b'] as const).map((side, k) => [
                    k === 1 && (
                      <span key="arrow" role="cell" className="text-center text-muted-foreground" title="Restricted in both directions">↔</span>
                    ),
                    <span key={side} role="cell">
                      <select
                        className={`${select} w-full`}
                        value={b[side]}
                        aria-label={k === 0 ? 'First segment' : 'Second segment'}
                        onChange={(e) => setBarriers((all) => all.map((x, j) => (j === i ? { ...x, [side]: e.target.value } : x)))}
                      >
                        <option value="">Choose a segment</option>
                        {segments.map((s) => (
                          <option key={s.id} value={s.id}>{s.name || '(unnamed)'}</option>
                        ))}
                      </select>
                    </span>,
                  ])}
                  <span role="cell" className="flex justify-end">
                    <Button size="sm" variant="ghost" aria-label="Remove barrier" onClick={() => setBarriers((all) => all.filter((_, j) => j !== i))}>
                      <Trash2 className="size-4" />
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <Button size="sm" variant="outline" className="self-start" disabled={segments.length < 2} onClick={() => setBarriers((all) => [...all, { a: '', b: '' }])}>
          <Plus className="size-4" /> Add barrier
        </Button>
      </div>
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} onDiscard={() => reset(saved)} label="information barriers" error={error} message={message} />
      <BarrierMatrixView config={saved} />
    </Shell>
  )
}

/* ------------------------------------------------------------------ creation restrictions */

export function CreationRestrictionsPanel() {
  const [saved, setSaved] = useState<CreationRestrictions | null>(null)
  const [rules, setRules] = useState<CreationRestriction[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getCreationRestrictions(controller.signal)
      .then((s) => {
        setSaved(s)
        setRules(s.rules)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the creation restrictions.")))
    return () => controller.abort()
  }, [])

  const changed = !!saved && JSON.stringify(rules) !== JSON.stringify(saved.rules)
  useUnsavedChanges('creation-restrictions', 'Creation & access restrictions', changed)
  if (!saved?.canChange) return error ? <span className="text-xs text-destructive">{error}</span> : null
  const types = saved.workspaceTypes.map((t) => ({ code: t, name: t }))
  const patch = (i: number, p: Partial<CreationRestriction>) => setRules((all) => all.map((r, j) => (j === i ? { ...r, ...p } : r)))

  const save = async (reason: string) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await setCreationRestrictions(rules, reason)
      setSaved(next)
      setRules(next.rules)
      setMessage('Saved. Applies to new workspace requests straight away.')
      return true
    } catch (e) {
      setError(errorText(e, "Couldn't save the creation restrictions."))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      title="Workspace creation and access restrictions"
      testId="creation-restrictions"
      description={
        'Members of these Entra groups (nested and dynamic membership included) can’t create the workspace types chosen under ' +
        '“Can’t create”, and can’t be given access to, or Business Owner responsibility for, the types chosen under “Can’t access”, ' +
        'whatever the division. Groups holding a restricted member are refused too. This is checked separately from the information ' +
        'barriers; when both apply, the message names both. Everyone else follows the normal processes.'
      }
    >
      {rules.length === 0 ? (
        <p className="text-xs text-muted-foreground">No restrictions.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[44rem]" role="table" aria-label="Workspace creation and access restrictions">
            <div role="row" className={`${restrictionGrid} border-b border-border/70 pb-1.5 text-xs font-semibold text-muted-foreground`}>
              <span role="columnheader">Entra Security Group</span>
              <span role="columnheader">Can’t create</span>
              <span role="columnheader">Can’t access</span>
              <span role="columnheader" className="sr-only">Remove</span>
            </div>
            {rules.map((r, i) => (
              <div key={i} role="row" className={`${restrictionGrid} border-b border-border/50 py-2 last:border-0`} data-testid="creation-restriction">
                <span role="cell">
                  <GroupChoice id={r.groupId} name={r.groupName} label="Entra group to restrict" onChange={(g) => patch(i, { groupId: g.id, groupName: g.displayName })} />
                </span>
                <span role="cell">
                  <DivisionSelect
                    all={types}
                    value={r.workspaceTypes}
                    onChange={(v) => patch(i, { workspaceTypes: v })}
                    label={`Workspace types ${r.groupName || 'the group'} can't create`}
                    empty="None"
                    badgeTestId="create-type-badge"
                  />
                </span>
                <span role="cell">
                  <DivisionSelect
                    all={types}
                    value={r.accessTypes ?? []}
                    onChange={(v) => patch(i, { accessTypes: v })}
                    label={`Workspace types ${r.groupName || 'the group'} can't access`}
                    empty="None"
                    badgeTestId="access-type-badge"
                  />
                </span>
                <span role="cell" className="flex justify-end">
                  <Button size="sm" variant="ghost" aria-label="Remove restriction" onClick={() => setRules((all) => all.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <Button size="sm" variant="outline" className="self-start" onClick={() => setRules((all) => [...all, { groupId: '', groupName: '', workspaceTypes: [], accessTypes: [] }])}>
        <Plus className="size-4" /> Add restriction
      </Button>
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} onDiscard={() => setRules(saved.rules)} label="creation restrictions" error={error} message={message} />
    </Shell>
  )
}

/* ------------------------------------------------------------------ initial approvals */

export function InitialApprovalsPanel() {
  const [saved, setSaved] = useState<InitialApprovals | null>(null)
  const [rules, setRules] = useState<InitialApprovalRule[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getInitialApprovals(controller.signal)
      .then((s) => {
        setSaved(s)
        setRules(s.rules)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the initial approvals.")))
    return () => controller.abort()
  }, [])

  const changed = !!saved && JSON.stringify(rules) !== JSON.stringify(saved.rules)
  useUnsavedChanges('initial-approvals', 'Initial governance approval', changed)
  if (!saved?.canChange) return error ? <span className="text-xs text-destructive">{error}</span> : null
  const patch = (i: number, p: Partial<InitialApprovalRule>) => setRules((all) => all.map((r, j) => (j === i ? { ...r, ...p } : r)))

  const save = async (reason: string) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await setInitialApprovals(rules, reason)
      setSaved(next)
      setRules(next.rules)
      setMessage('Saved. Applies to workspace requests submitted from now on; requests already waiting keep their approvals.')
      return true
    } catch (e) {
      setError(errorText(e, "Couldn't save the initial approvals."))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      title="Initial governance approval"
      testId="initial-approvals"
      description={
        'Workspace requests matching a rule (a division prefix, a workspace template, or both) first need an approval from a member of the ' +
        'chosen Entra group, before the sequential Primary and Secondary Business Owner approvals. Never the requester or a nominated ' +
        'Business Owner. Existing approvals, including governance approval by template after the owners, are unchanged.'
      }
    >
      {rules.length === 0 && <p className="text-xs text-muted-foreground">No initial approvals.</p>}
      {rules.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-3 rounded-md border border-border/60 p-2 text-xs" data-testid="initial-approval-rule">
          <select className={select} value={r.division ?? ''} aria-label="Division" onChange={(e) => patch(i, { division: e.target.value || null })}>
            <option value="">Any division</option>
            {saved.divisions.map((d) => (
              <option key={d.code} value={d.code}>{d.code} · {d.name}</option>
            ))}
          </select>
          <select className={select} value={r.workspaceType ?? ''} aria-label="Workspace template" onChange={(e) => patch(i, { workspaceType: e.target.value || null })}>
            <option value="">Any template</option>
            {saved.workspaceTypes.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <span className="text-muted-foreground">approved first by</span>
          <GroupChoice id={r.groupId} name={r.groupName} label="Entra group that approves" onChange={(g) => patch(i, { groupId: g.id, groupName: g.displayName })} />
          <Button size="sm" variant="ghost" aria-label="Remove initial approval" onClick={() => setRules((all) => all.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => setRules((all) => [...all, { division: null, workspaceType: null, groupId: '', groupName: '' }])}
      >
        <Plus className="size-4" /> Add initial approval
      </Button>
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} onDiscard={() => setRules(saved.rules)} label="initial approvals" error={error} message={message} />
    </Shell>
  )
}

export function AccessPoliciesSection() {
  if (!isApiConfigured) return null
  return (
    <>
      <InformationBarriersPanel />
      <CreationRestrictionsPanel />
      <InitialApprovalsPanel />
    </>
  )
}
