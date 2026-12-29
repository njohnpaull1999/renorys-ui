'use client'

/**
 * Administration → Ownership reconciliation (both themes; RenSpace V1 Part 2,
 * sections 9, 10 and 12).
 *
 * For RenSpace administrators: find a registered workspace, see who holds its
 * native Microsoft 365 ownership, preview exactly what a reconciliation would
 * change, run it, see whether it worked, undo it, and read its audit history.
 *
 * The list is RENORYS's own records (no tenant call). A workspace's Microsoft
 * 365 state is read only when it is opened. Nothing changes without a preview
 * on screen and a confirmation, and the service refuses anything the
 * deployment hasn't designated: with the ownership model off, every action
 * here is refused and the page says so.
 */

import { useCallback, useEffect, useState } from 'react'
import { Loader2, RotateCcw, ShieldAlert } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import {
  getOwnershipPreview,
  getOwnershipWorkspaces,
  getTechnicalIdentities,
  getWorkspaceOwnership,
  reconcileWorkspaceOwnership,
  rollbackWorkspaceOwnership,
  type OwnershipPreview,
  type OwnershipWorkspaces,
  type StandalonePrincipal,
  type TechnicalIdentities,
  type WorkspaceOwnership,
} from '@/lib/api/renspace'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, EmptyNote, GovernancePage, LoadingRows, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'

const STATE: Record<WorkspaceOwnership['state'], { tone: 'success' | 'warning' | 'neutral'; label: string }> = {
  compliant: { tone: 'success', label: 'Separated' },
  'reconciliation-required': { tone: 'warning', label: 'Reconciliation required' },
  'not-enforced': { tone: 'neutral', label: 'Not enforced in this deployment' },
  unknown: { tone: 'neutral', label: 'Couldn’t be read' },
}

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

function Block({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <h4 className="text-xs font-medium text-muted-foreground">{title}</h4>
      <div className="text-[13px] text-foreground">{children}</div>
    </div>
  )
}

function Lines({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <span className="text-muted-foreground">{empty}</span>
  return (
    <ul className="list-disc pl-5">
      {items.map((x) => <li key={x} className="break-words">{x}</li>)}
    </ul>
  )
}

const people = (items: StandalonePrincipal[]) => items.map((p) => (p.group ? `${p.name} (group)` : p.upn ? `${p.name} (${shortUpn(p.upn)})` : p.name))

/** A standalone SharePoint site's privileged access, as read from SharePoint when the workspace was opened. */
function StandaloneSite({ site }: { site: NonNullable<OwnershipPreview['standalone']> }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3" data-testid="standalone-assessment">
      <p className="text-[13px] font-medium text-foreground">
        Standalone SharePoint site{site.read ? '' : ': SharePoint couldn’t be read, so nothing below is known'}
      </p>
      <p className="text-[13px] text-muted-foreground">
        This site has no Microsoft 365 group. Its ownership is its Owners group, direct Full Control and site collection
        administrators. Business Owners keep working through the Members group.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <Block title={site.ownersGroup ? `Owners group: ${site.ownersGroup.title}` : 'Owners group'} testId="standalone-owners">
          <Lines items={site.ownersGroup ? people(site.ownersGroup.members) : []} empty={site.read ? 'Nobody.' : 'Not read.'} />
        </Block>
        <Block title={site.membersGroup ? `Members group: ${site.membersGroup.title}` : 'Members group'} testId="standalone-members">
          {site.membersGroup
            ? `${site.membersGroup.count} member${site.membersGroup.count === 1 ? '' : 's'}`
            : <span className="text-muted-foreground">{site.read ? 'This site has no associated Members group.' : 'Not read.'}</span>}
        </Block>
        <Block title="Full Control given directly" testId="standalone-direct">
          <Lines items={[...people(site.directFullControl), ...site.otherFullControlGroups.map((g) => `${g} (SharePoint group)`)]} empty={site.read ? 'Nobody.' : 'Not read.'} />
        </Block>
        <Block title="Site collection administrators (shown, never changed)" testId="standalone-admins">
          {site.siteCollectionAdministrators === null
            ? <span className="text-muted-foreground">Couldn’t be read. Check them in the SharePoint admin centre.</span>
            : <Lines items={people(site.siteCollectionAdministrators)} empty="None reported." />}
        </Block>
      </div>
      {site.undermining.length > 0 && (
        <Block title="Privilege that stops this site being separated (reported, not changed)" testId="standalone-undermining">
          <Lines items={site.undermining} empty="" />
        </Block>
      )}
      <Block title="What RENORYS needs to do this" testId="standalone-permissions"><Lines items={site.requiredPermissions} empty="None." /></Block>
      <Block title="Limitations"><Lines items={site.limitations} empty="None." /></Block>
    </div>
  )
}

