'use client'

/**
 * Administration › Service Administration › Settings (Service Administrators only; the API agrees:
 * every configuration read and write needs `may_configure`). One section shows at a time, chosen in
 * the page's own navigation (`?view=settings&section=…`); the main sidebar is unchanged.
 *
 * Each section that changes something has its own Save and Discard, and the drafts it holds are
 * reported to `lib/unsaved-guard`: changing section, using the main navigation or closing the tab asks
 * first. Saving uses the existing endpoints unchanged, with their reasons, validation and audit.
 * No secret value is ever shown; the service reports booleans, counts and names only.
 */

import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import {
  Activity,
  Archive,
  CalendarCheck,
  ClipboardCheck,
  FilePlus2,
  FlaskConical,
  Globe,
  Lock,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserRoundCheck,
} from 'lucide-react'

import { API_BASE_URL, getHealth, getMe, isApiConfigured } from '@/lib/api/client'
import {
  getApprovalOverride,
  getArchiveMode,
  getMigrationMode,
  getBlobArchiveMode,
  setArchiveMode,
  setMigrationMode,
  setBlobArchiveMode,
  resetArchiveDemonstration,
  resetMigrationDemonstration,
  resetBlobArchiveDemonstration,
  type ArchiveMode,
  type ArchiveModeSetting,
  getAutoApproval,
  getNominationExclusions,
  addNominationExclusion,
  removeNominationExclusion,
  type NominationExclusion,
  getFeatureSettings,
  getGovernanceSettings,
  setApprovalOverride,
  setAutoApproval,
  type ApprovalOverrideSetting,
  type AutoApprovalSetting,
  getGovernanceApprovalTemplates,
  setGovernanceApprovalTemplates,
  type GovernanceApprovalTemplates,
  getTenantSync,
  runTenantSync,
  updateFeatureSettings,
  type ApprovalPolicy,
  type FeatureSettings,
  type GovernanceSettings,
  type TenantSyncRun,
  type TenantSyncStatus,
} from '@/lib/api/governance'
import { getCertificationDemo } from '@/lib/api/certification-demo'
import { forgetGroupViewSwitch } from '@/components/shared/group-name-button'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Health, Principal } from '@/lib/api/types'
import { isAuthConfigured } from '@/lib/auth/msal-config'
import { featureFlags } from '@/lib/config'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { GovernancePage, InfoTip, LoadingRows, errorText } from '@/components/shared/governance/kit-page'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'
import { CertificationDemoSection } from '@/components/shared/governance/certification-demo-section'
import { LockSettingsSection } from '@/components/shared/governance/lock-settings-section'
import {
  CreationRestrictionsPanel,
  InformationBarriersPanel,
  InitialApprovalsPanel,
} from '@/components/shared/governance/access-policies-section'
import { ControlledOwnershipSection } from '@/components/shared/governance/controlled-ownership-section'
import { holdLeave, resolveLeave, useBeforeUnloadGuard, useLeaveRequest, useUnsavedChanges } from '@/lib/unsaved-guard'
import { clearRequestedSettingsSection, requestedSettingsSection } from '@/lib/settings-section'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ sections */

type SectionId =
  | 'workspace-requests'
  | 'controlled-ownership'
  | 'information-barriers'
  | 'creation-restrictions'
  | 'initial-approvals'
  | 'access-requests'
  | 'workspace-renewal'
  | 'guest-lifecycle'
  | 'locking'
  | 'guest-access'
  | 'archive-migration'
  | 'tenant-sync'
  | 'connection'
  | 'display'
  | 'testing'

interface SectionDef {
  id: SectionId
  label: string
  icon: ComponentType<{ className?: string }>
  description: string
}

const GROUPS: { label: string; sections: SectionDef[] }[] = [
  {
    label: 'Workspace governance',
    sections: [
      { id: 'workspace-requests', label: 'Workspace requests', icon: FilePlus2, description: 'Override Approval, governance approval by template, and accounts that can’t be nominated.' },
      { id: 'controlled-ownership', label: 'Controlled Ownership', icon: ShieldCheck, description: 'Which workspaces have the Technical Owner as their only Microsoft 365 owner.' },
      { id: 'information-barriers', label: 'Information Barriers', icon: ShieldAlert, description: 'Segments and the barriers that keep them apart.' },
      { id: 'creation-restrictions', label: 'Creation & access restrictions', icon: Lock, description: 'Entra groups whose members may not create or access some templates.' },
      { id: 'initial-approvals', label: 'Initial governance approval', icon: ClipboardCheck, description: 'An approval before the Business Owners’, by division and template.' },
      { id: 'access-requests', label: 'Access requests & approvals', icon: UserCheck, description: 'Who approves access to registered workspaces, and when requests expire.' },
    ],
  },
  {
    label: 'Lifecycle management',
    sections: [
      { id: 'workspace-renewal', label: 'Workspace renewal & recertification', icon: CalendarCheck, description: 'Certification intervals by classification, notices, escalation and locking.' },
      { id: 'guest-lifecycle', label: 'Guest lifecycle', icon: UserRoundCheck, description: 'Guest renewal, invitations, inactivity, recovery, domains and escalation.' },
      { id: 'locking', label: 'Locking & Service Desk', icon: LockKeyhole, description: 'Unlock periods, remediation deadlines and the Service Desk instructions.' },
    ],
  },
  {
    label: 'External collaboration',
    sections: [{ id: 'guest-access', label: 'Guest access & domains', icon: Globe, description: 'Which guest domains are allowed, and whether requests ask for partner domains.' }],
  },
  {
    label: 'Platform',
    sections: [
      { id: 'archive-migration', label: 'Archive & migration', icon: Archive, description: 'Microsoft 365 Archive, Blob Archive and migration modes.' },
      { id: 'tenant-sync', label: 'Tenant sync', icon: RefreshCw, description: 'Keeps every workspace true to Microsoft 365.' },
      { id: 'connection', label: 'Connection & diagnostics', icon: Activity, description: 'What this deployment is connected to. Read-only: each item names the setting that changes it.' },
      { id: 'display', label: 'Display & features', icon: SlidersHorizontal, description: 'Features switched on for everyone.' },
    ],
  },
  {
    label: 'Testing & demonstration',
    sections: [{ id: 'testing', label: 'Testing & demonstration', icon: FlaskConical, description: 'Only in testing and demonstration environments; never production.' }],
  },
]

const ALL: SectionDef[] = GROUPS.flatMap((g) => g.sections)
const groupOf = (id: SectionId) => GROUPS.find((g) => g.sections.some((s) => s.id === id))?.label ?? ''

/** The section named in the address (`?view=settings&section=…`), or asked for by another page. */
function initialSection(): SectionId {
  const requested = requestedSettingsSection()
  let wanted = requested
  if (!wanted && typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    if (params.get('view') === 'settings') wanted = params.get('section')
  }
  return (ALL.find((s) => s.id === wanted)?.id ?? ALL[0].id) as SectionId
}

