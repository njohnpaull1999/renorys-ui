'use client'

import { useEffect, useMemo, useRef } from 'react'
import {
  EventType,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
} from '@azure/msal-browser'
import { MsalProvider } from '@azure/msal-react'

import { apiScope, apiTokenRequest, isAuthConfigured, msalConfig } from '@/lib/auth/msal-config'
import { setActingUser, setTokenProvider } from '@/lib/api/client'
import { setSessionRenewalNeeded } from '@/lib/auth/session-renewal'
import { SessionRenewalPrompt } from '@/components/auth/session-renewal-prompt'

/**
 * An access token for the RENORYS API: from MSAL's cache when it can, renewed
 * silently when it can't. When Entra insists on an interaction, no token: the
 * session is marked as needing renewal and the person is asked
 * (`SessionRenewalPrompt`). This runs for background reads too (the bell's
 * poll, counters), so it must never leave the page by itself: a redirect here
 * reloaded the app at the address the session started on, which could be an
 * old approval link.
 */
async function apiToken(instance: PublicClientApplication): Promise<string | null> {
  await instance.initialize()
  const account = instance.getActiveAccount() ?? instance.getAllAccounts()[0]
  if (!account) return null
  try {
    const token = (await instance.acquireTokenSilent({ ...apiTokenRequest, account })).accessToken
    setSessionRenewalNeeded(false)
    return token
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) setSessionRenewalNeeded(true)
    return null
  }
}

/**
 * Wraps the app in MSAL's provider and keeps the API client's acting-user
 * header in sync with whichever account is currently signed in.
 *
 * When auth is not configured (`NEXT_PUBLIC_AZURE_CLIENT_ID` /
 * `NEXT_PUBLIC_AZURE_TENANT_ID` unset — e.g. local dev against a mock API),
 * this renders children directly. There is then no signed-in user unless
 * `NEXT_PUBLIC_POLARIS_DEV_USER` names one (see `ACTING_USER` in
 * `lib/api/client.ts`) — set for local development and the E2E build.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const instanceRef = useRef<PublicClientApplication | null>(null)

  const instance = useMemo(() => {
    if (!isAuthConfigured) return null
    if (!instanceRef.current) {
      const created = new PublicClientApplication(msalConfig)
      instanceRef.current = created
      // Registered here, not in an effect: children's effects run first and
      // their first API calls must already carry a token.
      if (apiScope) setTokenProvider(() => apiToken(created))
    }
    return instanceRef.current
  }, [])

  useEffect(() => {
    if (!instance) return

    let cancelled = false

    void instance.initialize().then(async () => {
      // Completes a sign-in that redirected away and back.
      const result = await instance.handleRedirectPromise()
      if (cancelled) return

      const account: AccountInfo | null =
        result?.account ?? instance.getActiveAccount() ?? instance.getAllAccounts()[0] ?? null

      if (account) {
        instance.setActiveAccount(account)
        setActingUser(account.username)
      }
    })

    const callbackId = instance.addEventCallback((event) => {
      if (
        (event.eventType === EventType.LOGIN_SUCCESS ||
          event.eventType === EventType.ACQUIRE_TOKEN_SUCCESS) &&
        event.payload &&
        'account' in event.payload &&
        event.payload.account
      ) {
        const account = event.payload.account as AccountInfo
        instance.setActiveAccount(account)
        setActingUser(account.username)
      }
      if (event.eventType === EventType.LOGOUT_SUCCESS) {
        setActingUser('')
      }
    })

    return () => {
      cancelled = true
      if (callbackId) instance.removeEventCallback(callbackId)
    }
  }, [instance])

  if (!instance) {
    return <>{children}</>
  }

  return (
    <MsalProvider instance={instance}>
      {children}
      <SessionRenewalPrompt instance={instance} />
    </MsalProvider>
  )
}
