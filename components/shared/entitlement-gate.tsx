'use client'

/**
 * What a person sees in place of a page their entitlements don't include
 * (both themes). The API refuses the same requests; this only explains why.
 */

import { ShieldOff } from 'lucide-react'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { canSeePage, hasNoServices, moduleOfPage, useEntitlements } from '@/hooks/use-entitlements'
import type { ModuleId } from '@/lib/api/entitlements'

/** Renders `children` unless entitlements are known and don't allow `pageId`. */
export function EntitlementGate({ pageId, children }: { pageId: string; children: React.ReactNode }) {
  const e = useEntitlements()
  if (hasNoServices(e)) {
    return (
      <Notice title="No RENORYS services assigned"
              text={e?.unverified
                ? `${e.unverified} Try again in a moment; if it persists, contact your RENORYS administrator.`
                : "Contact your organisation's RENORYS administrator to request access."} />
    )
  }
  if (!canSeePage(pageId, e)) {
    const m = moduleOfPage(pageId)
    const off = !!m && (e?.inactiveModules ?? []).includes(m as ModuleId)
    if (m === 'admin' && !off) {
      return <Notice title="For administrators only"
                     text="This Administration page is for RENORYS administrators of its service. Ask your RENORYS administrator if you need it." />
    }
    return <Notice title={off ? 'Disabled for organisation' : 'Not part of your RENORYS services'}
                   text={off
                     ? "Your organisation's RENORYS Service Administrator has switched this service off."
                     : "This page belongs to a service you haven't been assigned, or that your organisation hasn't licensed. Ask your RENORYS administrator if you need it."} />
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
