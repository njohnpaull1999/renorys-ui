'use client'

/**
 * The add box of a group's members: pick several people or groups, then add them together. Shared by
 * the Modern dialog (and so both Signature themes) and the Classic one; each passes its own picker.
 *
 * People are added one after another, each through the same call and checks as a single add, so one
 * refusal (an information barrier, a guest) never stops the rest, and each gets its own reason.
 */

import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { CircleCheck, Loader2, ShieldAlert, UserPlus, X } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import type { DirectoryPrincipal, GroupDetail, PrincipalKind } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import type { SiteOwners } from '@/components/shared/workspace-access/access-sections'

/** What the picker says about a person or group, and whether it can still be picked. */
export type PickStatus = { label: string; disabled: boolean }

type Picker = ComponentType<{
  value: DirectoryPrincipal | null
  onChange: (principal: DirectoryPrincipal | null) => void
  status?: (principal: DirectoryPrincipal) => PickStatus | null
  kinds?: PrincipalKind[]
  placeholder?: string
  label?: string
}>

type Outcome = { added: string[]; failed: { name: string; reason: string }[] }

export function AddGroupMembers({
  Picker,
  group,
  owners,
  busy,
  onBusy,
  add,
  onAdded,
}: {
  Picker: Picker
  group: GroupDetail
  /** The site's owners, where the group is one of the site's own SharePoint groups. */
  owners?: SiteOwners
  /** Another change to this group is being made. */
  busy: boolean
  onBusy: (busy: boolean) => void
  /** Adds one, and answers with the group as it is now. */
  add: (principal: DirectoryPrincipal) => Promise<GroupDetail>
  /** Once, after the last one, when anyone was added. */
  onAdded: (group: GroupDetail) => void
}) {
  const [picked, setPicked] = useState<DirectoryPrincipal[]>([])
  const [latest, setLatest] = useState<DirectoryPrincipal | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  // The picker holds one choice: move it to the list and empty the picker, ready for the next.
  useEffect(() => {
    if (!latest) return
    setPicked((p) => (p.some((x) => x.id === latest.id) ? p : [...p, latest]))
    setLatest(null)
  }, [latest])

  const members = useMemo(
    () => new Set(group.members.flatMap((m) => [m.id, ...(m.email ? [m.email.toLowerCase()] : [])])),
    [group],
  )
  const status = (p: DirectoryPrincipal): PickStatus | null => {
    const email = p.email?.toLowerCase()
    const isIn = (s: ReadonlySet<string>) => s.has(p.id) || (!!email && s.has(email))
    if (isIn(members)) return { label: 'In group', disabled: true }
    if (picked.some((x) => x.id === p.id)) return { label: 'Selected', disabled: true }
    if (owners && group.source === 'SharePoint group' && p.kind === 'user') {
      if (isIn(owners.withAccess)) return { label: 'Already an owner', disabled: true }
      if (isIn(owners.registered)) return { label: 'Business Owner', disabled: false }
    }
    return null
  }

  const addAll = async () => {
    const queue = picked
    const result: Outcome = { added: [], failed: [] }
    let last: GroupDetail | null = null
    setOutcome(null)
    onBusy(true)
    for (const [i, p] of queue.entries()) {
      setProgress({ done: i, total: queue.length })
      try {
        last = await add(p)
        result.added.push(p.displayName)
      } catch (cause) {
        result.failed.push({
          name: p.displayName,
          reason: cause instanceof ApiError ? cause.message : `Could not add ${p.displayName}.`,
        })
      }
      setPicked((all) => all.filter((x) => x.id !== p.id))
    }
    setProgress(null)
    setOutcome(result)
    onBusy(false)
    if (last) onAdded(last)
  }

  const groupsToo = group.accepts.includes('group')
  return (
    <div className="flex flex-col gap-2" data-testid="group-add">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Picker
          value={latest}
          onChange={(p) => {
            setLatest(p)
            setOutcome(null)
          }}
          status={status}
          kinds={group.accepts}
          placeholder={groupsToo ? 'Add people or groups…' : 'Add people…'}
          label={`${groupsToo ? 'People or groups' : 'People'} to add to ${group.displayName}`}
        />
        <Button size="sm" onClick={addAll} disabled={picked.length === 0 || busy} data-testid="group-add-button">
          {progress ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
          {progress ? `Adding ${progress.done + 1} of ${progress.total}` : picked.length > 1 ? `Add ${picked.length}` : 'Add'}
        </Button>
      </div>

      {picked.length > 0 && (
        <ul className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto" aria-label="Selected to add">
          {picked.map((p) => (
            <li
              key={p.id}
              title={p.email ?? undefined}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted py-0.5 pr-1 pl-2.5 text-xs text-foreground"
              data-testid="group-add-chip"
            >
              <span className="truncate">{p.displayName}</span>
              <button
                type="button"
                disabled={progress !== null}
                onClick={() => setPicked((all) => all.filter((x) => x.id !== p.id))}
                aria-label={`Don’t add ${p.displayName}`}
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="status" className="empty:hidden">
        {outcome && (
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground" data-testid="group-add-result">
            {outcome.added.length > 0 && (
              <p className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {outcome.added.length === 1 ? `${outcome.added[0]} was added.` : `${outcome.added.length} added.`}
              </p>
            )}
            {outcome.failed.map((f, i) => (
              <p key={i} className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                <span>
                  <span className="font-medium">{f.name} wasn’t added.</span> {f.reason}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
