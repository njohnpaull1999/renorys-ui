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
import { Plus, Trash2 } from 'lucide-react'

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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { errorText } from '@/components/shared/governance/kit-page'
import { BarrierMatrixView } from '@/components/shared/governance/barrier-matrix'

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

function SaveBar({ changed, minReason, busy, onSave, label, error, message }: {
  changed: boolean; minReason: number; busy: boolean; onSave: (reason: string) => Promise<boolean>; label: string
  error: string | null; message: string | null
}) {
  const [reason, setReason] = useState('')
  return (
    <div className="flex flex-col gap-2">
      {error && <span className="text-xs text-destructive" role="alert">{error}</span>}
      {message && <span className="text-xs text-muted-foreground" role="status">{message}</span>}
      {changed && (
        <span className="flex flex-wrap items-center gap-2">
          <Input
            className="h-8 w-72 text-xs"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={`Reason (at least ${minReason} characters)`}
            aria-label={`Reason for changing ${label}`}
          />
          <Button
            size="sm"
            disabled={busy || reason.trim().length < minReason}
            onClick={async () => {
              if (await onSave(reason.trim())) setReason('')
            }}
          >
            Save
          </Button>
        </span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ information barriers */

let seq = 0
const newId = () => `segment-${Date.now().toString(36)}-${seq++}`

function InformationBarriersPanel() {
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

  if (!saved?.canChange) return error ? <span className="text-xs text-destructive">{error}</span> : null
  const changed = JSON.stringify({ segments, barriers }) !== JSON.stringify({ segments: saved.segments, barriers: saved.barriers })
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
      <BarrierMatrixView config={saved} />
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-foreground">Segments</h3>
        {segments.length === 0 && <p className="text-xs text-muted-foreground">No segments. No information barrier applies.</p>}
        {segments.map((s, i) => (
          <div key={s.id ?? i} className="flex flex-wrap items-start gap-3 rounded-md border border-border/60 p-2" data-testid="barrier-segment">
            <Input
              className="h-8 w-40 text-xs"
              value={s.name}
              onChange={(e) => patch(i, { name: e.target.value })}
              placeholder="Segment name"
              aria-label="Segment name"
            />
            <GroupChoice
              id={s.groupId}
              name={s.groupName}
              label={`Entra group for ${s.name || 'the segment'}`}
              onChange={(g) => patch(i, { groupId: g.id, groupName: g.displayName })}
            />
            <ToggleGroup
              multiple
              variant="outline"
              size="sm"
              value={s.divisions}
              onValueChange={(v: string[]) => patch(i, { divisions: v })}
              aria-label={`Divisions of ${s.name || 'the segment'}`}
              className="flex-wrap"
            >
              {saved.divisions.map((d) => (
                <ToggleGroupItem key={d.code} value={d.code} aria-label={d.name} title={d.name}>
                  {d.code}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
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
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => setSegments((all) => [...all, { id: newId(), name: '', groupId: '', groupName: '', divisions: [] }])}
        >
          <Plus className="size-4" /> Add segment
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-foreground">Barriers (both ways)</h3>
        {barriers.length === 0 && <p className="text-xs text-muted-foreground">No barriers.</p>}
        {barriers.map((b, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-xs" data-testid="barrier-pair">
            {(['a', 'b'] as const).map((side, k) => (
              <span key={side} className="flex items-center gap-2">
                {k === 1 && <span aria-hidden>↔</span>}
                <select
                  className={select}
                  value={b[side]}
                  aria-label={k === 0 ? 'First segment' : 'Second segment'}
                  onChange={(e) => setBarriers((all) => all.map((x, j) => (j === i ? { ...x, [side]: e.target.value } : x)))}
                >
                  <option value="">Choose a segment</option>
                  {segments.map((s) => (
                    <option key={s.id} value={s.id}>{s.name || '(unnamed)'}</option>
                  ))}
                </select>
              </span>
            ))}
            <Button size="sm" variant="ghost" aria-label="Remove barrier" onClick={() => setBarriers((all) => all.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button size="sm" variant="outline" className="self-start" disabled={segments.length < 2} onClick={() => setBarriers((all) => [...all, { a: '', b: '' }])}>
          <Plus className="size-4" /> Add barrier
        </Button>
      </div>
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} label="information barriers" error={error} message={message} />
    </Shell>
  )
}

/* ------------------------------------------------------------------ creation restrictions */

function CreationRestrictionsPanel() {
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

  if (!saved?.canChange) return null
  const changed = JSON.stringify(rules) !== JSON.stringify(saved.rules)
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
      title="Workspace creation restrictions"
      testId="creation-restrictions"
      description={
        'Members of these Entra groups (nested and dynamic membership included) can’t create the chosen workspace types. The types are ' +
        'left out of their create conversation, and a request is refused if raised anyway. Everyone else creates as before.'
      }
    >
      {rules.length === 0 && <p className="text-xs text-muted-foreground">No restrictions.</p>}
      {rules.map((r, i) => (
        <div key={i} className="flex flex-wrap items-start gap-3 rounded-md border border-border/60 p-2" data-testid="creation-restriction">
          <GroupChoice id={r.groupId} name={r.groupName} label="Entra group to restrict" onChange={(g) => patch(i, { groupId: g.id, groupName: g.displayName })} />
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            value={r.workspaceTypes}
            onValueChange={(v: string[]) => patch(i, { workspaceTypes: v })}
            aria-label={`Workspace types ${r.groupName || 'the group'} can't create`}
            className="flex-wrap"
          >
            {saved.workspaceTypes.map((t) => (
              <ToggleGroupItem key={t} value={t} aria-label={t}>{t}</ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button size="sm" variant="ghost" aria-label="Remove restriction" onClick={() => setRules((all) => all.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="self-start" onClick={() => setRules((all) => [...all, { groupId: '', groupName: '', workspaceTypes: [] }])}>
        <Plus className="size-4" /> Add restriction
      </Button>
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} label="creation restrictions" error={error} message={message} />
    </Shell>
  )
}

/* ------------------------------------------------------------------ initial approvals */

function InitialApprovalsPanel() {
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

  if (!saved?.canChange) return null
  const changed = JSON.stringify(rules) !== JSON.stringify(saved.rules)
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
      <SaveBar changed={changed} minReason={saved.minReason} busy={busy} onSave={save} label="initial approvals" error={error} message={message} />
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
