'use client'

/**
 * What a Business Owner sees about their workspace's lock (both themes).
 *
 * - Locked in SharePoint: "Workspace access suspended", why, and the customer's own Service Desk
 *   instructions (Settings → Workspace locking; cleaned HTML with links and contact details). Only a
 *   Service Administrator unlocks it, against a ticket from that Service Desk.
 * - Temporarily unlocked: until when, and that the full renewal must be completed before then.
 * - Held in RENORYS only (locks not carried out in Microsoft 365): what is pending.
 */

import { Clock, Lock } from 'lucide-react'

import type { WorkspaceRenewal } from '@/lib/api/lifecycle'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatWhen } from '@/components/shared/governance/kit-page'

export function ServiceDeskInstructions({ html, testId = 'service-desk-instructions' }: { html: string; testId?: string }) {
  return (
    <div
      className="prose prose-sm max-w-none text-sm dark:prose-invert [&_a]:text-primary [&_a]:underline"
      // Cleaned by the service on save and again when read (allow-listed tags, https/mailto links only).
      dangerouslySetInnerHTML={{ __html: html }}
      data-testid={testId}
    />
  )
}

export function WorkspaceLockNotice({ lock }: { lock: WorkspaceRenewal['lock'] }) {
  if (!lock.locked) return null
  const reasons = lock.reasons.length ? lock.reasons.join('; ') : 'Locked'
  if (lock.temporaryUntil) {
    return (
      <Alert data-testid="workspace-renewal-temporary">
        <Clock />
        <AlertTitle>Temporarily unlocked until {formatWhen(lock.temporaryUntil)}</AlertTitle>
        <AlertDescription>
          Outstanding: {reasons}. Complete the full renewal before then; otherwise the workspace is locked again automatically.
        </AlertDescription>
      </Alert>
    )
  }
  if (lock.inForce) {
    return (
      <section
        className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
        role="alert"
        data-testid="workspace-renewal-locked"
      >
        <h2 className="flex items-center gap-2 text-sm font-semibold text-destructive">
          <Lock className="size-4" aria-hidden /> Workspace access suspended
        </h2>
        <p className="text-sm">
          This workspace has been locked: {reasons.toLowerCase()}. Its content and permissions are kept. Only a Service Administrator
          can unlock it, against a service ticket.
        </p>
        {lock.serviceDesk && <ServiceDeskInstructions html={lock.serviceDesk} />}
      </section>
    )
  }
  return (
    <Alert variant="destructive" data-testid="workspace-renewal-locked">
      <Lock />
      <AlertTitle>{lock.status}</AlertTitle>
      <AlertDescription>
        {reasons}. Content and permissions are kept. {lock.note} Only a Service Administrator can unlock it, against a service ticket.
        {lock.serviceDesk && <ServiceDeskInstructions html={lock.serviceDesk} />}
      </AlertDescription>
    </Alert>
  )
}
