'use client'

/**
 * Power Platform governance: Access Reviews, Certifications and Recertify &
 * Renew for environments and apps. Test data until the Power Platform admin
 * connection exists; every page says so.
 */

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import { getPpAccessReviews, getPpCertifications, getPpRecertify } from '@/lib/api/pp-governance'
import { Card, Frame, Loading, Stat, Table, date, td } from '@/components/shared/ai/copilot-governance'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import type { Sensitivity } from '@/lib/view-models'

const STATE_TONE: Record<string, Tone> = {
  Overdue: 'danger',
  'Never certified': 'neutral',
  Due: 'warning',
  'Due soon': 'warning',
  'Up to date': 'success',
  Certified: 'success',
}

const who = (upn: string | null) => (upn ? upn.split('@')[0] : '—')

export function PpAccessReviewsPage(_: { navigate: Navigate }) {
  const { data } = useApi(getPpAccessReviews)
  return (
    <Frame
      mark="environments"
      title="Power Platform access reviews"
      description="Who can make, administer and share in each environment, and which need their owner's review."
      note={data?.note}
    >
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={data.summary.environments} label="Environments" />
            <Stat value={data.summary.overdue} label="Reviews overdue" danger={data.summary.overdue > 0} />
            <Stat value={data.summary.due} label="Reviews due" />
            <Stat value={data.summary.guestMakers} label="Guest makers" danger={data.summary.guestMakers > 0} />
          </div>
          <Card title="Environments">
            <Table head={['Environment', 'Classification', 'Owners', 'Makers', 'Admins', 'Guests', 'Last reviewed', 'Review']} min={900}>
              {data.items.map((e) => (
                <tr key={e.environment} className="border-b border-border/60 align-top last:border-0">
                  <td className={td}>
                    <span className="font-medium text-foreground">{e.environment}</span>
                    <span className="block text-xs text-muted-foreground">
                      {e.type} · {e.division}
                    </span>
                    {e.reasons.length > 0 && (
                      <span className="block text-xs text-muted-foreground">{e.reasons.join(' · ')}</span>
                    )}
                  </td>
                  <td className={td}>
                    <SensitivityBadge sensitivity={e.classification as Sensitivity} compact />
                  </td>
                  <td className={cn(td, 'text-muted-foreground')}>
                    {who(e.owner)}
                    {e.secondaryOwner && <>, {who(e.secondaryOwner)}</>}
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{e.makers}</td>
                  <td className={cn(td, 'tabular-nums')}>{e.admins}</td>
                  <td className={cn(td, 'tabular-nums', e.guests > 0 && 'text-destructive')}>{e.guests}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{e.lastReviewed ? date(e.lastReviewed) : 'Never'}</td>
                  <td className={td}>
                    <ToneBadge tone={STATE_TONE[e.state]}>{e.state}</ToneBadge>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

export function PpCertificationsPage(_: { navigate: Navigate }) {
  const { data } = useApi(getPpCertifications)
  return (
    <Frame
      mark="environments"
      title="Power Platform certifications"
      description="Which environments are certified, and until when."
      note={data?.note}
    >
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={data.summary.Certified} label="Certified" />
            <Stat value={data.summary['Due soon']} label="Due in 30 days" />
            <Stat value={data.summary.Overdue} label="Overdue" danger={data.summary.Overdue > 0} />
            <Stat value={data.summary['Never certified']} label="Never certified" />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Card title="Environments">
              <Table head={['Environment', 'Classification', 'Owner', 'Last certified', 'Due', 'Status']} min={720}>
                {data.items.map((e) => (
                  <tr key={e.environment} className="border-b border-border/60 last:border-0">
                    <td className={td}>
                      <span className="font-medium text-foreground">{e.environment}</span>
                      <span className="block text-xs text-muted-foreground">
                        {e.type} · {e.division}
                      </span>
                    </td>
                    <td className={td}>
                      <SensitivityBadge sensitivity={e.classification as Sensitivity} compact />
                    </td>
                    <td className={cn(td, 'text-muted-foreground')}>{who(e.owner)}</td>
                    <td className={cn(td, 'text-muted-foreground')}>
                      {e.lastCertified ? date(e.lastCertified) : 'Never'}
                    </td>
                    <td className={cn(td, 'text-muted-foreground')}>
                      {e.dueOn ? date(e.dueOn) : '—'}
                      {e.daysLeft != null && (
                        <span className={cn('block text-xs', e.daysLeft < 0 && 'text-destructive')}>
                          {e.daysLeft < 0 ? `${-e.daysLeft} days overdue` : `${e.daysLeft} days left`}
                        </span>
                      )}
                    </td>
                    <td className={td}>
                      <ToneBadge tone={STATE_TONE[e.state]}>{e.state}</ToneBadge>
                    </td>
                  </tr>
                ))}
              </Table>
            </Card>
            <Card title="Certification policy">
              <p className="text-xs text-muted-foreground">POL-PP-02 · how often each classification is re-certified.</p>
              <ul className="flex flex-col divide-y divide-border/60">
                {data.policy.map((p) => (
                  <li key={p.classification} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex flex-col items-start gap-1">
                      <SensitivityBadge sensitivity={p.classification as Sensitivity} />
                      <span className="text-xs text-muted-foreground">
                        {p.inScope} {p.inScope === 1 ? 'environment' : 'environments'} in scope
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-foreground">Every {p.cadenceDays} days</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </Frame>
  )
}

export function PpRecertifyRenewPage(_: { navigate: Navigate }) {
  const { data } = useApi(getPpRecertify)
  return (
    <Frame
      mark="environments"
      title="Power Platform recertify & renew"
      description="Environments and apps to recertify, retire or delete: inactive, expiring, over-shared or single-owner."
      note={data?.note}
    >
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat value={data.summary.inQueue} label="Needing attention" danger={data.summary.inQueue > 0} />
            <Stat value={data.summary.environments} label="Environments" />
            <Stat value={data.summary.apps} label="Apps" />
          </div>
          <Card title="Queue">
            <Table head={['Name', 'Type', 'Owner', 'Why', 'Last activity', 'Suggested']} min={820}>
              {data.items.map((q) => (
                <tr key={`${q.kind}-${q.name}`} className="border-b border-border/60 align-top last:border-0">
                  <td className={td}>
                    <span className="font-medium text-foreground">{q.name}</span>
                    {q.kind === 'App' && <span className="block text-xs text-muted-foreground">in {q.environment}</span>}
                  </td>
                  <td className={cn(td, 'text-muted-foreground')}>{q.kind}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{who(q.owner)}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{q.reasons.join(' · ')}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{date(q.lastActivity)}</td>
                  <td className={td}>
                    <ToneBadge tone={q.suggestedAction === 'Recertify' ? 'warning' : 'danger'}>{q.suggestedAction}</ToneBadge>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}
