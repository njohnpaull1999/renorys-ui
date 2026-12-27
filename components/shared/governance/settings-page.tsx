'use client'

/**
 * Settings: what this PolarisX deployment is connected to and which features
 * are switched on, read from the service and the build. Mostly read-only —
 * each item names the setting that changes it. "Workspace requests" holds the
 * switches an administrator changes here, at run time (GET/PUT
 * /governance/features). No secret value is ever shown; the service reports
 * booleans, counts and names only.
 */

import { useCallback, useEffect, useState } from 'react'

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
import { forgetGroupViewSwitch } from '@/components/shared/group-name-button'
import { Button } from '@/components/ui/button'
import { RefreshCw } from 'lucide-react'
import type { Health, Principal } from '@/lib/api/types'
import { isAuthConfigured } from '@/lib/auth/msal-config'
import { featureFlags } from '@/lib/config'
import { Switch } from '@/components/ui/switch'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { UI_THEMES, setUiTheme, useThemeChoice, type ThemeChoice } from '@/components/ui-theme'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { GovernancePage, InfoTip, LoadingRows, RefreshButton, errorText } from '@/components/shared/governance/kit-page'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'
import { CertificationDemoSection } from '@/components/shared/governance/certification-demo-section'
import { LockSettingsSection } from '@/components/shared/governance/lock-settings-section'
import { AccessPoliciesSection } from '@/components/shared/governance/access-policies-section'

interface Loaded {
  health: Health | null
  settings: GovernanceSettings | null
  me: Principal | null
}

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

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label={title}>
      <header className="flex flex-col px-4 pt-3 pb-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </header>
      <div className="flex flex-col border-t border-border/70">{children}</div>
    </section>
  )
}

