'use client'

/**
 * Recertify / access-review panel for a Power Platform environment.
 *
 * Shows who has access (with their role), the apps, flows and data sources in
 * the environment, lets the reviewer keep or remove each, and then certify or
 * revoke the environment. The details are sample data generated from the
 * environment's name (stable between openings) and decisions are kept on this
 * page only, until the Power Platform admin connection serves them.
 */

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { Table, td } from '@/components/shared/ai/copilot-governance'
import { cn } from '@/lib/utils'

export interface ReviewTarget {
  environment: string
  owner: string | null
  classification?: string
  mode: 'recertify' | 'access'
}

export interface ReviewOutcome {
  environment: string
  decision: 'Certified' | 'Revoked'
  removed: number
  at: string
}

type Decision = 'keep' | 'remove'

const PEOPLE = [
  'amelia.hart', 'sophie.lang', 'raj.mehta', 'grace.whitfield', 'eleanor.vance', 'james.whitfield',
  'priya.nair', 'david.chen', 'tom.okafor', 'hannah.reed', 'li.wei', 'marco.rossi',
]
const ROLES: [role: string, tone: Tone][] = [
  ['Environment Admin', 'danger'],
  ['Environment Maker', 'warning'],
  ['Basic User', 'neutral'],
]
const APPS = [
  'Expense Claims', 'Deal Tracker', 'Onboarding Checklist', 'Asset Register', 'Leave Requests',
  'Vendor Due Diligence', 'Budget Forecast', 'Client Intake',
]
const FLOWS = [
  'Notify approvers on new request', 'Sync SharePoint list to Dataverse', 'Weekly status email',
  'Archive closed cases', 'Post to Teams on approval', 'Copy attachments to OneDrive',
]
const SOURCES: [name: string, group: 'Business' | 'Non-business'][] = [
  ['SharePoint', 'Business'], ['Microsoft Dataverse', 'Business'], ['Office 365 Outlook', 'Business'],
  ['Microsoft Teams', 'Business'], ['Excel Online (Business)', 'Business'], ['Approvals', 'Business'],
  ['RSS', 'Non-business'], ['MSN Weather', 'Non-business'],
]

/** A small deterministic generator, so the same environment always shows the same details. */
function seeded(text: string) {
  let h = 2166136261
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

function pick<T>(rand: () => number, list: T[], count: number): T[] {
  const pool = [...list]
  const out: T[] = []
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0])
  return out
}

function detailsFor(target: ReviewTarget) {
  const rand = seeded(target.environment)
  const owner = target.owner ? target.owner.split('@')[0] : null
  const names = pick(rand, PEOPLE.filter((p) => p !== owner), 5 + Math.floor(rand() * 3))
  const lastSeen = () => Math.floor(rand() * 120)
  const users = [
    ...(owner ? [{ id: owner, name: owner, role: 'Environment Admin', days: 1, guest: false, note: 'Owner' }] : []),
    ...names.map((n, i) => ({
      id: n,
      name: n,
      role: ROLES[i === 0 ? 0 : i < 3 ? 1 : 2][0],
      days: lastSeen(),
      guest: false,
      note: '',
    })),
    { id: 'guest', name: 'j.smith (partnerco.com, guest)', role: 'Environment Maker', days: 95, guest: true, note: 'Guest' },
  ]
  const apps = pick(rand, APPS, 2 + Math.floor(rand() * 3)).map((a, i) => ({
    id: a,
    name: a,
    owner: names[i % names.length],
    sharedWith: 3 + Math.floor(rand() * 40),
    days: lastSeen(),
  }))
  const flows = pick(rand, FLOWS, 2 + Math.floor(rand() * 3)).map((f, i) => ({
    id: f,
    name: f,
    owner: names[(i + 1) % names.length],
    runs: Math.floor(rand() * 400),
    days: lastSeen(),
  }))
  const sources = pick(rand, SOURCES, 3 + Math.floor(rand() * 3)).map(([name, group]) => ({
    id: name,
    name,
    group,
    usedBy: 1 + Math.floor(rand() * 4),
  }))
  return { users, apps, flows, sources }
}

const ROLE_TONE = Object.fromEntries(ROLES) as Record<string, Tone>
const ago = (days: number) => (days <= 1 ? 'Today' : `${days} days ago`)

function KeepRemove({ value, onChange, removeLabel = 'Remove' }: { value: Decision; onChange: (d: Decision) => void; removeLabel?: string }) {
  return (
    <div className="flex gap-1">
      <Button size="sm" variant={value === 'keep' ? 'default' : 'outline'} onClick={() => onChange('keep')}>
        Keep
      </Button>
      <Button size="sm" variant={value === 'remove' ? 'destructive' : 'outline'} onClick={() => onChange('remove')}>
        {removeLabel}
      </Button>
    </div>
  )
}