/** Keeps the section in the address, so a reload or a link reopens it. History gains no entry. */
function writeAddress(id: SectionId) {
  const url = new URL(window.location.href)
  url.searchParams.set('view', 'settings')
  url.searchParams.set('section', id)
  url.searchParams.delete('item')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
}

/* ------------------------------------------------------------------ building blocks */

function Row({
  label,
  tip,
  children,
}: {
  label: string
  /** What it means and which setting changes it. */
  tip: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border/70 px-4 py-2.5 first:border-t-0">
      <span className="flex items-center gap-1.5 text-sm text-foreground">
        {label}
        <InfoTip label={`About ${label.toLowerCase()}`}>{tip}</InfoTip>
      </span>
      <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 text-sm text-muted-foreground">{children}</span>
    </div>
  )
}

function Flag({ on, onText = 'On', offText = 'Off', offTone = 'neutral' }: { on: boolean | null | undefined; onText?: string; offText?: string; offTone?: Tone }) {
  if (on == null) return <span>—</span>
  return <ToneBadge tone={on ? 'success' : offTone}>{on ? onText : offText}</ToneBadge>
}

function Card({ title, description, children, testId }: { title: string; description?: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label={title} data-testid={testId}>
      <header className="flex flex-col px-4 pt-3 pb-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </header>
      <div className="flex flex-col border-t border-border/70">{children}</div>
    </section>
  )
}

/** A section's Save and Discard. A reason field shows when the endpoints need one. */
function SaveDiscard({
  changed,
  busy,
  onSave,
  onDiscard,
  error,
  message,
  reason,
  setReason,
  minReason = 0,
  reasonLabel,
  invalid,
}: {
  changed: boolean
  busy: boolean
  onSave: () => void
  onDiscard: () => void
  error: string | null
  message: string | null
  reason?: string
  setReason?: (v: string) => void
  minReason?: number
  reasonLabel?: string
  /** A problem with the draft that stops saving, in words. */
  invalid?: string | null
}) {
  const needsReason = setReason !== undefined && minReason > 0
  const short = needsReason && (reason ?? '').trim().length < minReason
  return (
    <div className="flex flex-col gap-2 border-t border-border/70 px-4 py-3" data-testid="section-save-bar">
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      {invalid && changed && <p className="text-xs text-destructive">{invalid}</p>}
      {message && !changed && <p className="text-xs text-success" role="status">{message}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {needsReason && changed && (
          <Input
            className="h-8 w-80 max-w-full text-xs"
            value={reason}
            onChange={(e) => setReason?.(e.target.value)}
            placeholder={`Reason (at least ${minReason} characters)`}
            aria-label={reasonLabel ?? 'Reason for the change'}
            data-testid="section-reason"
          />
        )}
        <Button size="sm" variant="outline" disabled={!changed || busy} onClick={onDiscard} data-testid="section-discard">
          Discard
        </Button>
        <Button size="sm" disabled={!changed || busy || short || Boolean(invalid)} onClick={onSave} data-testid="section-save">
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  )
}

const selectCls = 'h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground'

/** The feature settings, read once per section. */
function useFeatures() {
  const [features, setFeatures] = useState<FeatureSettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getFeatureSettings(controller.signal)
      .then(setFeatures)
      .catch((e) => !controller.signal.aborted && setLoadError(errorText(e, "Couldn't load the settings.")))
    return () => controller.abort()
  }, [])
  return { features, setFeatures, loadError }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/* ------------------------------------------------------------------ the page */

export function SettingsPage({ navigate }: { navigate: Navigate }) {
  const [section, setSection] = useState<SectionId>(initialSection)
  const [testingOffered, setTestingOffered] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const leave = useLeaveRequest()
  useBeforeUnloadGuard()

  // Testing & demonstration shows only where its controls are offered (never production).
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    Promise.allSettled([getAutoApproval(controller.signal), getCertificationDemo('', controller.signal)]).then(([a, d]) => {
      if (controller.signal.aborted) return
      const auto = a.status === 'fulfilled' && a.value.available && a.value.canChange
      const demo = d.status === 'fulfilled' && d.value.available && d.value.canUse
      setTestingOffered(Boolean(auto || demo))
    })
    return () => controller.abort()
  }, [])

  const groups = useMemo(() => GROUPS.filter((g) => testingOffered || g.label !== 'Testing & demonstration'), [testingOffered])
  const visible = useMemo(() => groups.flatMap((g) => g.sections), [groups])
  const current = visible.find((s) => s.id === section) ?? ALL.find((s) => s.id === section)!

  useEffect(() => writeAddress(section), [section])
  useEffect(() => clearRequestedSettingsSection(), [])

  const choose = useCallback((id: SectionId) => {
    if (holdLeave(() => setSection(id))) return
    setSection(id)
  }, [])

  const refresh = () => {
    if (holdLeave(() => setReloadKey((k) => k + 1))) return
    setReloadKey((k) => k + 1)
  }

  const Icon = current.icon
  return (
    <GovernancePage
      title="Settings"
      description="Service configuration for this deployment. Service Administrators only. Each section saves on its own."
      actions={
        <Button variant="outline" size="sm" onClick={refresh} data-testid="settings-refresh">
          <RefreshCw data-icon="inline-start" /> Refresh
        </Button>
      }
      testId="settings-page"
    >
      <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-start">
        {/* Narrow screens: the sections as a drop-down above the content. */}
        <label className="flex flex-col gap-1 min-[900px]:hidden">
          <span className="text-xs font-medium text-muted-foreground">Section</span>
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={section}
            onChange={(e) => choose(e.target.value as SectionId)}
            aria-label="Settings section"
            data-testid="settings-section-select"
          >
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {leave.keys.includes(s.id) ? ' •' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <nav
          aria-label="Settings sections"
          className="hidden w-64 shrink-0 flex-col gap-3 rounded-lg border border-border/70 bg-card p-2 shadow-xs min-[900px]:sticky min-[900px]:top-4 min-[900px]:flex"
          data-testid="settings-nav"
        >
          {groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-0.5">
              <span className="px-2 pt-1 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</span>
              {g.sections.map((s) => {
                const SIcon = s.icon
                const active = s.id === section
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => choose(s.id)}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`settings-nav-${s.id}`}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                      active ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted',
                    )}
                  >
                    <SIcon className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    {leave.keys.includes(s.id) && (
                      <span className="size-2 shrink-0 rounded-full bg-warning" aria-label="Unsaved changes" title="Unsaved changes" />
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-4" data-testid={`settings-section-${current.id}`}>
          <header className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Icon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">{groupOf(current.id)}</span>
              <h2 className="text-lg font-semibold text-foreground" data-testid="settings-section-title">{current.label}</h2>
              <p className="text-xs text-muted-foreground">{current.description}</p>
            </div>
          </header>
          {isApiConfigured ? (
            <SectionBody key={`${current.id}-${reloadKey}`} id={current.id} navigate={navigate} choose={choose} />
          ) : (
            <ConnectionSection />
          )}
        </div>
      </div>

      <Dialog open={leave.asking} onOpenChange={(open) => !open && resolveLeave(false)}>
        <DialogContent className="sm:max-w-md" data-testid="unsaved-changes-dialog">
          <DialogHeader>
            <DialogTitle>Unsaved changes</DialogTitle>
            <DialogDescription>
              {leave.dirty.length ? `${leave.dirty.join(', ')} ${leave.dirty.length === 1 ? 'has' : 'have'} changes that aren’t saved.` : 'Some changes aren’t saved.'}{' '}
              Leave without saving them?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => resolveLeave(false)} data-testid="unsaved-stay">
              Stay
            </Button>
            <Button variant="destructive" onClick={() => resolveLeave(true)} data-testid="unsaved-discard">
              Discard and leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </GovernancePage>
  )
}

function SectionBody({ id, navigate, choose }: { id: SectionId; navigate: Navigate; choose: (id: SectionId) => void }) {
  switch (id) {
    case 'workspace-requests':
      return <WorkspaceRequestsSection />
    case 'controlled-ownership':
      return <ControlledOwnershipSection onOpenReconciliation={() => navigate('ownership-reconciliation')} />
    case 'information-barriers':
      return <InformationBarriersPanel />
    case 'creation-restrictions':
      return <CreationRestrictionsPanel />
    case 'initial-approvals':
      return <InitialApprovalsPanel />
    case 'access-requests':
      return <AccessRequestsSection />
    case 'workspace-renewal':
      return <LifecyclePolicySection part="workspace" />
    case 'guest-lifecycle':
      return (
        <>
          <LifecyclePolicySection part="guest" />
          <p className="text-xs text-muted-foreground">
            Whether guests are also limited to each workspace’s approved domains is in{' '}
            <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => choose('guest-access')}>
              Guest access &amp; domains
            </button>
            .
          </p>
        </>
      )
    case 'locking':
      return <LockSettingsSection />
    case 'guest-access':
      return <GuestAccessSection choose={choose} />
    case 'archive-migration':
      return <ArchiveMigrationSection />
    case 'tenant-sync':
      return <TenantSyncSection />
    case 'connection':
      return <ConnectionSection />
    case 'display':
      return <DisplaySection />
    case 'testing':
      return (
        <>
          <AutoApprovalSection />
          <CertificationDemoSection />
        </>
      )
  }
}