export function SettingsPage(_: { navigate: Navigate }) {
  const theme = useThemeChoice()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)

  const load = useCallback((signal?: AbortSignal) => {
    if (!isApiConfigured) return
    setLoading(true)
    // Each read stands alone: one failing shouldn't hide the others.
    Promise.allSettled([getHealth(signal), getGovernanceSettings(signal), getMe(signal)]).then(([h, s, m]) => {
      if (signal?.aborted) return
      setLoaded({
        health: h.status === 'fulfilled' ? h.value : null,
        settings: s.status === 'fulfilled' ? s.value : null,
        me: m.status === 'fulfilled' ? m.value : null,
      })
      const failed = [h, s].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
      setError(failed ? errorText(failed.reason, "Couldn't read the service's configuration.") : null)
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const health = loaded?.health ?? null
  const s = loaded?.settings ?? null
  const reachable = health !== null

  return (
    <GovernancePage
      title="Settings"
      description="What this deployment is connected to and which features are on. Read-only: each item names the setting that changes it."
      actions={<RefreshButton onClick={() => load()} loading={loading} />}
      error={error}
      testId="settings-page"
    >
      {loading && !loaded && <LoadingRows rows={5} />}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Section title="Connection" description="Where this app reads its data from, and who it thinks you are.">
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
        </Section>

        <Section title="Microsoft 365" description="What RENORYS can read and change in your tenant.">
          <Row label="App registration" tip="AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET. Needed to read users, groups and sites.">
            <Flag on={s?.graphCredentialsPresent} onText="Configured" offText="Not configured" offTone="warning" />
          </Row>
          <Row label="Provisioning" tip="GRAPH_ENABLED with the app registration. Off: workspaces are simulated and nothing is written to Microsoft 365.">
            <Flag on={s?.graphConfigured} onText="Writes to Microsoft 365" offText="Simulated" offTone="warning" />
          </Row>
          <Row label="SharePoint access" tip="SHAREPOINT_CERT_PATH (or PEM). Needed for site groups, permission scans and last activity.">
            <Flag on={s?.sharepointRestConfigured} onText="Certificate configured" offText="Not configured" />
          </Row>
          <Row label="Microsoft 365 Archive" tip="M365_ARCHIVE_ENABLED. The tenant must have Archive turned on first.">
            <Flag on={s?.m365ArchiveEnabled} />
            {s?.m365ArchiveEnabled && s.archiveSuggestAfterDays != null && <span className="text-xs">suggest after {s.archiveSuggestAfterDays} days idle</span>}
          </Row>
          <ArchiveModeRows />
          <BlobArchiveModeRows />
          <Row label="Email notifications" tip="NOTIFICATION_SENDER. Off: notifications appear in the app only.">
            <Flag on={s?.notificationSenderSet} onText="On" offText="In app only" />
          </Row>
          <Row label="Migration engine" tip="MIGRATION_EVENTS_TOPIC_ENDPOINT and key. Off: migrations can't be started.">
            <Flag on={s?.migrationEngineConfigured} onText="Connected" offText="Not connected" />
          </Row>
          <MigrationModeRows />
        </Section>

        <Section title="Governance" description="Labels, retention and who administers records.">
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
        </Section>

        <WorkspaceRequestSwitches />
        <TenantSyncSection />

        <Section title="This app" description="Build-time feature flags and your appearance preference.">
          <Row label="Live summary panel" tip="NEXT_PUBLIC_LIVE_SUMMARY_ENABLED: the panel beside the create-workspace conversation.">
            <Flag on={featureFlags.liveSummaryEnabled} />
          </Row>
          <Row label="Theme" tip="Saved in this browser only. Also in the account menu.">
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={theme ? [theme] : []}
              onValueChange={(v: string[]) => v[0] && setUiTheme(v[0] as ThemeChoice)}
              aria-label="Theme"
            >
              {UI_THEMES.map((t) => (
                <ToggleGroupItem key={t.id} value={t.id} aria-label={t.label} title={t.hint}>
                  {t.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
        </Section>
      </div>
      {isApiConfigured && <LockSettingsSection />}
      {isApiConfigured && <AccessPoliciesSection />}
      {isApiConfigured && <CertificationDemoSection />}
      {isApiConfigured && <LifecyclePolicySection />}
    </GovernancePage>
  )
}

/** Switches an administrator changes here; they apply to new requests at once. */
function WorkspaceRequestSwitches() {
  const [features, setFeatures] = useState<FeatureSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getFeatureSettings(controller.signal)
      .then(setFeatures)
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the setting.")))
    return () => controller.abort()
  }, [])

  const save = (changes: Parameters<typeof updateFeatureSettings>[0]) => {
    setSaving(true)
    setError(null)
    updateFeatureSettings(changes)
      .then((f) => {
        setFeatures(f)
        forgetGroupViewSwitch()
      })
      .catch((e) => setError(errorText(e, "Couldn't save the setting.")))
      .finally(() => setSaving(false))
  }
  const setAskPartnerDomains = (on: boolean) => save({ askPartnerDomains: on })

  return (
    <Section
      title="Workspace requests"
      description="Questions the create-workspace conversation asks. Changes apply to new requests straight away."
    >
      <Row
        label="Ask for partner domains"
        tip='External Collaboration: ask "Which partner domains should be allowed?". Off: no new domains are named and content is shared with existing guest users only.'
      >
        {error && <span className="text-xs text-destructive">{error}</span>}
        {!features && !error && <span>—</span>}
        {features && (
          <>
            <span className="text-xs">{features.askPartnerDomains ? 'Asked' : 'Hidden'}</span>
            <Switch
              checked={features.askPartnerDomains}
              disabled={saving || !features.canChange}
              onCheckedChange={(on: boolean) => setAskPartnerDomains(on)}
              aria-label="Ask for partner domains"
              data-testid="setting-ask-partner-domains"
            />
          </>
        )}
      </Row>
      <Row
        label="Enhanced group view"
        tip="Group names in Manage Workspaces open the group's members and owners; the group dialog shows when Microsoft 365 was read and has Refresh; reopening a group within 30 s reuses the last read. Off: group names and the dialog work as before and every read goes to Microsoft 365."
      >
        {features && (
          <>
            <span className="text-xs">{features.enhancedGroupView ? 'On' : 'Off'}</span>
            <Switch
              checked={features.enhancedGroupView === true}
              disabled={saving || !features.canChange}
              onCheckedChange={(on: boolean) => save({ enhancedGroupView: on })}
              aria-label="Enhanced group view"
              data-testid="setting-enhanced-group-view"
            />
          </>
        )}
      </Row>
      <Row
        label="Access requests expire after"
        tip="An access request nobody decides in this time expires: nothing is granted and the requester can submit it again. Approvers are reminded three days before. Applies to requests raised from now on. This is not how long granted access lasts."
      >
        {features && (
          <select
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            value={features.accessRequestExpiryDays ?? 30}
            disabled={saving || !features.canChange}
            onChange={(e) => save({ accessRequestExpiryDays: Number(e.target.value) })}
            aria-label="Access requests expire after"
            data-testid="setting-access-request-expiry"
          >
            {[7, 14, 30, 60, 90, 0].map((d) => (
              <option key={d} value={d}>
                {d ? `${d} days` : 'Never'}
              </option>
            ))}
          </select>
        )}
      </Row>
      <Row
        label="Guest access domains"
        tip="Which guest domains are allowed. Microsoft 365 tenant policies: your tenant's external sharing, domain allow and block lists and Conditional Access decide; RENORYS adds no domain restriction. Approved domains: RENORYS also limits guests to each workspace's approved domains. Either way guests are existing Entra guests only, for External Collaboration workspaces only, with the same approval. RENORYS never changes a Microsoft 365 policy or sharing setting."
      >
        {features && (
          <select
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            value={features.guestDomainPolicy ?? 'approved'}
            disabled={saving || !features.canChange}
            onChange={(e) => save({ guestDomainPolicy: e.target.value as 'tenant' | 'approved' })}
            aria-label="Guest access domains"
            data-testid="setting-guest-domain-policy"
          >
            <option value="tenant">Use Microsoft 365 tenant policies</option>
            <option value="approved">Restrict to approved domains</option>
          </select>
        )}
      </Row>
      <OverrideApprovalRow />
      <AutoApprovalRow />
      <NominationExclusionsRow />
      <GovernanceTemplatesRow />
      {features?.approvalPolicy && (
        <ApprovalPolicyRows
          policy={features.approvalPolicy}
          labels={Object.keys(features.certificationMonths ?? {})}
          disabled={saving || !features.canChange}
          save={(approvalPolicy) => save({ approvalPolicy })}
        />
      )}
      {features?.certificationMonths &&
        Object.entries(features.certificationMonths).map(([sensitivity, months]) => (
          <Row
            key={sensitivity}
            label={`Certify ${sensitivity} workspaces every`}
            tip="How long a certification lasts for workspaces of this sensitivity. A change applies at each workspace's next certification; dates already set stay."
          >
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              value={months}
              disabled={saving || !features.canChange}
              onChange={(e) => save({ certificationMonths: { [sensitivity]: Number(e.target.value) } })}
              aria-label={`Certification interval for ${sensitivity}`}
              data-testid={`setting-certification-${sensitivity.toLowerCase().replace(/ /g, '-')}`}
            >
              {Array.from(new Set([1, 2, 3, 4, 6, 8, 12, 18, 24, 36, months]))
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m} month{m === 1 ? '' : 's'}
                  </option>
                ))}
            </select>
          </Row>
        ))}
    </Section>
  )
}

const DIVISION_MODES: { value: ApprovalPolicy['divisionApprovals']; label: string }[] = [
  { value: 'escalation', label: 'Only when no other owner can decide' },
  { value: 'additional', label: 'As well as the owners' },
  { value: 'off', label: 'Never' },
]

/** Who approves access to registered workspaces. Owners always; delegated approvers by this policy. */
/** Override Approval: a Service Administrator switches it on or off, with a reason (audited). */
function OverrideApprovalRow() {
  const [setting, setSetting] = useState<ApprovalOverrideSetting | null>(null)
  const [pending, setPending] = useState<boolean | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getApprovalOverride(controller.signal)
      .then(setSetting)
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load Override Approval.")))
    return () => controller.abort()
  }, [])

  const apply = async () => {
    if (pending === null) return
    setBusy(true)
    setError(null)
    try {
      setSetting(await setApprovalOverride(pending, reason.trim()))
      setPending(null)
      setReason('')
    } catch (e) {
      setError(errorText(e, "Couldn't change Override Approval."))
    } finally {
      setBusy(false)
    }
  }

  if (!setting && !error) return null
  const on = pending ?? setting?.enabled ?? false
  return (
    <Row
      label="Override Approval (new workspaces and guests)"
      tip={
        'For demonstrations and exceptional administrative cases: a Service Administrator may approve a waiting request without its ' +
        'approvers, with a written justification. The request history shows "Approved by Override" with the administrator, ' +
        'justification and time. Only the approval is bypassed; sponsorship, ownership, policy and provisioning checks still apply. ' +
        'Off by default in production; on by default in UAT.'
      }
    >
      {error && <span className="text-xs text-destructive">{error}</span>}
      {setting && (
        <>
          {!setting.configured && <span className="text-xs">Default for this environment</span>}
          <Switch
            checked={on}
            disabled={busy || !setting.canChange}
            onCheckedChange={(v) => setPending(v === setting.enabled ? null : v)}
            aria-label="Override Approval"
            data-testid="setting-approval-override"
          />
          {pending !== null && (
            <>
              <input
                className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (at least 10 characters)"
                aria-label="Reason for changing Override Approval"
              />
              <Button size="sm" onClick={apply} disabled={busy || reason.trim().length < 10}>
                Save
              </Button>
            </>
          )}
        </>
      )}
    </Row>
  )
}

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
    <div className="border-t border-border/70 px-4 py-2.5" data-testid="nomination-exclusions">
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

