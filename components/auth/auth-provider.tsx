'use client'

import { useEffect, useMemo, useRef } from 'react'
import {
  EventType,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
  type AuthenticationResult,
} from '@azure/msal-browser'
import { MsalProvider } from '@azure/msal-react'

import { apiScope, apiTokenRequest, isAuthConfigured, msalConfig } from '@/lib/auth/msal-config'
import { setActingUser, setTokenProvider } from '@/lib/api/client'
import { setSessionRenewalNeeded } from '@/lib/auth/session-renewal'
import { clearAuthResponseFromAddress, restorePlace } from '@/lib/auth/kept-place'
import { windowAccount } from '@/lib/auth/sign-in'
import {
  identityInterruption,
  identityOf,
  markIdentitySettled,
  pinIdentity,
  pinnedIdentity,
  sameIdentity,
  setIdentityInterruption,
  settleIdentity,
} from '@/lib/auth/window-identity'
import { SessionRenewalPrompt } from '@/components/auth/session-renewal-prompt'
import { IdentityInterruptionNotice } from '@/components/auth/identity-interruption'

/**
 * Whether this page was loaded by a sign-in window or a hidden renewal frame, to hand Entra's
 * answer back to the window that asked. MSAL in that window reads the answer from the address; the
 * app must not start here as well (UAT, 24 Dec: the full app loaded inside a sign-in window).
 */
function isAuthHelperWindow(): boolean {
  if (typeof window === 'undefined') return false
  const answer = /(^#|&)(code|error|state)=/.test(window.location.hash)
  if (!answer) return false
  const framed = window.parent !== window
  const popup = Boolean(window.opener) && window.opener !== window
  return framed || popup
}

/**
 * An access token for the RENORYS API, for this window's own account only: from MSAL's cache when
 * it can, renewed silently when it can't. Never for another cached account, whatever MSAL's shared
 * active account is. When Entra insists on an interaction, no token: the session is marked as
 * needing renewal and the person is asked (`SessionRenewalPrompt`). This runs for background reads
 * too (the bell's poll, counters), so it must never leave the page by itself.
 */
async function apiToken(instance: PublicClientApplication, ready: Promise<void>): Promise<string | null> {
  await ready
  if (identityInterruption()) return null
  const account = windowAccount(instance)
  if (!account) {
    // The window had an identity and its account has gone (signed out in another window).
    if (pinnedIdentity()) setIdentityInterruption({ reason: 'signed-out' })
    return null
  }
  try {
    const token = (await instance.acquireTokenSilent({ ...apiTokenRequest, account })).accessToken
    setSessionRenewalNeeded(false)
    return token
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) setSessionRenewalNeeded(true)
    return null
  }
}

/** Decides the window's identity once MSAL has handled any sign-in that returned to this page. */
function settle(instance: PublicClientApplication, result: AuthenticationResult | null): void {
  // Only a window with no identity yet uses this: what a new tab has always started as.
  const fallback = instance.getActiveAccount() ?? instance.getAllAccounts()[0] ?? null
  const outcome = settleIdentity(
    result?.account ?? null,
    pinnedIdentity(),
    (id) => instance.getAccountByHomeId(id),
    fallback,
  )
  if (outcome.kind === 'pinned') {
    pinIdentity(outcome.identity)
    setActingUser(outcome.identity.username)
    const account = instance.getAccountByHomeId(outcome.identity.homeAccountId)
    // Shared by every window, so it only decides what a brand-new window starts as.
    if (account) instance.setActiveAccount(account)
    restorePlace(outcome.identity.oid)
  } else if (outcome.kind === 'interrupted') {
    setActingUser(outcome.identity.username)
    setIdentityInterruption({ reason: outcome.reason, other: outcome.other })
    restorePlace(null) // dropped unread
  } else {
    restorePlace(null)
  }
  clearAuthResponseFromAddress()
  markIdentitySettled()
}

/**
 * Wraps the app in MSAL's provider and keeps the API client's identity to this window's own
 * signed-in account (lib/auth/window-identity.ts).
 *
 * When auth is not configured (`NEXT_PUBLIC_AZURE_CLIENT_ID` /
 * `NEXT_PUBLIC_AZURE_TENANT_ID` unset — e.g. local dev against a mock API),
 * this renders children directly. There is then no signed-in user unless
 * `NEXT_PUBLIC_POLARIS_DEV_USER` names one (see `ACTING_USER` in
 * `lib/api/client.ts`) — set for local development and the E2E build.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const instanceRef = useRef<PublicClientApplication | null>(null)
  const helper = useMemo(isAuthHelperWindow, [])

  const instance = useMemo(() => {
    if (!isAuthConfigured || helper) return null
    if (!instanceRef.current) {
      const created = new PublicClientApplication(msalConfig)
      instanceRef.current = created
      // The window's identity is decided before any page reads anything.
      const ready = created
        .initialize()
        .then(() => created.handleRedirectPromise())
        .then((result) => settle(created, result))
        .catch(() => settle(created, null))
      // Registered here, not in an effect: children's effects run first and
      // their first API calls must already carry a token.
      if (apiScope) setTokenProvider(() => apiToken(created, ready))
    }
    return instanceRef.current
  }, [helper])

  useEffect(() => {
    if (!instance) return
    // Tells this window when another window adds or removes a sign-in (shared storage).
    instance.enableAccountStorageEvents()

    const callbackId = instance.addEventCallback((event) => {
      if (
        (event.eventType === EventType.LOGIN_SUCCESS || event.eventType === EventType.ACQUIRE_TOKEN_SUCCESS) &&
        event.payload &&
        'account' in event.payload &&
        event.payload.account
      ) {
        const account = event.payload.account as AccountInfo
        const pinned = pinnedIdentity()
        if (!pinned) {
          pinIdentity(identityOf(account))
          setActingUser(account.username)
        } else if (!sameIdentity(identityOf(account), pinned)) {
          // Never switch: the window keeps its own identity and says what happened.
          setIdentityInterruption({ reason: 'other-account', other: account.username })
        }
      }
      if (event.eventType === EventType.ACCOUNT_REMOVED && event.payload) {
        const pinned = pinnedIdentity()
        const removed = event.payload as AccountInfo
        if (pinned && removed.homeAccountId === pinned.homeAccountId) {
          setIdentityInterruption({ reason: 'signed-out' })
        }
      }
    })

    return () => {
      if (callbackId) instance.removeEventCallback(callbackId)
      instance.disableAccountStorageEvents()
    }
  }, [instance])

  if (helper) return null

  if (!instance) {
    return (
      <>
        {children}
        <IdentityInterruptionNotice />
      </>
    )
  }

  return (
    <MsalProvider instance={instance}>
      {children}
      <SessionRenewalPrompt instance={instance} />
      <IdentityInterruptionNotice instance={instance} />
    </MsalProvider>
  )
}
