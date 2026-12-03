'use client'

/**
 * What a person sees in place of a page their entitlements don't include
 * (both themes). The API refuses the same requests; this only explains why.
 */

import { ShieldOff } from 'lucide-react'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { canSeePage, hasNoServices, useEntitlements } from '@/hooks/use-entitlements'

/** Renders `children` unless entitlements are known and don't allow `pageId`. */
export function EntitlementGate({ pageId, children }: { pageId: string; children: React.ReactNode }) {
  const e = useEntitlements()
  if (hasNoServices(e)) {
    return (
      <Notice title="No RENORYS services assigned"
              text={e?.unverified
                ? `${e.unverified} Try again in a moment; if it persists, contact your RENORYS administrator.`
                : "You haven't been assigned any RENORYS services yet. Ask your RENORYS administrator to add you to the right group."} />
    )
  }
  if (!canSeePage(pageId, e)) {
    return <Notice title="Not part of your RENORYS services"
                   text="This page belongs to a module you haven't been assigned, or that your organisation hasn't licensed. Ask your RENORYS administrator if you need it." />
  }
  return <>{children}</>
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <Empty className="flex-1 py-24" data-testid="entitlement-notice">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ShieldOff />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