function BlobArchiveModeRows() {
  return <ModeRows c={BLOB_ARCHIVE_MODE_ROWS} />
}

function ArchiveModeRows() {
  return <ModeRows c={ARCHIVE_MODE_ROWS} />
}

function MigrationModeRows() {
  return <ModeRows c={MIGRATION_MODE_ROWS} />
}

/** Microsoft 365 Archive mode: Disabled, Demonstration Mode or Live Mode. A Service Administrator chooses
 *  among the modes this deployment allows, with a reason (audited). Live Mode is offered only where the
 *  service already allows live archiving (M365_ARCHIVE_ENABLED); this setting can never switch it on.
 *  Demonstration Mode is offered only in testing and demonstration environments, never production. */
function ModeRows({ c }: { c: ModeRowsConfig }) {
  const [setting, setSetting] = useState<ArchiveModeSetting | null>(null)
  const [pending, setPending] = useState<ArchiveMode | null>(null)
  const [reason, setReason] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetReason, setResetReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    c.get(controller.signal)
      .then(setSetting)
      .catch(() => undefined) // an older service doesn't offer it
    return () => controller.abort()
  }, [c])

  const apply = async () => {
    if (pending === null) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      setSetting(await c.set(pending, reason.trim()))
      setPending(null)
      setReason('')
      setDone(c.saved)
    } catch (e) {
      setError(errorText(e, `Couldn't change the ${c.label}.`))
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    setBusy(true)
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
      setBusy(false)
    }
  }

  if (!setting) return null
  const current = pending ?? setting.mode
  return (
    <>
      <Row
        label={c.rowLabel}
        tip={c.tip}
      >
        {error && <span className="text-xs text-destructive">{error}</span>}
        {done && <span className="text-xs text-success" role="status">{done}</span>}
        {setting.canChange && setting.available.length > 1 ? (
          <select
            data-testid={`setting-${c.id}-mode`}
            aria-label={c.rowLabel}
            value={current}
            disabled={busy}
            onChange={(e) => {
              const v = e.target.value as ArchiveMode
              setPending(v === setting.mode ? null : v)
              setDone(null)
            }}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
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
        {pending !== null && (
          <>
            <input
              className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (at least 10 characters)"
              aria-label={`Reason for changing the ${c.label}`}
            />
            <Button size="sm" onClick={apply} disabled={busy || reason.trim().length < 10} data-testid={`setting-${c.id}-mode-save`}>
              Save
            </Button>
          </>
        )}
      </Row>
      {setting.canChange && setting.demoAllowed && (
        <Row
          label={`Reset the ${c.demoName}`}
          tip={c.resetTip}
        >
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
                disabled={busy || resetReason.trim().length < 10}
                data-testid={`${c.id}-demo-reset-confirm`}
              >
                Remove simulated records
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setResetting(false)} disabled={busy}>
                Cancel
              </Button>
            </>
          )}
        </Row>
      )}
    </>
  )
}

