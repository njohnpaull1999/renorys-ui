'use client'

/**
 * Guest access for one workspace, where its owners manage it (both themes):
 * whether the workspace's own policy allows guests, the guest requests raised
 * for it, and, for a Business Owner, adding a guest. A Business Owner adds an existing
 * guest straight away, without approval (25 Dec 2026); the guest rules and the end
 * date still apply. This is the same record and expiry as the Guest Access page uses,
 * reached from the workspace instead of from a tenant-wide list. Administrators
 * keep that page for oversight across workspaces.
 */

import { useEffect, useState } from 'react'
import { UserRoundPlus } from 'lucide-react'

import { request, v1 } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { ChangeRequestDialog, WorkspaceChangeList } from '@/components/shared/renspace/workspace-changes'

interface GuestEligibility {
  allowed: boolean
  reason: string | null
  sharing: string
  approvedDomains: string[]
  /** `tenant`: Microsoft 365 tenant policies decide guest domains; `approved`: RENORYS also restricts them. */
  domainPolicy?: 'tenant' | 'approved'
  maxDays: number
}

const getGuestEligibility = (workspaceId: string, signal?: AbortSignal) =>
  request<GuestEligibility>(v1(`/workspaces/${encodeURIComponent(workspaceId)}/guest-eligibility`), { signal })

export function WorkspaceGuestAccess({
  workspaceId,
  workspaceName,
  canRequest,
  onChanged,
}: {
  workspaceId: string
  workspaceName?: string
  /** The viewer is a Business Owner of this workspace: may ask for guest access. */
  canRequest: boolean
  onChanged?: () => void
}) {
  const [data, setData] = useState<GuestEligibility | null>(null)
  const [asking, setAsking] = useState(false)
  const [requests, setRequests] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    getGuestEligibility(workspaceId, controller.signal)
      .then(setData)
      // Not a governed workspace, or not theirs to see: nothing is shown.
      .catch(() => undefined)
    return () => controller.abort()
  }, [workspaceId])

  if (!data) return null
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4"
      aria-label="Guest access"
      data-testid="workspace-guest-access"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-sm font-semibold text-foreground">Guest access</h3>
          <p className="text-[13px] text-muted-foreground">
            External sharing: {data.sharing}.{' '}
            {data.allowed
              ? `A Business Owner adds existing guests straight away, for at most ${data.maxDays} days.${
                  data.domainPolicy === 'tenant'
                    ? ' Guest domains are decided by your Microsoft 365 tenant policies.'
                    : data.approvedDomains.length
                      ? ` Approved domains: ${data.approvedDomains.join(', ')}.`
                      : ''
                }`
              : (data.reason ?? 'This workspace’s policy doesn’t allow guests.')}
          </p>
        </div>
        {canRequest && data.allowed && (
          <Button size="sm" variant="outline" onClick={() => setAsking(true)} data-testid="request-guest-access">
            <UserRoundPlus className="size-4" /> Add guest
          </Button>
        )}
      </div>
      <WorkspaceChangeList
        workspaceId={workspaceId}
        family="guest"
        revision={requests}
        onChanged={() => {
          setRequests((n) => n + 1)
          onChanged?.()
        }}
      />
      <ChangeRequestDialog
        workspaceId={workspaceId}
        workspaceName={workspaceName ?? 'This workspace'}
        mode="guest"
        owners={[]}
        approvedDomains={data.approvedDomains}
        open={asking}
        onClose={() => setAsking(false)}
        onDone={() => {
          setRequests((n) => n + 1)
          onChanged?.()
        }}
      />
    </section>
  )
}
