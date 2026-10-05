'use client'

import { useState } from 'react'
import { Check, Info, Plus, ShieldAlert, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { LockState, RemediationMode } from '@/lib/platform/sample-policies'

/**
 * The policy builder: Details → Scope → Rules → Actions → Notifications →
 * Schedule → Review. Front end only, prefilled with the GA Information
 * Barrier example; nothing is saved (there is no policy service yet).
 *
 * Scope and Rule are separate on purpose: the scope says which sites, the
 * rule says what to check. Nothing GA/RBN/WM-specific is built into the
 * components; it is only the example's values.
 */

const STEPS = ['Details', 'Scope', 'Rules', 'Actions', 'Notifications', 'Schedule', 'Review'] as const

const ACCESS_PATHS = [
  { id: 'direct', label: 'Direct users' },
  { id: 'sp', label: 'SharePoint groups' },
  { id: 'm365', label: 'Microsoft 365 groups' },
  { id: 'entra', label: 'Entra ID security groups' },
  { id: 'nested', label: 'Nested group membership' },
]

export function PolicyBuilder({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0)
  const [name, setName] = useState('GA Information Barrier')
  const [description, setDescription] = useState(
    'Ensure users associated with restricted divisions such as RBN or WM do not have inappropriate access to GA SharePoint sites.',
  )
  const [active, setActive] = useState(true)
  const [scopeKind, setScopeKind] = useState('siteNamePrefix')
  const [prefix, setPrefix] = useState('GA-')
  const [excludeLocked, setExcludeLocked] = useState<Set<LockState>>(new Set(['ReadOnly', 'NoAccess']))
  const [groups, setGroups] = useState(['RBN', 'WM'])
  const [newGroup, setNewGroup] = useState('')
  const [paths, setPaths] = useState(new Set(ACCESS_PATHS.map((p) => p.id)))
  const [mode, setMode] = useState<RemediationMode>('owner-review')
  const [notify, setNotify] = useState(new Set(['owners', 'admins']))
  const [escalateDays, setEscalateDays] = useState('3')
  const [frequency, setFrequency] = useState('daily')

  const toggle = <T,>(set: Set<T>, v: T, update: (s: Set<T>) => void) => {
    const next = new Set(set)
    if (!next.delete(v)) next.add(v)
    update(next)
  }

  return (
    <section aria-label="Create policy" className="flex flex-col rounded-2xl border border-border/70 bg-card shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-6 py-4">
        <h2 className="text-xl font-semibold text-foreground">Create policy</h2>
        <span className="rounded-full bg-brand-muted px-2.5 py-1 text-xs font-semibold text-primary">
          Preview · nothing is saved
        </span>
      </div>

      <ol aria-label="Policy steps" className="flex flex-wrap items-start gap-y-3 px-6 pt-5">
        {STEPS.map((label, i) => {
          const done = i < step
          const current = i === step
          return (
            <li key={label} className="flex items-start" aria-current={current ? 'step' : undefined}>
              <button type="button" onClick={() => setStep(i)} className="flex w-20 flex-col items-center gap-1.5">
                <span
                  className={cn(
                    'flex size-9 items-center justify-center rounded-full border text-sm font-semibold',
                    done && 'border-success bg-success text-white',
                    current && 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15',
                    !done && !current && 'border-border bg-card text-foreground',
                  )}
                >
                  {done ? <Check className="size-4" strokeWidth={3} aria-label="done" /> : i + 1}
                </span>
                <span className={cn('text-xs', current ? 'font-semibold text-primary' : 'text-foreground/75')}>{label}</span>
              </button>
              {i < STEPS.length - 1 && (
                <span className={cn('mt-[18px] h-px w-4 md:w-8', done ? 'bg-success' : 'bg-border')} aria-hidden />
              )}
            </li>
          )
        })}
      </ol>

      <div className="flex min-h-80 flex-col gap-5 px-6 py-6">
        {step === 0 && (
          <Section title="Policy details">
            <Field label="Policy name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="h-10" />
            </Field>
            <Field label="Description">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </Field>
            <Field label="Policy type">
              <select className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm" defaultValue="ib">
                <option value="ib">Information barrier / Membership control</option>
                <option value="sharing">External sharing</option>
                <option value="owners">Ownership</option>
                <option value="lifecycle">Lifecycle / inactivity</option>
              </select>
            </Field>
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={active} onCheckedChange={setActive} aria-label="Policy active" />
              {active ? 'Active' : 'Draft'}
            </label>
          </Section>
        )}

        {step === 1 && (
          <Section title="Define scope" description="Which sites this policy applies to. Saved as a reusable scope group.">
            <Field label="Include sites based on">
              <RadioGroup value={scopeKind} onValueChange={(v) => setScopeKind(v as string)} className="flex flex-col gap-2.5">
                <label className="flex flex-wrap items-center gap-3 text-sm">
                  <RadioGroupItem value="siteNamePrefix" />
                  Site name starts with
                  <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} className="h-9 w-40" aria-label="Site name prefix" />
                </label>
                {['Site URL pattern', 'Division / Department', 'Template', 'Selected sites or containers', 'Metadata / managed attributes'].map((l) => (
                  <label key={l} className="flex items-center gap-3 text-sm text-muted-foreground" title="Future scope criterion">
                    <RadioGroupItem value={l} disabled />
                    {l}
                    <span className="text-xs">(future)</span>
                  </label>
                ))}
              </RadioGroup>
            </Field>
            <Field label="Exclude">
              <div className="flex flex-col gap-2">
                {(['ReadOnly', 'NoAccess'] as LockState[]).map((l) => (
                  <label key={l} className="flex items-center gap-2.5 text-sm">
                    <Checkbox checked={excludeLocked.has(l)} onCheckedChange={() => toggle(excludeLocked, l, setExcludeLocked)} />
                    Locked sites ({l})
                  </label>
                ))}
              </div>
            </Field>
            <Note>
              Scope group: <b>GA SharePoint Sites</b>: site name begins with “{prefix}”, excluding locked sites. The same
              group can be reused by other policies.
            </Note>
          </Section>
        )}

        {step === 2 && (
          <Section title="Define rules" description="The conditions that count as a violation.">
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <div className="flex flex-col gap-5">
                <label className="flex items-center gap-3 text-sm font-semibold">
                  <Switch checked aria-label="Restricted membership rule" />
                  Restricted membership
                </label>
                <Field label="Restricted divisions / groups">
                  <div className="flex flex-wrap items-center gap-2">
                    {groups.map((g) => (
                      <span key={g} className="inline-flex items-center gap-1 rounded-md bg-brand-muted px-2 py-1 text-sm font-semibold text-primary">
                        {g}
                        <button type="button" aria-label={`Remove ${g}`} onClick={() => setGroups(groups.filter((x) => x !== g))}>
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ))}
                    <Input
                      value={newGroup}
                      onChange={(e) => setNewGroup(e.target.value)}
                      placeholder="Add group"
                      className="h-8 w-32"
                      aria-label="Add restricted group"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-primary"
                      onClick={() => {
                        if (newGroup.trim()) setGroups([...groups, newGroup.trim().toUpperCase()])
                        setNewGroup('')
                      }}
                    >
                      <Plus data-icon="inline-start" />
                      Add group
                    </Button>
                  </div>
                </Field>
                <Field label="Check access in">
                  <div className="flex flex-col gap-2">
                    {ACCESS_PATHS.map((p) => (
                      <label key={p.id} className="flex items-center gap-2.5 text-sm">
                        <Checkbox checked={paths.has(p.id)} onCheckedChange={() => toggle(paths, p.id, setPaths)} />
                        {p.label}
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
              <Note title="Example">
                Detect users from {groups.join(' or ') || 'the restricted groups'} who have any access to GA sites (Owners,
                Members or Visitors). Flag a violation even if the access comes through Entra groups or Microsoft 365
                groups, and show that path.
              </Note>
            </div>
          </Section>
        )}

        {step === 3 && (
          <Section title="Actions" description="What happens when a violation is found.">
            <RadioGroup value={mode} onValueChange={(v) => setMode(v as RemediationMode)} className="flex flex-col gap-2.5">
              <Choice value="report" title="Report only" detail="Detect and record the violation. No access changes." />
              <Choice
                value="owner-review"
                title="Notify & require owner review"
                detail="Notify the responsible owners and mark the workspace as requiring review."
              />
              <Choice
                value="auto-direct"
                title="Automatically remediate direct membership"
                detail="Remove direct site membership only. Access through groups is never removed automatically."
                destructive
              />
            </RadioGroup>
            <div className="flex items-start gap-3 rounded-lg border border-destructive/25 bg-destructive-muted/40 p-3.5">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
              <div className="flex flex-1 flex-col gap-1">
                <label className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                  <Switch checked={false} disabled aria-label="Automatically modify Entra group membership" />
                  Automatically modify Entra group membership
                </label>
                <p className="text-xs text-muted-foreground">
                  Higher-risk administrative action: off by default and not available in this release. Group-derived
                  access is reviewed with the group&apos;s owner instead.
                </p>
              </div>
            </div>
          </Section>
        )}

        {step === 4 && (
          <Section title="Notifications" description="Who hears about violations.">
            <div className="flex flex-col gap-2">
              {[
                ['owners', 'Site owners'],
                ['admins', 'Governance administrators'],
                ['secondary', 'Secondary workspace contact'],
                ['selected', 'Selected users or groups'],
              ].map(([id, label]) => (
                <label key={id} className="flex items-center gap-2.5 text-sm">
                  <Checkbox checked={notify.has(id)} onCheckedChange={() => toggle(notify, id, setNotify)} />
                  {label}
                </label>
              ))}
            </div>
            <Field label="Escalate unresolved violations after">
              <div className="flex items-center gap-2">
                <Input value={escalateDays} onChange={(e) => setEscalateDays(e.target.value)} type="number" min={1} className="h-9 w-20" aria-label="Days" />
                <span className="text-sm text-muted-foreground">days, to governance administrators</span>
              </div>
            </Field>
          </Section>
        )}

        {step === 5 && (
          <Section title="Schedule" description="When the policy is evaluated.">
            <RadioGroup value={frequency} onValueChange={(v) => setFrequency(v as string)} className="flex flex-col gap-2.5">
              <Choice value="daily" title="Daily" detail="Every night, across the policy's scope." />
              <Choice value="weekly" title="Weekly" detail="Every Sunday night." />
              <Choice value="on-change" title="On access change" detail="When membership changes are detected (future)." />
            </RadioGroup>
          </Section>
        )}

        {step === 6 && (
          <Section title="Review" description="Check the policy before saving.">
            <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
              <Row label="Policy">{name}</Row>
              <Row label="Status">{active ? 'Active' : 'Draft'}</Row>
              <Row label="Scope">
                Site name starts with “{prefix}”{excludeLocked.size ? `, excluding ${[...excludeLocked].join(' / ')} sites` : ''}
              </Row>
              <Row label="Rule">Restricted membership: {groups.join(', ') || '—'}</Row>
              <Row label="Access checked">{ACCESS_PATHS.filter((p) => paths.has(p.id)).map((p) => p.label).join(', ')}</Row>
              <Row label="Action">
                {mode === 'report' ? 'Report only' : mode === 'owner-review' ? 'Notify & require owner review' : 'Remediate direct membership'}
              </Row>
              <Row label="Notify">{notify.size} recipient groups · escalate after {escalateDays} days</Row>
              <Row label="Schedule">{frequency}</Row>
            </dl>
            <Note>Saving needs the policy service, which isn&apos;t built yet. This preview doesn&apos;t save anything.</Note>
          </Section>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border/70 px-6 py-4">
        <Button variant="outline" className="mr-auto bg-card" onClick={onClose}>
          Cancel
        </Button>
        {step > 0 && (
          <Button variant="outline" className="bg-card" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button onClick={() => setStep(step + 1)}>Next</Button>
        ) : (
          <Button disabled title="Preview: no policy service yet">
            Save policy
          </Button>
        )}
      </div>
    </section>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex max-w-2xl flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      {children}
    </div>
  )
}

function Note({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-primary/15 bg-brand-muted/50 px-3.5 py-3 text-[13px] text-foreground/80">
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <div>
        {title && <p className="font-semibold text-foreground">{title}</p>}
        {children}
      </div>
    </div>
  )
}

function Choice({ value, title, detail, destructive }: { value: string; title: string; detail: string; destructive?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/80 px-3.5 py-3 hover:bg-muted/40">
      <RadioGroupItem value={value} className="mt-0.5" />
      <span className="flex flex-col gap-0.5">
        <span className={cn('text-sm font-semibold', destructive ? 'text-destructive' : 'text-foreground')}>{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{children}</dd>
    </div>
  )
}
