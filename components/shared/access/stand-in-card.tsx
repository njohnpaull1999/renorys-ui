'use client'

/**
 * A site owner's stand-in for access requests, on Approvals: name a colleague before going away, see who
 * it is and until when, end it at any time. It ends by itself after the period the service gives (30 days).
 * Shown to people who own a site or stand in for someone; nothing is shown while it can't be read.
 */

import { useState } from 'react'
import { UserCheck } from 'lucide-react'

import { endStandIn, getStandIn, nameStandIn, type StandInView } from '@/lib/api/access-requests'
import type { DirectoryPrincipal } from '@/lib/api/types'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { Button } from '@/components/ui/button'
import { ActionError, InfoTip, errorText, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'

export function StandInCard({ onChange }: { onChange?: () => void }) {
  const { data, reload } = useLoad(getStandIn)
  const [saved, setSaved] = useState<StandInView | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [person, setPerson] = useState<DirectoryPrincipal | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const view = saved ?? data
  if (!view || (!view.canDelegate && !view.delegation && view.coveringFor.length === 0)) return null

  const run = async (action: () => Promise<StandInView>, failed: string) => {
    setBusy(true)
    setError(null)
    try {
      setSaved(await action())
      setChoosing(false)
      setPerson(null)
      reload()
      onChange?.()
    } catch (cause) {
      setError(errorText(cause, failed))
    } finally {
      setBusy(false)
    }
  }

  const current = view.delegation
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 shadow-xs"
      aria-label="Stand-in for access requests"
      data-testid="stand-in"
    >
      {view.coveringFor.map((c) => (
        <p key={c.owner} className="text-sm text-foreground" data-testid="stand-in-covering">
          You&apos;re standing in for <span className="font-medium">{shortUpn(c.owner)}</span> until{' '}
          {formatWhen(c.endsAt, false)}. Access requests for their sites are listed below.
        </p>
      ))}

      {(view.canDelegate || current) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <UserCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {current ? (
              <span data-testid="stand-in-current">
                <span className="font-medium text-foreground">{current.delegateName || shortUpn(current.delegate)}</span>{' '}
                is standing in for you until {formatWhen(current.endsAt, false)}.
              </span>
            ) : (
              <span className="text-foreground">Going away? Name a stand-in for your access requests.</span>
            )}
            <InfoTip label="About stand-ins">
              {`For ${view.days} days, your stand-in is told about access requests for every site you own and can decide them. You still can too. It ends by itself, or whenever you end it. They get no access to your sites and none of your other owner tasks.`}
            </InfoTip>
          </div>
          {!choosing && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setChoosing(true)} disabled={busy} data-testid="stand-in-choose">
                {current ? 'Change' : 'Name a stand-in'}
              </Button>
              {current && (
                <Button variant="outline" size="sm" disabled={busy} data-testid="stand-in-end"
                  onClick={() => run(endStandIn, "Couldn't end it. Try again.")}>
                  {busy ? 'Ending…' : 'End now'}
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {choosing && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <PrincipalPicker value={person} onChange={setPerson} internalOnly placeholder="Search colleagues…" label="Stand-in" />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => { setChoosing(false); setPerson(null); setError(null) }}>
              Cancel
            </Button>
            <Button disabled={!person || busy} data-testid="stand-in-save"
              onClick={() => person && run(() => nameStandIn(person.email || person.id), "Couldn't save your stand-in.")}>
              {busy ? 'Saving…' : `Start ${view.days} days`}
            </Button>
          </div>
        </div>
      )}
      <ActionError message={error} />
    </section>
  )
}
