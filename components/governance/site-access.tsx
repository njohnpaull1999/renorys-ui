'use client'

/**
 * Access review and site settings for the Recertify & Renew preview.
 *
 * `AccessReview` shows who can reach a site and through which group — the
 * people and groups are the tenant's real ones — and lets the owner stage
 * removals before recertifying. Staged removals live only in this page's
 * state; nothing is sent to Microsoft 365. Removals that would break the
 * ownership rule (POL-003) are refused, as the real service would.
 *
 * `SiteSettingsSheet` previews the site's governance settings; every control
 * is read-only.
 */

import { useMemo } from 'react'
import {
  Building2,
  Lock,
  RotateCcw,
  ShieldCheck,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { PREVIEW_ONLY } from '@/components/governance/lifecycle-badges'
import {
  CADENCE_DAYS,
  INACTIVE_DAYS,
  formatDate,
  minimumOwners,
  people as directory,
  type AccessGrant,
  type LifecycleSite,
} from '@/lib/mock/site-lifecycle'

interface PersonAccess {
  upn: string
  name: string
  jobTitle?: string
  guest: boolean
  isOwner: boolean
  grants: AccessGrant[]
}

/** Everyone with access, owners first, with every group that grants it. */
export function useSiteAccess(site: LifecycleSite) {
  return useMemo(() => {
    const grants = site.access ?? []
    const byUpn = new Map<string, PersonAccess>()
    for (const g of grants) {
      for (const upn of g.members) {
        const p = directory[upn] ?? { upn, name: upn }
        const entry =
          byUpn.get(upn) ??
          { upn, name: p.name, jobTitle: p.jobTitle, guest: !!p.guest, isOwner: false, grants: [] }
        entry.grants.push(g)
        if (g.role === 'Owner') entry.isOwner = true
        byUpn.set(upn, entry)
      }
    }
    const list = [...byUpn.values()].sort(
      (a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name),
    )
    return { grants, list }
  }, [site])
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
}

export function AccessReview({
  site,
  staged,
  onStage,
  onUnstage,
}: {
  site: LifecycleSite
  staged: Set<string>
  onStage: (upn: string) => void
  onUnstage: (upn: string) => void
}) {
  const { grants, list } = useSiteAccess(site)
  const minOwners = minimumOwners(site)

  if (!site.access) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
        Access for this site wasn’t captured for the preview.
      </p>
    )
  }

  const remaining = list.filter((p) => !staged.has(p.upn))
  const ownersLeft = remaining.filter((p) => p.isOwner).length
  const groupNames = new Set(grants.map((g) => g.group))

  function blockReason(p: PersonAccess): string | null {
    if (!p.isOwner || ownersLeft - 1 >= minOwners) return null
    return minOwners > 1
      ? `POL-003: ${site.sensitivity} sites need at least ${minOwners} owners. Add another owner before removing ${p.name}.`
      : `Every site needs an owner. Add another owner before removing ${p.name}.`
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile icon={Users} label="People with access" value={remaining.length} total={list.length} />
        <Tile icon={ShieldCheck} label={`Owners · min ${minOwners}`} value={ownersLeft} warn={ownersLeft < minOwners} />
        <Tile icon={UserRound} label="Guests" value={remaining.filter((p) => p.guest).length} />
        <Tile icon={UsersRound} label="Groups granting access" value={groupNames.size} />
      </div>

      <div className="flex flex-col gap-2">
        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Access granted through
        </h4>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {grants.map((g) => {
            const count = g.members.filter((u) => !staged.has(u)).length
            return (
              <div
                key={`${g.group}-${g.role}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-md border',
                      g.source === 'Polaris access group'
                        ? 'border-brand-muted bg-brand-muted/60 text-primary'
                        : 'border-border bg-muted text-muted-foreground',
                    )}
                  >
                    {g.source === 'Polaris access group' ? (
                      <ShieldCheck className="size-3.5" />
                    ) : (
                      <Building2 className="size-3.5" />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {g.group}
                      {g.source === 'Microsoft 365 group' && (
                        <span className="font-normal text-muted-foreground"> · {g.role.toLowerCase()}s</span>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {g.source} · grants {g.role === 'Owner' ? 'full control' : 'edit'}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {count === 0 ? 'Empty' : `${count} ${count === 1 ? 'person' : 'people'}`}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">People</h4>
          <Button variant="outline" size="sm" disabled title={PREVIEW_ONLY}>
            <UserPlus className="size-3.5" />
            Add people
          </Button>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {list.map((p) => {
            const isStaged = staged.has(p.upn)
            const blocked = isStaged ? null : blockReason(p)
            return (
              <li
                key={p.upn}
                className={cn(
                  'flex flex-wrap items-center gap-3 px-3 py-2.5',
                  isStaged && 'bg-destructive/5',
                )}
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    isStaged ? 'bg-destructive/10 text-destructive' : 'bg-brand-muted text-primary',
                  )}
                  aria-hidden
                >
                  {initials(p.name)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      'text-sm font-medium',
                      isStaged ? 'text-muted-foreground line-through' : 'text-foreground',
                    )}
                  >
                    {p.name}
                    {p.jobTitle && (
                      <span className="font-normal text-muted-foreground"> · {p.jobTitle}</span>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{p.upn}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium',
                      p.isOwner
                        ? 'border-brand-muted bg-brand-muted/70 text-primary'
                        : 'border-border bg-muted text-muted-foreground',
                    )}
                  >
                    {p.isOwner ? 'Owner' : 'Member'}
                  </span>
                  {p.grants.map((g) => (
                    <span
                      key={`${g.group}-${g.role}`}
                      className="inline-flex h-6 max-w-56 items-center truncate rounded-md border border-border px-1.5 text-[0.7rem] text-muted-foreground"
                      title={`${g.source}: ${g.group} (${g.role.toLowerCase()})`}
                    >
                      {g.source === 'Polaris access group' ? g.group : `M365 ${g.role.toLowerCase()}`}
                    </span>
                  ))}
                </div>
                <div className="ml-auto">
                  {isStaged ? (
                    <Button variant="ghost" size="sm" onClick={() => onUnstage(p.upn)}>
                      <RotateCcw className="size-3.5" />
                      Undo
                    </Button>
                  ) : (
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={!!blocked}
                      title={blocked ?? `Remove ${p.name} from every group listed`}
                      onClick={() => onStage(p.upn)}
                    >
                      <UserMinus className="size-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
                {blocked && (
                  <p className="basis-full pl-11 text-xs text-muted-foreground">
                    <Lock className="mr-1 inline size-3 align-[-1px]" />
                    {blocked}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Sharing links and people given access directly in SharePoint aren’t shown in this preview.
        </p>
      </div>
    </div>
  )
}

/** Removals waiting to be applied with the review. */
export function StagedChanges({
  site,
  staged,
  onUnstage,
  onDiscard,
}: {
  site: LifecycleSite
  staged: Set<string>
  onUnstage: (upn: string) => void
  onDiscard: () => void
}) {
  const { list } = useSiteAccess(site)
  if (staged.size === 0) return null
  const removals = list.filter((p) => staged.has(p.upn))
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">
          {removals.length} access {removals.length === 1 ? 'change' : 'changes'} staged
          <span className="font-normal text-muted-foreground"> · applied when the review is submitted</span>
        </p>
        <Button variant="ghost" size="sm" onClick={onDiscard}>
          Discard all
        </Button>
      </div>
      <ul className="flex flex-col gap-1">
        {removals.map((p) => (
          <li key={p.upn} className="flex items-center justify-between gap-2 text-xs">
            <span className="text-foreground">
              Remove <strong className="font-medium">{p.name}</strong> from{' '}
              {p.grants.map((g) => (g.source === 'Polaris access group' ? g.group : `${g.group} (${g.role.toLowerCase()}s)`)).join(', ')}
            </span>
            <button onClick={() => onUnstage(p.upn)} className="shrink-0 text-primary hover:underline">
              Undo
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SiteSettingsSheet({
  site,
  open,
  onOpenChange,
}: {
  site: LifecycleSite
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const internalOnly = site.sensitivity !== null
  const sections: { title: string; rows: { label: string; value: React.ReactNode; hint?: string }[] }[] = [
    {
      title: 'General',
      rows: [
        { label: 'Site name', value: site.name },
        { label: 'Address', value: site.url.replace('https://', '') },
        { label: 'Division', value: site.division ?? 'Not assigned' },
        {
          label: 'Sensitivity label',
          value: site.sensitivity ? <SensitivityBadge sensitivity={site.sensitivity} /> : 'None',
          hint: 'Controls privacy, guest access and external sharing for the site.',
        },
      ],
    },
    {
      title: 'Sharing and access',
      rows: [
        {
          label: 'External sharing',
          value: internalOnly ? 'Only people in your organisation' : 'New and existing guests',
          hint: 'Set by the sensitivity label; a site cannot be more permissive than its label.',
        },
        { label: 'Default sharing link', value: 'Specific people' },
        { label: 'Guest access', value: internalOnly ? 'Off' : 'On' },
        { label: 'Access requests', value: 'Sent to site owners' },
        { label: 'Members can share', value: 'Files and folders only' },
      ],
    },
    {
      title: 'Ownership',
      rows: [
        { label: 'Owners', value: site.owners.join(', ') },
        {
          label: 'Minimum owners',
          value: String(minimumOwners(site)),
          hint: 'POL-003 · Confidential and above require a secondary owner.',
        },
      ],
    },
    {
      title: 'Lifecycle',
      rows: [
        {
          label: 'Certification cycle',
          value: site.sensitivity ? `Every ${CADENCE_DAYS[site.sensitivity]} days` : 'Not enrolled',
        },
        { label: 'Lease ends', value: site.leaseEnds ? formatDate(site.leaseEnds) : 'No lease' },
        { label: 'Inactivity threshold', value: `${INACTIVE_DAYS} days, then propose archive` },
        { label: 'Retention', value: 'Inherited from division policy' },
      ],
    },
  ]

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Site settings</SheetTitle>
          <SheetDescription>
            {site.name} · governance settings applied to this site. Read-only in this preview.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
          {sections.map((section) => (
            <section key={section.title} className="flex flex-col gap-2">
              <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {section.title}
              </h4>
              <dl className="divide-y divide-border rounded-lg border border-border">
                {section.rows.map((row) => (
                  <div key={row.label} className="flex flex-col gap-1 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-sm text-muted-foreground">{row.label}</dt>
                      <dd className="text-right text-sm font-medium text-foreground">{row.value}</dd>
                    </div>
                    {row.hint && <p className="text-xs text-muted-foreground">{row.hint}</p>}
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">
            Sharing and lifecycle values are illustrative; ownership and sensitivity reflect the
            site as shown on this page.
          </p>
        </div>
        <SheetFooter className="border-t border-border">
          <Button disabled title={PREVIEW_ONLY}>
            Edit settings
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function Tile({
  icon: Icon,
  label,
  value,
  total,
  warn,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: number
  total?: number
  warn?: boolean
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2">
      <Icon className={cn('size-4 shrink-0', warn ? 'text-destructive' : 'text-muted-foreground')} />
      <div className="flex flex-col">
        <span className={cn('text-base font-semibold tabular-nums', warn ? 'text-destructive' : 'text-foreground')}>
          {value}
          {total !== undefined && total !== value && (
            <span className="text-xs font-normal text-muted-foreground"> of {total}</span>
          )}
        </span>
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
    </div>
  )
}