/** Testing and Demonstration: approve new workspace requests automatically. Shown only to a Service
 *  Administrator, only where the environment is designated for it (never production). */
function AutoApprovalRow() {
  const [setting, setSetting] = useState<AutoApprovalSetting | null>(null)
  const [pending, setPending] = useState<boolean | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getAutoApproval(controller.signal)
      .then(setSetting)
      .catch(() => undefined) // not offered
    return () => controller.abort()
  }, [])

  const apply = async () => {
    if (pending === null) return
    setBusy(true)
    setError(null)
    try {
      setSetting(await setAutoApproval(pending, reason.trim()))
      setPending(null)
      setReason('')
    } catch (e) {
      setError(errorText(e, "Couldn't change automatic approval."))
    } finally {
      setBusy(false)
    }
  }

  if (!setting?.available || !setting.canChange) return null
  return (
    <Row
      label="Testing and Demonstration: approve new workspaces automatically"
      tip={
        'For testing and demonstrations only; not available in production. While on, a new workspace request is approved at once and ' +
        'provisioned without its Business Owners or a governance approver deciding. It is recorded as "Testing/Demo – Auto-approved" ' +
        'in the request history and audit log, and everyone involved is told no action is needed. While off, the Primary and then the ' +
        'Secondary Business Owner approve as usual. Requests already waiting are not affected.'
      }
    >
      {error && <span className="text-xs text-destructive">{error}</span>}
      <Switch
        checked={pending ?? setting.enabled}
        disabled={busy}
        onCheckedChange={(v) => setPending(v === setting.enabled ? null : v)}
        aria-label="Testing and Demonstration: approve new workspaces automatically"
        data-testid="setting-auto-approval"
      />
      {pending !== null && (
        <>
          <input
            className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (at least 10 characters)"
            aria-label="Reason for changing automatic approval"
          />
          <Button size="sm" onClick={apply} disabled={busy || reason.trim().length < 10}>
            Save
          </Button>
        </>
      )}
    </Row>
  )
}

