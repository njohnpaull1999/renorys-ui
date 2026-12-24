'use client'

import { useEffect, useState } from 'react'
import { BrowserAuthError, type PublicClientApplication } from '@azure/msal-browser'

import { Button } from '@/components/ui/button'
import { apiTokenRequest } from '@/lib/auth/msal-config'
import { onSessionRenewal, sessionRenewalNeeded, setSessionRenewalNeeded } from '@/lib/auth/session-renewal'
import { workChanged } from '@/lib/work-changed'

/**
 * Asks the person to renew their sign-in when Entra requires it, instead of leaving the page.
 * Renewal opens a sign-in window, so the page, its tab, filters, search and sorting stay as they are.
 * A full-page sign-in is used only if the browser blocks that window, and then only because the
 * person asked for it.
 */
export function SessionRenewalPrompt({ instance }: { instance: PublicClientApplication }) {
  const [needed, setNeeded] = useState(sessionRenewalNeeded)
  const [busy, setBusy] = useState(false)

  useEffect(() => onSessionRenewal(setNeeded), [])

  if (!needed) return null

  async function renew() {
    setBusy(true)
    const account = instance.getActiveAccount() ?? instance.getAllAccounts()[0]
    try {
      await instance.acquireTokenPopup({ ...apiTokenRequest, ...(account ? { account } : {}) })
      setSessionRenewalNeeded(false)
      workChanged() // counters and open lists read again with the renewed sign-in
    } catch (error) {
      if (error instanceof BrowserAuthError && error.errorCode === 'popup_window_error') {
        await instance.acquireTokenRedirect({ ...apiTokenRequest, ...(account ? { account } : {}) })
        return
      }
      // Closed or cancelled: the prompt stays, nothing else changes.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="status"
      data-testid="session-renewal"
      className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground shadow-lg"
    >
      <span>Your sign-in needs renewing. This page stays as it is.</span>
      <Button size="sm" onClick={() => void renew()} disabled={busy}>
        {busy ? 'Renewing…' : 'Renew sign-in'}
      </Button>
    </div>
  )
}