/* ------------------------------------------------------------------ Workspace requests */

/** Override Approval and governance approval by template (one reason, saved in order), and the nomination exclusions. */
function WorkspaceRequestsSection() {
  const [override, setOverride] = useState<ApprovalOverrideSetting | null>(null)
  const [templates, setTemplates] = useState<GovernanceApprovalTemplates | null>(null)
  const [overrideOn, setOverrideOn] = useState<boolean | null>(null)
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.allSettled([getApprovalOverride(controller.signal), getGovernanceApprovalTemplates(controller.signal)]).then(([o, t]) => {
      if (controller.signal.aborted) return
      if (o.status === 'fulfilled') setOverride(o.value)
      if (t.status === 'fulfilled') setTemplates(t.value)
      const failed = [o, t].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
      if (failed) setError(errorText(failed.reason, "Couldn't load some settings."))
    })
    return () => controller.abort()
  }, [])

  const savedTemplates = templates?.templates.filter((t) => t.governanceApproval).map((t) => t.template) ?? []
  const overrideChanged = override !== null && overrideOn !== null && overrideOn !== override.enabled
  const templatesChanged = chosen !== null && !same([...chosen].sort(), [...savedTemplates].sort())
  const changed = overrideChanged || templatesChanged
  useUnsavedChanges('workspace-requests', 'Workspace requests', changed)
  const minReason = Math.max(override?.minJustification ?? 10, templates?.minReason ?? 10)

  const discard = () => {
    setOverrideOn(null)
    setChosen(null)
    setReason('')
    setError(null)
  }
  const save = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    const done: string[] = []
    try {
      if (overrideChanged && overrideOn !== null) {
        setOverride(await setApprovalOverride(overrideOn, reason.trim()))
        setOverrideOn(null)
        done.push('Override Approval')
      }
      if (templatesChanged && chosen) {
        setTemplates(await setGovernanceApprovalTemplates(chosen, reason.trim()))
        setChosen(null)
        done.push('governance approval templates')
      }
      setReason('')
      setMessage(`Saved: ${done.join(' and ')}. Applies to new requests.`)
    } catch (e) {
      setError(`${done.length ? `Saved ${done.join(' and ')}; then ` : ''}${errorText(e, "couldn't save the change.")}`)
    } finally {
      setBusy(false)
    }
  }

  const canChange = Boolean(override?.canChange || templates?.canChange)
  return (
    <>
      <Card title="Approvals for new workspaces" testId="workspace-requests">
        {!override && !templates && !error && <div className="p-4"><LoadingRows rows={2} /></div>}
        {override && (
          <Row
            label="Override Approval (new workspaces and guests)"
            tip={
              'For demonstrations and exceptional administrative cases: a Service Administrator may approve a waiting request without its ' +
              'approvers, with a written justification. The request history shows "Approved by Override" with the administrator, ' +
              'justification and time. Only the approval is bypassed; sponsorship, ownership, policy and provisioning checks still apply. ' +
              'Off by default in production; on by default in UAT.'
            }
          >
            {!override.configured && <span className="text-xs">Default for this environment</span>}
            <Switch
              checked={overrideOn ?? override.enabled}
              disabled={busy || !override.canChange}
              onCheckedChange={(v: boolean) => setOverrideOn(v === override.enabled ? null : v)}
              aria-label="Override Approval"
              data-testid="setting-approval-override"
            />
          </Row>
        )}
        {templates && (
          <Row
            label="Governance approval by workspace template"
            tip={
              'Workspace templates chosen here need a Governance approval after the Primary and Secondary Business Owners have approved. ' +
              'A delegated Workspace Approver for the division or workspace decides it; never the requester or a nominee who approved, ' +
              'and not an administrator as such. Applies to new requests only. None are chosen by default.'
            }
          >
            <ToggleGroup
              multiple
              variant="outline"
              size="sm"
              value={chosen ?? savedTemplates}
              onValueChange={(v: string[]) => setChosen(v)}
              disabled={busy || !templates.canChange}
              aria-label="Workspace templates needing governance approval"
              data-testid="setting-governance-templates"
              className="flex-wrap justify-end"
            >
              {templates.templates.map((t) => (
                <ToggleGroupItem key={t.template} value={t.template} aria-label={t.template}>
                  {t.template}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
        )}
        {canChange && (
          <SaveDiscard
            changed={changed}
            busy={busy}
            onSave={() => void save()}
            onDiscard={discard}
            error={error}
            message={message}
            reason={reason}
            setReason={setReason}
            minReason={minReason}
            reasonLabel="Reason for changing workspace request settings"
          />
        )}
      </Card>
      <Card
        title="Nomination exclusions"
        description="Each change applies at once, with its own reason, and is recorded in the audit log."
        testId="nomination-exclusions-card"
      >
        <NominationExclusionsRow />
      </Card>
    </>
  )
}

/* ------------------------------------------------------------------ Access requests & approvals */

const DIVISION_MODES: { value: ApprovalPolicy['divisionApprovals']; label: string }[] = [
  { value: 'escalation', label: 'Only when no other owner can decide' },
  { value: 'additional', label: 'As well as the owners' },
  { value: 'off', label: 'Never' },
]

interface AccessDraft {
  ownerApprovals: 1 | 2
  twoOwnerLabels: string[]
  divisionApprovals: ApprovalPolicy['divisionApprovals']
  accessRequestExpiryDays: number
}

const accessOf = (f: FeatureSettings): AccessDraft => ({
  ownerApprovals: f.approvalPolicy?.ownerApprovals ?? 1,
  twoOwnerLabels: f.approvalPolicy?.twoOwnerLabels ?? [],
  divisionApprovals: f.approvalPolicy?.divisionApprovals ?? 'escalation',
  accessRequestExpiryDays: f.accessRequestExpiryDays ?? 30,
})

function AccessRequestsSection() {
  const { features, setFeatures, loadError } = useFeatures()
  const [draft, setDraft] = useState<AccessDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const saved = features ? accessOf(features) : null
  const value = draft ?? saved
  const changed = Boolean(draft && saved && !same(draft, saved))
  useUnsavedChanges('access-requests', 'Access requests & approvals', changed)

  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setFeatures(
        await updateFeatureSettings({
          approvalPolicy: { ownerApprovals: draft.ownerApprovals, twoOwnerLabels: draft.twoOwnerLabels, divisionApprovals: draft.divisionApprovals },
          accessRequestExpiryDays: draft.accessRequestExpiryDays,
        }),
      )
      setDraft(null)
      setMessage('Saved. Applies to access requests raised from now on.')
    } catch (e) {
      setError(errorText(e, "Couldn't save the settings."))
    } finally {
      setBusy(false)
    }
  }

  if (!features || !value) return loadError ? <p className="text-xs text-destructive" role="alert">{loadError}</p> : <LoadingRows rows={3} />
  const set = (p: Partial<AccessDraft>) => setDraft({ ...value, ...p })
  const disabled = busy || !features.canChange
  const labels = Array.from(new Set([...Object.keys(features.certificationMonths ?? {}), ...value.twoOwnerLabels]))
  return (
    <Card title="Who approves access" testId="access-requests">
      <Row
        label="Owner approvals for access"
        tip="A workspace's owners approve access to it; no approver role is needed. Ownership is read from Microsoft 365 when they decide, so new owners can decide at once and removed owners can't. With two, two different owners must approve. Nobody approves their own request, and administrators aren't approvers by default."
      >
        <select
          className={selectCls}
          value={value.ownerApprovals}
          disabled={disabled}
          onChange={(e) => set({ ownerApprovals: Number(e.target.value) as 1 | 2 })}
          aria-label="Owner approvals for access"
          data-testid="setting-owner-approvals"
        >
          <option value={1}>One owner</option>
          <option value={2}>Two owners</option>
        </select>
      </Row>
      {value.ownerApprovals === 1 && labels.length > 0 && (
        <Row
          label="Two owners for these labels"
          tip="Sites with these sensitivity labels need two different owners' approval even though one is the rule. With only one other owner, the second approval goes to a delegated approver if the policy below allows it."
        >
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            value={value.twoOwnerLabels}
            onValueChange={(v: string[]) => set({ twoOwnerLabels: v })}
            disabled={disabled}
            aria-label="Sensitivity labels needing two owners"
            className="flex-wrap justify-end"
            data-testid="setting-two-owner-labels"
          >
            {labels.map((label) => (
              <ToggleGroupItem key={label} value={label} className="px-2 text-xs">
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Row>
      )}
      <Row
        label="Delegated approvers decide"
        tip="Delegated approvers are people given the Workspace Approver role for a division or a workspace (Identity, Roles & Licensing); it can't be given tenant-wide. They always decide the governance approval of sensitive workspaces. Here: whether they also step in when a site has no other owner who can decide, or approve every request after the owners. A request nobody can approve is refused when it's raised."
      >
        <select
          className={selectCls}
          value={value.divisionApprovals}
          disabled={disabled}
          onChange={(e) => set({ divisionApprovals: e.target.value as ApprovalPolicy['divisionApprovals'] })}
          aria-label="Delegated approvers decide"
          data-testid="setting-division-approvals"
        >
          {DIVISION_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </Row>
      <Row
        label="Access requests expire after"
        tip="An access request nobody decides in this time expires: nothing is granted and the requester can submit it again. Approvers are reminded three days before. Applies to requests raised from now on. This is not how long granted access lasts."
      >
        <select
          className={selectCls}
          value={value.accessRequestExpiryDays}
          disabled={disabled}
          onChange={(e) => set({ accessRequestExpiryDays: Number(e.target.value) })}
          aria-label="Access requests expire after"
          data-testid="setting-access-request-expiry"
        >
          {[7, 14, 30, 60, 90, 0].map((d) => (
            <option key={d} value={d}>
              {d ? `${d} days` : 'Never'}
            </option>
          ))}
        </select>
      </Row>
      {features.canChange && (
        <SaveDiscard changed={changed} busy={busy} onSave={() => void save()} onDiscard={() => setDraft(null)} error={error} message={message} />
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ Guest access & domains */

function GuestAccessSection({ choose }: { choose: (id: SectionId) => void }) {
  const { features, setFeatures, loadError } = useFeatures()
  const [draft, setDraft] = useState<{ guestDomainPolicy: 'tenant' | 'approved'; askPartnerDomains: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const saved = features ? { guestDomainPolicy: features.guestDomainPolicy ?? 'approved', askPartnerDomains: features.askPartnerDomains } : null
  const value = draft ?? saved
  const changed = Boolean(draft && saved && !same(draft, saved))
  useUnsavedChanges('guest-access', 'Guest access & domains', changed)

  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setFeatures(await updateFeatureSettings(draft))
      setDraft(null)
      setMessage('Saved. Applies to new requests straight away.')
    } catch (e) {
      setError(errorText(e, "Couldn't save the settings."))
    } finally {
      setBusy(false)
    }
  }

  if (!features || !value) return loadError ? <p className="text-xs text-destructive" role="alert">{loadError}</p> : <LoadingRows rows={2} />
  const disabled = busy || !features.canChange
  return (
    <>
      <Card title="Guests in workspaces" testId="guest-access">
        <Row
          label="Guest access domains"
          tip="Which guest domains are allowed. Microsoft 365 tenant policies: your tenant's external sharing, domain allow and block lists and Conditional Access decide; RENORYS adds no domain restriction. Approved domains: RENORYS also limits guests to each workspace's approved domains. Either way guests are existing Entra guests only, for External Collaboration workspaces only, with the same approval. RENORYS never changes a Microsoft 365 policy or sharing setting."
        >
          <select
            className={selectCls}
            value={value.guestDomainPolicy}
            disabled={disabled}
            onChange={(e) => setDraft({ ...value, guestDomainPolicy: e.target.value as 'tenant' | 'approved' })}
            aria-label="Guest access domains"
            data-testid="setting-guest-domain-policy"
          >
            <option value="tenant">Use Microsoft 365 tenant policies</option>
            <option value="approved">Restrict to approved domains</option>
          </select>
        </Row>
        <Row
          label="Ask for partner domains"
          tip='External Collaboration: ask "Which partner domains should be allowed?". Off: no new domains are named and content is shared with existing guest users only.'
        >
          <span className="text-xs">{value.askPartnerDomains ? 'Asked' : 'Hidden'}</span>
          <Switch
            checked={value.askPartnerDomains}
            disabled={disabled}
            onCheckedChange={(on: boolean) => setDraft({ ...value, askPartnerDomains: on })}
            aria-label="Ask for partner domains"
            data-testid="setting-ask-partner-domains"
          />
        </Row>
        {features.canChange && (
          <SaveDiscard changed={changed} busy={busy} onSave={() => void save()} onDiscard={() => setDraft(null)} error={error} message={message} />
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        The domains guests may be invited from at all (allowed and blocked) are part of{' '}
        <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => choose('guest-lifecycle')}>
          Guest lifecycle
        </button>
        .
      </p>
    </>
  )
}

/* ------------------------------------------------------------------ Display & features */

function DisplaySection() {
  const { features, setFeatures, loadError } = useFeatures()
  const [draft, setDraft] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const saved = features ? features.enhancedGroupView === true : null
  const changed = draft !== null && saved !== null && draft !== saved
  useUnsavedChanges('display', 'Display & features', changed)

  const save = async () => {
    if (draft === null) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setFeatures(await updateFeatureSettings({ enhancedGroupView: draft }))
      forgetGroupViewSwitch()
      setDraft(null)
      setMessage('Saved. Pages pick it up within a minute.')
    } catch (e) {
      setError(errorText(e, "Couldn't save the setting."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Features" description="Switched on for everyone. Your theme is chosen in your account menu." testId="display-features">
      {!features && !loadError && <div className="p-4"><LoadingRows rows={1} /></div>}
      {loadError && <p className="px-4 py-2 text-xs text-destructive" role="alert">{loadError}</p>}
      {features && (
        <Row
          label="Enhanced group view"
          tip="Group names in Manage Workspaces open the group's members and owners; the group dialog shows when Microsoft 365 was read and has Refresh; reopening a group within 30 s reuses the last read. Off: group names and the dialog work as before and every read goes to Microsoft 365."
        >
          <span className="text-xs">{(draft ?? saved) ? 'On' : 'Off'}</span>
          <Switch
            checked={(draft ?? saved) === true}
            disabled={busy || !features.canChange}
            onCheckedChange={(on: boolean) => setDraft(on === saved ? null : on)}
            aria-label="Enhanced group view"
            data-testid="setting-enhanced-group-view"
          />
        </Row>
      )}
      <Row label="Live summary panel" tip="NEXT_PUBLIC_LIVE_SUMMARY_ENABLED: the panel beside the create-workspace conversation. Set at build time.">
        <Flag on={featureFlags.liveSummaryEnabled} />
      </Row>
      {features?.canChange && (
        <SaveDiscard changed={changed} busy={busy} onSave={() => void save()} onDiscard={() => setDraft(null)} error={error} message={message} />
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ Testing & demonstration */

/** Approve new workspace requests automatically. Offered only where the environment allows it (never production). */
function AutoApprovalSection() {
  const [setting, setSetting] = useState<AutoApprovalSetting | null>(null)
  const [pending, setPending] = useState<boolean | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getAutoApproval(controller.signal)
      .then(setSetting)
      .catch(() => undefined) // not offered
    return () => controller.abort()
  }, [])

  const changed = pending !== null && setting !== null && pending !== setting.enabled
  useUnsavedChanges('testing', 'Testing & demonstration', changed)

  const save = async () => {
    if (pending === null) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setSetting(await setAutoApproval(pending, reason.trim()))
      setPending(null)
      setReason('')
      setMessage('Saved. Applies to requests submitted from now on.')
    } catch (e) {
      setError(errorText(e, "Couldn't change automatic approval."))
    } finally {
      setBusy(false)
    }
  }

  if (!setting?.available || !setting.canChange) return null
  return (
    <Card title="Automatic approval" testId="auto-approval">
      <Row
        label="Approve new workspaces automatically"
        tip={
          'For testing and demonstrations only; not available in production. While on, a new workspace request is approved at once and ' +
          'provisioned without its Business Owners or a governance approver deciding. It is recorded as "Testing/Demo – Auto-approved" ' +
          'in the request history and audit log, and everyone involved is told no action is needed. While off, the Primary and then the ' +
          'Secondary Business Owner approve as usual. Requests already waiting are not affected.'
        }
      >
        <Switch
          checked={pending ?? setting.enabled}
          disabled={busy}
          onCheckedChange={(v: boolean) => setPending(v === setting.enabled ? null : v)}
          aria-label="Testing and Demonstration: approve new workspaces automatically"
          data-testid="setting-auto-approval"
        />
      </Row>
      <SaveDiscard
        changed={changed}
        busy={busy}
        onSave={() => void save()}
        onDiscard={() => {
          setPending(null)
          setReason('')
        }}
        error={error}
        message={message}
        reason={reason}
        setReason={setReason}
        minReason={10}
        reasonLabel="Reason for changing automatic approval"
      />
    </Card>
  )
}

/* ------------------------------------------------------------------ Connection & diagnostics */

interface Loaded {
  health: Health | null
  settings: GovernanceSettings | null
  me: Principal | null
}

function ConnectionSection() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    // Each read stands alone: one failing shouldn't hide the others.
    Promise.allSettled([getHealth(controller.signal), getGovernanceSettings(controller.signal), getMe(controller.signal)]).then(([h, s, m]) => {
      if (controller.signal.aborted) return
      setLoaded({
        health: h.status === 'fulfilled' ? h.value : null,
        settings: s.status === 'fulfilled' ? s.value : null,
        me: m.status === 'fulfilled' ? m.value : null,
      })
      const failed = [h, s].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
      setError(failed ? errorText(failed.reason, "Couldn't read the service's configuration.") : null)
      setLoading(false)
    })
    return () => controller.abort()
  }, [])

  const health = loaded?.health ?? null
  const s = loaded?.settings ?? null
  const reachable = health !== null
  return (
    <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2" data-testid="connection-diagnostics">
      {error && <p className="text-xs text-destructive 2xl:col-span-2" role="alert">{error}</p>}
      <Card title="Connection" description="Where this app reads its data from, and who it thinks you are.">
        <Row label="Governance API" tip="NEXT_PUBLIC_POLARIS_API_URL, set at build time.">
          {isApiConfigured ? <span className="max-w-64 truncate font-mono text-xs">{API_BASE_URL}</span> : <ToneBadge tone="warning">Not configured</ToneBadge>}
        </Row>
        <Row label="Data source" tip="Live: read from the governance service. RENORYS never shows sample data in place of real data.">
          {!isApiConfigured ? (
            <ToneBadge tone="warning">None</ToneBadge>
          ) : loading && !loaded ? (
            <span>Checking…</span>
          ) : reachable ? (
            <ToneBadge tone="success">Live</ToneBadge>
          ) : (
            <ToneBadge tone="danger">Unreachable</ToneBadge>
          )}
        </Row>
        <Row label="Sign-in" tip="Microsoft Entra ID sign-in (NEXT_PUBLIC_AZURE_CLIENT_ID and NEXT_PUBLIC_AZURE_TENANT_ID). Without it, a development identity is used.">
          <Flag on={isAuthConfigured} onText="Entra ID" offText="Development identity" offTone="warning" />
        </Row>
        <Row label="Signed in as" tip="The identity sent with every request; used for audit records and approvals.">
          {loaded?.me ? `${loaded.me.displayName} (${loaded.me.upn})` : '—'}
        </Row>
        <Row label="Environment" tip="ENVIRONMENT on the service, and its version.">
          {health ? `${health.environment} · v${health.version}` : '—'}
        </Row>
        <Row label="Storage" tip="DATABASE_URL. In memory, state is lost when the service restarts.">
          {s ? (
            s.storage === 'postgres' ? (
              <Flag on={s.databaseReady} onText="Database" offText="Database unavailable" offTone="danger" />
            ) : (
              <ToneBadge tone="warning">In memory</ToneBadge>
            )
          ) : (
            '—'
          )}
        </Row>
      </Card>

      <Card title="Microsoft 365" description="What RENORYS can read and change in your tenant.">
        <Row label="App registration" tip="AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET. Needed to read users, groups and sites.">
          <Flag on={s?.graphCredentialsPresent} onText="Configured" offText="Not configured" offTone="warning" />
        </Row>
        <Row label="Provisioning" tip="GRAPH_ENABLED with the app registration. Off: workspaces are simulated and nothing is written to Microsoft 365.">
          <Flag on={s?.graphConfigured} onText="Writes to Microsoft 365" offText="Simulated" offTone="warning" />
        </Row>
        <Row label="SharePoint access" tip="SHAREPOINT_CERT_PATH (or PEM). Needed for site groups, permission scans and last activity.">
          <Flag on={s?.sharepointRestConfigured} onText="Certificate configured" offText="Not configured" />
        </Row>
        <Row label="Microsoft 365 Archive" tip="M365_ARCHIVE_ENABLED. The tenant must have Archive turned on first. The mode is in Archive & migration.">
          <Flag on={s?.m365ArchiveEnabled} />
          {s?.m365ArchiveEnabled && s.archiveSuggestAfterDays != null && <span className="text-xs">suggest after {s.archiveSuggestAfterDays} days idle</span>}
        </Row>
        <Row label="Email notifications" tip="NOTIFICATION_SENDER. Off: notifications appear in the app only.">
          <Flag on={s?.notificationSenderSet} onText="On" offText="In app only" />
        </Row>
        <Row label="Migration engine" tip="MIGRATION_EVENTS_TOPIC_ENDPOINT and key. Off: migrations can't be started. The mode is in Archive & migration.">
          <Flag on={s?.migrationEngineConfigured} onText="Connected" offText="Not connected" />
        </Row>
      </Card>

      <Card title="Governance" description="Labels, retention and who administers records.">
        <Row label="AI engine" tip="AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY and AZURE_OPENAI_DEPLOYMENT. Without all three, a built-in demo engine works from the source text only.">
          {s ? <ToneBadge tone={s.aiEngine === 'Azure OpenAI' ? 'success' : 'neutral'}>{s.aiEngine}</ToneBadge> : '—'}
        </Row>
        <Row label="Sensitivity labels mapped" tip="PURVIEW_LABEL_GUIDS (or the labels table). A classification with no label mapped is recorded as a control gap.">
          {s ? (s.sensitivityLabelsMapped.length ? s.sensitivityLabelsMapped.join(', ') : <ToneBadge tone="warning">None</ToneBadge>) : '—'}
        </Row>
        <Row label="Retention labels" tip="RETENTION_LABELS: workspace type = Purview retention label name.">
          {s ? (
            s.retentionLabels.length ? (
              <span className="text-right">{s.retentionLabels.map((r) => `${r.workspaceType}: ${r.label}`).join(' · ')}</span>
            ) : (
              <ToneBadge tone="warning">None</ToneBadge>
            )
          ) : (
            '—'
          )}
        </Row>
        <Row label="Records management divisions" tip="RECORDS_DIVISIONS: divisions whose DMS workspaces can declare records.">
          {s ? s.recordsDivisions.join(', ') || 'None' : '—'}
        </Row>
        <Row label="Governance admins" tip="GOVERNANCE_ADMINS: people who may remove record status and sign off any access review.">
          {s ? `${s.governanceAdmins} ${s.governanceAdmins === 1 ? 'person' : 'people'}` : '—'}
        </Row>
        <Row label="Access review validity" tip="How long an access sign-off counts before the workspace is due again.">
          {s ? `${s.accessReviewValidDays} days` : '—'}
        </Row>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ Archive & migration */

function ArchiveMigrationSection() {
  const configs = [ARCHIVE_MODE_ROWS, BLOB_ARCHIVE_MODE_ROWS, MIGRATION_MODE_ROWS]
  const [settings, setSettings] = useState<Record<string, ArchiveModeSetting>>({})
  const [loadedAll, setLoadedAll] = useState(false)
  const [draft, setDraft] = useState<Record<string, ArchiveMode>>({})
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.allSettled(configs.map((c) => c.get(controller.signal))).then((results) => {
      if (controller.signal.aborted) return
      const next: Record<string, ArchiveModeSetting> = {}
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') next[configs[i].id] = r.value // an older service doesn't offer every mode
      })
      setSettings(next)
      setLoadedAll(true)
    })
    return () => controller.abort()
  }, [])

  const changedIds = configs.filter((c) => draft[c.id] !== undefined && settings[c.id] && draft[c.id] !== settings[c.id].mode).map((c) => c.id)
  const changed = changedIds.length > 0
  useUnsavedChanges('archive-migration', 'Archive & migration', changed)

  const save = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    const done: string[] = []
    try {
      for (const c of configs) {
        if (!changedIds.includes(c.id)) continue
        const next = await c.set(draft[c.id], reason.trim())
        setSettings((s) => ({ ...s, [c.id]: next }))
        setDraft((d) => {
          const { [c.id]: _, ...rest } = d
          return rest
        })
        done.push(c.label)
      }
      setReason('')
      setMessage(`Saved: ${done.join(', ')}. Each page uses the new mode the next time it is opened.`)
    } catch (e) {
      setError(`${done.length ? `Saved ${done.join(', ')}; then ` : ''}${errorText(e, "couldn't save the change.")}`)
    } finally {
      setBusy(false)
    }
  }

  const anyChangeable = configs.some((c) => settings[c.id]?.canChange && settings[c.id].available.length > 1)
  return (
    <Card title="Modes" description="Live Mode is offered only where the deployment already allows it; this page can never switch it on." testId="archive-migration">
      {!loadedAll && <div className="p-4"><LoadingRows rows={3} /></div>}
      {configs.map((c) =>
        settings[c.id] ? (
          <ModeRows
            key={c.id}
            c={c}
            setting={settings[c.id]}
            value={draft[c.id] ?? settings[c.id].mode}
            busy={busy}
            onChange={(m) =>
              setDraft((d) => {
                const { [c.id]: _, ...rest } = d
                return m === settings[c.id].mode ? rest : { ...rest, [c.id]: m }
              })
            }
          />
        ) : null,
      )}
      {anyChangeable && (
        <SaveDiscard
          changed={changed}
          busy={busy}
          onSave={() => void save()}
          onDiscard={() => {
            setDraft({})
            setReason('')
          }}
          error={error}
          message={message}
          reason={reason}
          setReason={setReason}
          minReason={10}
          reasonLabel="Reason for changing the modes"
        />
      )}
    </Card>
  )
}

/** One mode: Disabled, Demonstration Mode or Live Mode, among those this deployment allows. The demonstration
 *  reset is an action (its own reason, applied at once), not part of the section's draft. */
function ModeRows({
  c,
  setting,
  value,
  busy,
  onChange,
}: {
  c: ModeRowsConfig
  setting: ArchiveModeSetting
  value: ArchiveMode
  busy: boolean
  onChange: (m: ArchiveMode) => void
}) {
  const [resetting, setResetting] = useState(false)
  const [resetReason, setResetReason] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const reset = async () => {
    setResetBusy(true)
    setError(null)
    setDone(null)
    try {
      const { removed } = await c.reset(resetReason.trim())
      const total = Object.values(removed).reduce((a, b) => a + b, 0)
      setDone(`Demonstration reset: ${total} simulated ${total === 1 ? 'record' : 'records'} removed. Nothing else changed.`)
      setResetting(false)
      setResetReason('')
    } catch (e) {
      setError(errorText(e, `Couldn't reset the ${c.demoName}.`))
    } finally {
      setResetBusy(false)
    }
  }

  return (
    <>
      <Row label={c.rowLabel} tip={c.tip}>
        {setting.canChange && setting.available.length > 1 ? (
          <select
            data-testid={`setting-${c.id}-mode`}
            aria-label={c.rowLabel}
            value={value}
            disabled={busy}
            onChange={(e) => onChange(e.target.value as ArchiveMode)}
            className={selectCls}
          >
            {setting.available.map((m) => (
              <option key={m} value={m}>
                {ARCHIVE_MODE_LABEL[m]}
              </option>
            ))}
          </select>
        ) : (
          <ToneBadge tone={setting.mode === 'live' ? 'success' : setting.mode === 'demo' ? 'warning' : 'neutral'}>
            {ARCHIVE_MODE_LABEL[setting.mode]}
          </ToneBadge>
        )}
      </Row>
      {setting.canChange && setting.demoAllowed && (
        <Row label={`Reset the ${c.demoName}`} tip={c.resetTip}>
          {error && <span className="text-xs text-destructive">{error}</span>}
          {done && <span className="text-xs text-success" role="status">{done}</span>}
          {!resetting ? (
            <Button size="sm" variant="outline" onClick={() => { setResetting(true); setDone(null) }} data-testid={`${c.id}-demo-reset`}>
              Reset…
            </Button>
          ) : (
            <>
              <input
                className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Reason (at least 10 characters)"
                aria-label={`Reason for resetting the ${c.demoName}`}
              />
              <Button
                size="sm"
                variant="destructive"
                onClick={reset}
                disabled={resetBusy || resetReason.trim().length < 10}
                data-testid={`${c.id}-demo-reset-confirm`}
              >
                Remove simulated records
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setResetting(false)} disabled={resetBusy}>
                Cancel
              </Button>
            </>
          )}
        </Row>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ nomination exclusions */

/** The nomination exclusion list: accounts a Service Administrator says can't be nominated as a
 *  Business Owner or Guest Sponsor. Shown to Service Administrators only (the service refuses others). */
function NominationExclusionsRow() {
  const [items, setItems] = useState<NominationExclusion[] | null>(null)
  const [person, setPerson] = useState<DirectoryPrincipal | null>(null)
  const [reason, setReason] = useState('')
  const [removing, setRemoving] = useState<NominationExclusion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getNominationExclusions(controller.signal)
      .then((r) => setItems(r.items))
      .catch(() => undefined) // not a Service Administrator
    return () => controller.abort()
  }, [])

  const run = async (action: () => Promise<{ items: NominationExclusion[] }>) => {
    setBusy(true)
    setError(null)
    try {
      setItems((await action()).items)
      setPerson(null)
      setRemoving(null)
      setReason('')
    } catch (e) {
      setError(errorText(e, "Couldn't change the exclusion list."))
    } finally {
      setBusy(false)
    }
  }

  if (items === null) return null
  return (
    <div className="px-4 py-2.5" data-testid="nomination-exclusions">
      <span className="flex items-center gap-1.5 text-sm text-foreground">
        Accounts that can’t be nominated as Business Owner or Guest Sponsor
        <InfoTip label="About the nomination exclusion list">
          {'Entra ID can’t tell shared mailboxes, service, automation and generic support accounts from people. Add them here, ' +
            'with a reason, and they can’t be chosen as a Business Owner or Guest Sponsor. External guests, disabled accounts, ' +
            'groups and applications are never offered anyway. This only affects nominations: workspace membership and group ' +
            'access are unchanged, and anyone who is already an owner or sponsor stays one and is flagged for review. Every ' +
            'change is recorded in the audit log.'}
        </InfoTip>
      </span>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">No account is excluded. Everyone in the organisation can be nominated.</p>
      ) : (
        <ul className="mt-1.5 flex flex-col gap-1 text-sm" data-testid="nomination-exclusion-list">
          {items.map((e) => (
            <li key={e.objectId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium text-foreground">{e.displayName}</span>
              <span className="text-xs text-muted-foreground">{e.upn} · {e.reason} · added by {e.addedBy}</span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRemoving(e); setPerson(null); setReason('') }}
                aria-label={`Remove ${e.displayName} from the exclusion list`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {removing ? (
          <span className="text-xs text-foreground">Allow {removing.displayName} to be nominated again:</span>
        ) : (
          <div className="w-64">
            <PrincipalPicker kinds={['user']} value={person} onChange={setPerson} label="Account to exclude"
              placeholder="Find the account to exclude…" />
          </div>
        )}
        {(person || removing) && (
          <>
            <input
              className="h-8 w-64 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={removing ? 'Reason (at least 10 characters)' : 'What this account is (at least 10 characters)'}
              aria-label="Reason for the exclusion change"
            />
            <Button size="sm" disabled={busy || reason.trim().length < 10}
              onClick={() => run(() => (removing
                ? removeNominationExclusion(removing.objectId, reason.trim())
                : addNominationExclusion(person!.email ?? person!.id, reason.trim())))}>
              {removing ? 'Remove' : 'Exclude'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setPerson(null); setRemoving(null); setReason('') }}>
              Cancel
            </Button>
          </>
        )}
        {error && <span className="text-xs text-destructive">{error}</span>}
      </div>
    </div>
  )
}

const ARCHIVE_MODE_LABEL: Record<ArchiveMode, string> = {
  disabled: 'Disabled',
  demo: 'Demonstration Mode',
  live: 'Live Mode',
}

type ModeRowsConfig = {
  /** Test-id stem: setting-<id>-mode, <id>-demo-reset. */
  id: string
  rowLabel: string
  /** Lower-case, for messages: "Microsoft 365 Archive mode". */
  label: string
  demoName: string
  tip: string
  resetTip: string
  saved: string
  get: (signal?: AbortSignal) => Promise<ArchiveModeSetting>
  set: (mode: ArchiveMode, reason: string) => Promise<ArchiveModeSetting>
  reset: (reason: string) => Promise<{ removed: Record<string, number> }>
}

const ARCHIVE_MODE_ROWS: ModeRowsConfig = {
  id: 'archive',
  rowLabel: 'Microsoft 365 Archive mode',
  label: 'Microsoft 365 Archive mode',
  demoName: 'archive demonstration',
  tip:
    'Disabled: archive and restore are off. Demonstration Mode: archive and restore of sites and files are simulated on ' +
    'Archive & Restore, labelled "Simulated", using your registered workspaces; nothing is archived in Microsoft 365, no ' +
    'archive charges apply and no one is emailed. Only for testing and demonstration environments. Live Mode: real ' +
    'Microsoft 365 Archive, offered only where the service already allows it (M365_ARCHIVE_ENABLED). Service ' +
    'Administrators change it, with a reason; every change is audited.',
  resetTip:
    'Removes every simulated archive, restore and file record, so the demonstration starts again. Real workspaces, ' +
    'the audit log and Microsoft 365 are not changed. Service Administrators only, with a reason; audited.',
  saved: 'Saved. Archive & Restore uses the new mode the next time it is opened.',
  get: getArchiveMode,
  set: setArchiveMode,
  reset: resetArchiveDemonstration,
}

const MIGRATION_MODE_ROWS: ModeRowsConfig = {
  id: 'migration',
  rowLabel: 'Migration mode',
  label: 'Migration mode',
  demoName: 'migration demonstration',
  tip:
    'Disabled: migrations can\'t be started. Demonstration Mode: Azure File Share and SharePoint migrations run on a ' +
    'simulated engine, with the real forms, stages, approvals and history, labelled "Simulated"; nothing is read from or ' +
    'written to a file share or SharePoint and no Azure processing runs. Only for testing and demonstration environments. ' +
    'Live Mode: the real migration engine, offered only where it is connected. Service Administrators change it, with a ' +
    'reason; every change is audited.',
  resetTip:
    'Removes every simulated migration record, so the demonstration starts again. Real migration history, workspaces, the ' +
    'audit log and Microsoft 365 are not changed. Service Administrators only, with a reason; audited.',
  saved: 'Saved. Migrations use the new mode the next time the page is opened.',
  get: getMigrationMode,
  set: setMigrationMode,
  reset: resetMigrationDemonstration,
}

const BLOB_ARCHIVE_MODE_ROWS: ModeRowsConfig = {
  id: 'blob-archive',
  rowLabel: 'Blob Archive mode',
  label: 'Blob Archive mode',
  demoName: 'Blob Archive demonstration',
  tip:
    'Disabled: Blob Archive can\'t be used. Demonstration Mode: archiving SharePoint files to Azure Blob storage and ' +
    'bringing them back are simulated on Archive & Restore, labelled "Simulated": the site\'s files are listed from ' +
    'SharePoint, but nothing is written to or removed from SharePoint and nothing is stored in Azure. Only for testing ' +
    'and demonstration environments. Live Mode: Blob Archive as it is, with the approved storage accounts. Service ' +
    'Administrators change it, with a reason; every change is audited.',
  resetTip:
    'Removes every simulated Blob Archive job and archived file, so the demonstration starts again. Real Blob Archive ' +
    'history, SharePoint, Azure storage and the audit log are not changed. Service Administrators only, with a reason; audited.',
  saved: 'Saved. Blob Archive uses the new mode the next time Archive & Restore is opened.',
  get: getBlobArchiveMode,
  set: setBlobArchiveMode,
  reset: resetBlobArchiveDemonstration,
}


/* ------------------------------------------------------------------ tenant sync */

function when(iso: string | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** What a run changed, in words; "No changes" when nothing did. */
function outcome(run: TenantSyncRun): string {
  if (run.error) return `Failed: ${run.error}`
  const parts = [
    run.deleted ? `${run.deleted} marked deleted` : '',
    run.restored ? `${run.restored} restored` : '',
    run.archiveChanged ? `${run.archiveChanged} archive change(s)` : '',
    run.retentionBound ? `${run.retentionBound} retention label(s) bound` : '',
    run.contentTypesAdded ? `${run.contentTypesAdded} content type gap(s) closed` : '',
  ].filter(Boolean)
  return `${run.checked ?? 0} workspaces checked · ${parts.length ? parts.join(' · ') : 'no changes'}`
}

/**
 * The tenant sync: when it last ran and what it found, and Sync now. It keeps
 * every workspace true to Microsoft 365 (deleted, restored, archived) and
 * closes retention and content-type gaps that SharePoint couldn't take at
 * creation.
 */
function TenantSyncSection() {
  const [status, setStatus] = useState<TenantSyncStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getTenantSync(controller.signal)
      .then(setStatus)
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the tenant sync.")))
    return () => controller.abort()
  }, [])

  const syncNow = () => {
    setSyncing(true)
    setError(null)
    runTenantSync()
      .then(setStatus)
      .catch((e) => setError(errorText(e, "The tenant sync couldn't run.")))
      .finally(() => setSyncing(false))
  }

  const last = status?.last ?? null
  return (
    <Card
      title="Tenant sync"
      description={`Keeps every workspace true to Microsoft 365 and closes gaps SharePoint couldn't take at creation. Runs every ${status?.scheduleMinutes ?? 10} minutes.`}
    >
      <Row label="Last run" tip="Scheduled runs and Sync now are both recorded; Sync now is also in the audit log.">
        {last ? (
          <span className="text-right">
            {when(last.finishedAt ?? last.startedAt)} · {last.trigger === 'manual' ? `manual, ${last.actor}` : 'scheduled'}
          </span>
        ) : (
          <span>{status ? 'Not run yet' : '—'}</span>
        )}
      </Row>
      <Row label="Result" tip="What the last run changed.">
        <span className="text-right" data-testid="tenant-sync-result">{last ? outcome(last) : '—'}</span>
      </Row>
      <Row label="Sync now" tip="Runs the same pass straight away. Usually under a minute.">
        {error && <span className="text-xs text-destructive">{error}</span>}
        <Button
          size="sm"
          variant="outline"
          onClick={syncNow}
          disabled={syncing || !status?.canRun || status?.running}
          data-testid="tenant-sync-now"
        >
          <RefreshCw data-icon="inline-start" className={syncing ? 'animate-spin' : undefined} />
          {syncing ? 'Syncing…' : 'Sync now'}
        </Button>
      </Row>
    </Card>
  )
}