/** Governance approval by workspace template: a Service Administrator chooses the templates, with a reason (audited). */
function GovernanceTemplatesRow() {
  const [setting, setSetting] = useState<GovernanceApprovalTemplates | null>(null)
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getGovernanceApprovalTemplates(controller.signal)
      .then(setSetting)
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load governance approval templates.")))
    return () => controller.abort()
  }, [])

  const saved = setting?.templates.filter((t) => t.governanceApproval).map((t) => t.template) ?? []
  const value = chosen ?? saved
  const changed = chosen !== null && [...chosen].sort().join('|') !== [...saved].sort().join('|')

  const apply = async () => {
    if (chosen === null) return
    setBusy(true)
    setError(null)
    try {
      setSetting(await setGovernanceApprovalTemplates(chosen, reason.trim()))
      setChosen(null)
      setReason('')
    } catch (e) {
      setError(errorText(e, "Couldn't change governance approval templates."))
    } finally {
      setBusy(false)
    }
  }

  if (!setting && !error) return null
  return (
    <Row
      label="Governance approval by workspace template"
      tip={
        'Workspace templates chosen here need a Governance approval after the Primary and Secondary Business Owners have approved. ' +
        'A delegated Workspace Approver for the division or workspace decides it; never the requester or a nominee who approved, ' +
        'and not an administrator as such. Applies to new requests only. None are chosen by default.'
      }
    >
      {error && <span className="text-xs text-destructive">{error}</span>}
      {setting && (
        <div className="flex flex-col items-end gap-2">
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            value={value}
            onValueChange={(v: string[]) => setChosen(v)}
            disabled={busy || !setting.canChange}
            aria-label="Workspace templates needing governance approval"
            data-testid="setting-governance-templates"
            className="flex-wrap justify-end"
          >
            {setting.templates.map((t) => (
              <ToggleGroupItem key={t.template} value={t.template} aria-label={t.template}>
                {t.template}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {changed && (
            <span className="flex items-center gap-2">
              <input
                className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={`Reason (at least ${setting.minReason} characters)`}
                aria-label="Reason for changing governance approval templates"
              />
              <Button size="sm" onClick={apply} disabled={busy || reason.trim().length < setting.minReason}>
                Save
              </Button>
            </span>
          )}
        </div>
      )}
    </Row>
  )
}

function ApprovalPolicyRows({
  policy,
  labels,
  disabled,
  save,
}: {
  policy: ApprovalPolicy
  labels: string[]
  disabled: boolean
  save: (changes: Partial<ApprovalPolicy>) => void
}) {
  const all = Array.from(new Set([...labels, ...policy.twoOwnerLabels]))
  return (
    <>
      <Row
        label="Owner approvals for access"
        tip="A workspace's owners approve access to it; no approver role is needed. Ownership is read from Microsoft 365 when they decide, so new owners can decide at once and removed owners can't. With two, two different owners must approve. Nobody approves their own request, and administrators aren't approvers by default."
      >
        <select
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          value={policy.ownerApprovals}
          disabled={disabled}
          onChange={(e) => save({ ownerApprovals: Number(e.target.value) as 1 | 2 })}
          aria-label="Owner approvals for access"
          data-testid="setting-owner-approvals"
        >
          <option value={1}>One owner</option>
          <option value={2}>Two owners</option>
        </select>
      </Row>
      {policy.ownerApprovals === 1 && all.length > 0 && (
        <Row
          label="Two owners for these labels"
          tip="Sites with these sensitivity labels need two different owners' approval even though one is the rule. With only one other owner, the second approval goes to a delegated approver if the policy below allows it."
        >
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            value={policy.twoOwnerLabels}
            onValueChange={(v: string[]) => save({ twoOwnerLabels: v })}
            disabled={disabled}
            aria-label="Sensitivity labels needing two owners"
            className="flex-wrap justify-end"
            data-testid="setting-two-owner-labels"
          >
            {all.map((label) => (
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
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          value={policy.divisionApprovals}
          disabled={disabled}
          onChange={(e) => save({ divisionApprovals: e.target.value as ApprovalPolicy['divisionApprovals'] })}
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
    </>
  )
}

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
    <Section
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
    </Section>
  )
}