export function EnvironmentReviewSheet({
  target,
  onClose,
  onDone,
}: {
  target: ReviewTarget | null
  onClose: () => void
  onDone: (outcome: ReviewOutcome) => void
}) {
  const details = useMemo(() => (target ? detailsFor(target) : null), [target])
  const [decisions, setDecisions] = useState<Record<string, Decision>>({})
  const [comment, setComment] = useState('')

  useEffect(() => {
    // Stale access starts as "remove": guests and anyone inactive for 90 days.
    if (!details) return
    const initial: Record<string, Decision> = {}
    for (const u of details.users) initial[`u:${u.id}`] = u.guest || u.days > 90 ? 'remove' : 'keep'
    for (const a of details.apps) initial[`a:${a.id}`] = a.days > 90 ? 'remove' : 'keep'
    for (const f of details.flows) initial[`f:${f.id}`] = f.days > 90 ? 'remove' : 'keep'
    for (const s of details.sources) initial[`s:${s.id}`] = s.group === 'Non-business' ? 'remove' : 'keep'
    setDecisions(initial)
    setComment('')
  }, [details])

  const set = (key: string) => (d: Decision) => setDecisions((cur) => ({ ...cur, [key]: d }))
  const removed = Object.values(decisions).filter((d) => d === 'remove').length
  const finish = (decision: ReviewOutcome['decision']) => {
    if (!target) return
    onDone({ environment: target.environment, decision, removed, at: new Date().toISOString() })
  }

  return (
    <Sheet open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-3xl" aria-label="Environment review">
        {target && details && (
          <>
            <SheetHeader>
              <SheetTitle>
                {target.mode === 'recertify' ? 'Recertify' : 'Access review'}: {target.environment}
              </SheetTitle>
              <SheetDescription>
                Confirm who keeps access and what stays in the environment. Guests and anything unused for 90 days start
                as Remove; non-business data sources start as Remove.
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-5 px-4 pb-6">
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-foreground">Users and roles ({details.users.length})</h3>
                <Table head={['User', 'Role', 'Last active', 'Decision']} min={560}>
                  {details.users.map((u) => (
                    <tr key={u.id} className="border-b border-border/50 last:border-0">
                      <td className={td}>
                        <span className={cn('font-medium', u.guest && 'text-destructive')}>{u.name}</span>
                        {u.note && <span className="block text-xs text-muted-foreground">{u.note}</span>}
                      </td>
                      <td className={td}>
                        <ToneBadge tone={ROLE_TONE[u.role] ?? 'neutral'}>{u.role}</ToneBadge>
                      </td>
                      <td className={cn(td, 'text-muted-foreground', u.days > 90 && 'text-destructive')}>{ago(u.days)}</td>
                      <td className={td}>
                        <KeepRemove value={decisions[`u:${u.id}`] ?? 'keep'} onChange={set(`u:${u.id}`)} />
                      </td>
                    </tr>
                  ))}
                </Table>
              </section>

              {target.mode === 'recertify' && (
                <>
                  <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Apps ({details.apps.length})</h3>
                    <Table head={['App', 'Owner', 'Shared with', 'Last used', 'Decision']} min={600}>
                      {details.apps.map((a) => (
                        <tr key={a.id} className="border-b border-border/50 last:border-0">
                          <td className={cn(td, 'font-medium')}>{a.name}</td>
                          <td className={cn(td, 'text-muted-foreground')}>{a.owner}</td>
                          <td className={cn(td, 'tabular-nums')}>{a.sharedWith} people</td>
                          <td className={cn(td, 'text-muted-foreground', a.days > 90 && 'text-destructive')}>{ago(a.days)}</td>
                          <td className={td}>
                            <KeepRemove value={decisions[`a:${a.id}`] ?? 'keep'} onChange={set(`a:${a.id}`)} removeLabel="Retire" />
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </section>

                  <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Flows ({details.flows.length})</h3>
                    <Table head={['Flow', 'Owner', 'Runs (30 days)', 'Last run', 'Decision']} min={600}>
                      {details.flows.map((f) => (
                        <tr key={f.id} className="border-b border-border/50 last:border-0">
                          <td className={cn(td, 'font-medium')}>{f.name}</td>
                          <td className={cn(td, 'text-muted-foreground')}>{f.owner}</td>
                          <td className={cn(td, 'tabular-nums')}>{f.runs}</td>
                          <td className={cn(td, 'text-muted-foreground', f.days > 90 && 'text-destructive')}>{ago(f.days)}</td>
                          <td className={td}>
                            <KeepRemove value={decisions[`f:${f.id}`] ?? 'keep'} onChange={set(`f:${f.id}`)} removeLabel="Turn off" />
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </section>

                  <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Data sources ({details.sources.length})</h3>
                    <Table head={['Connector', 'Data group', 'Used by', 'Decision']} min={520}>
                      {details.sources.map((s) => (
                        <tr key={s.id} className="border-b border-border/50 last:border-0">
                          <td className={cn(td, 'font-medium')}>{s.name}</td>
                          <td className={td}>
                            <ToneBadge tone={s.group === 'Business' ? 'success' : 'warning'}>{s.group}</ToneBadge>
                          </td>
                          <td className={cn(td, 'tabular-nums')}>
                            {s.usedBy} app{s.usedBy === 1 ? '' : 's'} or flow{s.usedBy === 1 ? '' : 's'}
                          </td>
                          <td className={td}>
                            <KeepRemove value={decisions[`s:${s.id}`] ?? 'keep'} onChange={set(`s:${s.id}`)} removeLabel="Block" />
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </section>
                </>
              )}

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-foreground">Reviewer comment</h3>
                <Textarea
                  aria-label="Reviewer comment"
                  placeholder="Optional: why access or content stays or goes."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={1000}
                />
              </section>

              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => finish('Certified')}>
                  {target.mode === 'recertify' ? 'Certify environment' : 'Complete review'}
                  {removed > 0 ? ` (${removed} to remove)` : ''}
                </Button>
                {target.mode === 'recertify' && (
                  <Button variant="destructive" onClick={() => finish('Revoked')}>
                    Revoke environment
                  </Button>
                )}
                <Button variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