/** Whether each configured technical ownership identity exists and can be used. Reads the directory only. */
function TechnicalIdentityCheck() {
  const [data, setData] = useState<TechnicalIdentities | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    getTechnicalIdentities(controller.signal)
      .then(setData)
      .catch((cause) => !controller.signal.aborted && setError(message(cause, 'The technical ownership identities could not be checked.')))
    return () => controller.abort()
  }, [])
  if (error) return <ActionError message={error} />
  if (!data) return null
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="technical-identities" aria-labelledby="technical-identities-title">
      <h3 id="technical-identities-title" className="text-sm font-semibold text-foreground">Technical ownership identity</h3>
      <p className="text-[13px] text-muted-foreground">
        Supplied to this environment by UPN or object ID in the deployment setting <code>{data.setting}</code>. It is an
        identity only: RENORYS holds no password for it and nobody signs in as it. RENORYS’s own application makes
        every change. Directory roles are not read here; confirm in Entra that it holds no administrator role.
      </p>
      {data.identities.length === 0 ? (
        <p className="text-[13px] text-foreground" data-testid="technical-identities-none">
          None is configured for this environment, so the ownership model can’t be enforced and nothing is changed.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.identities.map((t) => (
            <li key={t.configured} className="flex flex-col gap-1 rounded-md bg-muted/40 px-3 py-2 text-[13px]" data-testid="technical-identity">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all font-medium text-foreground">{t.configured}</span>
                <span className="text-xs text-muted-foreground">supplied as {t.suppliedAs}</span>
                <StatusIndicator tone={t.found && t.problems.length === 0 ? 'success' : t.found === null ? 'neutral' : 'warning'}>
                  {t.found === null ? 'Not verified' : !t.found ? 'Not found in the directory' : t.problems.length > 0 ? 'Found, with a problem' : 'Found in the directory'}
                </StatusIndicator>
              </div>
              {t.found && (
                <span className="break-all text-muted-foreground">
                  {t.displayName} · {t.upn ?? 'no sign-in name'} · object ID {t.objectId}
                  {t.accountEnabled === null ? '' : t.accountEnabled ? ' · account enabled (sign-in should be blocked: nobody signs in as it)' : ' · sign-in blocked, as intended (nobody signs in as it)'}
                </span>
              )}
              {t.problems.map((x) => <span key={x} className="text-foreground">{x}</span>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Detail({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const [preview, setPreview] = useState<OwnershipPreview | null>(null)
  const [ownership, setOwnership] = useState<WorkspaceOwnership | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'reconcile' | 'rollback' | null>(null)
  const [confirming, setConfirming] = useState<'reconcile' | 'rollback' | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [p, o] = await Promise.all([getOwnershipPreview(workspaceId), getWorkspaceOwnership(workspaceId)])
      setPreview(p)
      setOwnership(o)
    } catch (cause) {
      setError(message(cause, 'This workspace’s ownership could not be read.'))
    }
  }, [workspaceId])

  useEffect(() => {
    setPreview(null)
    setOwnership(null)
    setResult(null)
    setConfirming(null)
    void load()
  }, [load])

  async function run(what: 'reconcile' | 'rollback') {
    setBusy(what)
    setResult(null)
    try {
      const out = await (what === 'reconcile' ? reconcileWorkspaceOwnership : rollbackWorkspaceOwnership)(workspaceId)
      setResult({
        ok: true,
        text: what === 'reconcile'
          ? `Reconciliation finished. Native ownership is now: ${STATE[out.state].label}.`
          : `Rollback finished. Native ownership is now: ${STATE[out.state].label}.`,
      })
    } catch (cause) {
      setResult({ ok: false, text: message(cause, what === 'reconcile' ? 'The reconciliation failed.' : 'The rollback failed.') })
    } finally {
      setBusy(null)
      setConfirming(null)
      void load() // whatever happened, show what Microsoft 365 says now
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4" data-testid="ownership-detail" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-foreground">{preview?.workspaceName ?? 'Reading…'}</h3>
          <p className="text-xs text-muted-foreground">
            Read from Microsoft 365 now. Nothing has been changed by opening this.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {preview && <StatusIndicator tone={STATE[preview.state].tone} pill>{STATE[preview.state].label}</StatusIndicator>}
          <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>

      <ActionError message={error} />
      {!preview && !error && <LoadingRows rows={3} />}

      {result && (
        <Alert variant={result.ok ? 'default' : 'destructive'} data-testid="ownership-result">
          {!result.ok && <ShieldAlert aria-hidden />}
          <AlertTitle>{result.ok ? 'Done' : 'Stopped'}</AlertTitle>
          <AlertDescription>{result.text} Every step is in the history below.</AlertDescription>
        </Alert>
      )}

      {preview && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Block title="Existing native Microsoft 365 owners" testId="preview-existing">
              <Lines
                items={preview.existingNativeOwners.map((o) => `${o.name} (${o.kind})`)}
                empty={preview.state === 'unknown' ? 'Not read.' : 'None reported.'}
              />
            </Block>
            {!preview.standalone && (
              <Block title="Site collection administrators (shown, never changed)" testId="preview-site-admins">
                {ownership?.siteCollectionAdministrators == null ? (
                  <span className="text-muted-foreground">Couldn’t be read. Check them in the SharePoint admin centre.</span>
                ) : (
                  <Lines
                    items={ownership.siteCollectionAdministrators.map((p) => (p.upn ? `${p.name} (${shortUpn(p.upn)})` : p.name))}
                    empty="None reported."
                  />
                )}
              </Block>
            )}
            <Block title="Business Owners (RENORYS record)" testId="preview-business">
              <Lines items={preview.businessOwners.map((o) => `${shortUpn(o.upn)} (${o.role})`)} empty="None recorded." />
            </Block>
            <Block title="Proposed native owners" testId="preview-proposed">
              <Lines items={preview.proposedNativeOwners.map((o) => `${o.name} (${o.kind})`)} empty="None." />
            </Block>
            <Block title="Proposed membership changes" testId="preview-membership">
              <Lines items={preview.membershipChanges} empty="No membership change." />
            </Block>
            <Block title="Impact on access" testId="preview-impact">
              <Lines items={preview.accessImpact} empty="None." />
            </Block>
            {(preview.nativeControls?.length ?? 0) > 0 && (
              <Block title="Native controls (members' sharing, access requests, private channels)" testId="preview-native-controls">
                <Lines
                  items={(preview.nativeControls ?? []).map((c) => `${c.label}: ${c.state}. ${c.detail}`)}
                  empty="None."
                />
              </Block>
            )}
            <Block title="Policy exceptions" testId="preview-exceptions">
              <Lines items={preview.policyExceptions} empty="None." />
            </Block>
            <Block title="How it would be undone" testId="preview-rollback">
              <Lines items={preview.rollbackActions} empty="Nothing to undo." />
            </Block>
            <Block title="Steps, in order" testId="preview-steps">
              {preview.steps.length > 0 ? (
                <ol className="list-decimal pl-5">{preview.steps.map((s) => <li key={s} className="break-words">{s}</li>)}</ol>
              ) : (
                <span className="text-muted-foreground">No step would run.</span>
              )}
            </Block>
          </div>

          {preview.notes.map((n) => <p key={n} className="text-[13px] text-muted-foreground">{n}</p>)}

          {preview.standalone && <StandaloneSite site={preview.standalone} />}

          <div className="flex flex-col gap-2 rounded-md border border-border p-3" data-testid="ownership-execute">
            {preview.blockedReason && (
              <p className="text-[13px] text-foreground" data-testid="ownership-blocked">
                <span className="font-medium">Can’t be reconciled now:</span> {preview.blockedReason}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {confirming === 'reconcile' ? (
                <>
                  <span className="text-[13px] text-foreground">
                    {preview.standalone
                      ? 'This changes this site’s SharePoint groups and Full Control now, as previewed above.'
                      : 'This changes native owners in Microsoft 365 now, as previewed above.'}
                  </span>
                  <Button size="sm" disabled={busy !== null} onClick={() => run('reconcile')} data-testid="confirm-reconcile">
                    {busy === 'reconcile' && <Loader2 className="animate-spin" aria-hidden />} Reconcile now
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirming(null)}>Cancel</Button>
                </>
              ) : confirming === 'rollback' ? (
                <>
                  <span className="text-[13px] text-foreground">
                    This undoes the last reconciliation: what it changed is put back as it was.
                  </span>
                  <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => run('rollback')} data-testid="confirm-rollback">
                    {busy === 'rollback' && <Loader2 className="animate-spin" aria-hidden />} Roll back now
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirming(null)}>Cancel</Button>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={!preview.canExecute} onClick={() => setConfirming('reconcile')} data-testid="start-reconcile">
                    Reconcile ownership
                  </Button>
                  <Button size="sm" variant="outline" disabled={!preview.canRollBack} onClick={() => setConfirming('rollback')} data-testid="start-rollback">
                    <RotateCcw className="size-4" aria-hidden /> Roll back last reconciliation
                  </Button>
                </>
              )}
            </div>
            {preview.lastRun && (
              <p className="text-xs text-muted-foreground" data-testid="ownership-last-run">
                Last run: {formatWhen(preview.lastRun.startedAt)} by {shortUpn(preview.lastRun.actor)} · {preview.lastRun.outcome}
                {preview.lastRun.rolledBackAt ? ` · rolled back ${formatWhen(preview.lastRun.rolledBackAt)}` : ''}
              </p>
            )}
          </div>

          <Block title={`Audit history${ownership ? ` · ${ownership.history.length}` : ''}`} testId="ownership-audit">
            {ownership && ownership.history.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {ownership.history.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="break-words">
                    <time className="tabular-nums text-muted-foreground">{formatWhen(e.at)}</time> · {shortUpn(e.actor)} · {e.action}
                    {e.detail ? `: ${e.detail}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-muted-foreground">No ownership change has been recorded for this workspace.</span>
            )}
          </Block>
        </>
      )}
    </section>
  )
}

export function OwnershipReconciliationPage(_: { navigate: Navigate }) {
  const [query, setQuery] = useState('')
  const [data, setData] = useState<OwnershipWorkspaces | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      getOwnershipWorkspaces(query.trim(), controller.signal)
        .then((d) => {
          setData(d)
          setError(null)
        })
        .catch((cause) => !controller.signal.aborted && setError(message(cause, 'The workspaces could not be read.')))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  return (
    <GovernancePage
      title="Ownership reconciliation"
      description="Native Microsoft 365 ownership of registered workspaces: see it, preview a change, run it, undo it. For Workspaces administrators."
      error={error}
      testId="ownership-reconciliation-page"
    >
      {data && (
        <Alert data-testid="ownership-config">
          <AlertTitle>
            {data.enforced
              ? 'The business ownership model is enforced in this deployment'
              : 'Native ownership is not restricted in this deployment'}
          </AlertTitle>
          <AlertDescription>
            {data.enforced
              ? `Technical ownership ${data.technicalOwners.length === 1 ? 'identity' : 'identities'}: ${data.technicalOwners.join(', ')}. Existing workspaces designated for reconciliation: ${data.designatedWorkspaces === 'all' ? 'all' : data.designatedWorkspaces}. Others are left as they are.`
              : `${data.unenforcedReason ?? ''} You can open a workspace to see its ownership; reconciling is refused until an ownership model and a technical ownership identity are configured for this environment.`}
          </AlertDescription>
        </Alert>
      )}

      <TechnicalIdentityCheck />

      <div className="flex flex-col gap-1">
        <label htmlFor="ownership-search" className="text-sm font-medium text-foreground">Find a registered workspace</label>
        <Input
          id="ownership-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name of a workspace"
          className="max-w-md"
          data-testid="ownership-search"
        />
        <p className="text-xs text-muted-foreground">
          Registered workspaces in your administrative scope, from RENORYS’s records. The tenant is not scanned.
          {data ? ` Showing ${data.items.length} of ${data.total}.` : ''}
        </p>
      </div>

      {!data && !error && <LoadingRows rows={3} />}
      {data && data.items.length === 0 && <EmptyNote>No registered workspace matches.</EmptyNote>}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="hidden md:table-cell">Primary Business Owner</TableHead>
                <TableHead className="hidden sm:table-cell">Kind</TableHead>
                <TableHead>Designated</TableHead>
                <TableHead className="text-right"><span className="sr-only">Open</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((w) => (
                <TableRow key={w.workspaceId} data-testid="ownership-row" data-selected={open === w.workspaceId}>
                  <TableCell>
                    <span className="block max-w-[18rem] truncate font-medium" title={w.name}>{w.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {w.type} · {w.sensitivity}{w.archived ? ' · Archived' : ''}
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {w.primaryOwner ? shortUpn(w.primaryOwner) : 'None'}
                    <span className="block text-xs text-muted-foreground">{w.businessOwners} Business Owner{w.businessOwners === 1 ? '' : 's'}</span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{w.groupConnected ? 'Microsoft 365 group' : w.standalone ? 'Standalone site' : 'Standalone site (not reachable)'}</TableCell>
                  <TableCell>
                    <StatusIndicator tone={w.designated ? 'info' : 'neutral'}>{w.designated ? 'Yes' : 'No'}</StatusIndicator>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant={open === w.workspaceId ? 'default' : 'outline'} onClick={() => setOpen(w.workspaceId)}>
                      View and preview
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {open && <Detail workspaceId={open} onClose={() => setOpen(null)} />}
    </GovernancePage>
  )
}
