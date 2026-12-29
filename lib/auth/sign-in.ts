/**
 * The ways a window leaves for Entra, each keeping identity isolation (lib/auth/window-identity.ts)
 * and the person's place (lib/auth/kept-place.ts).
 */

import type { AccountInfo, AuthenticationResult, IPublicClientApplication as PublicClientApplication } from '@azure/msal-browser'

import { apiTokenRequest, loginRequest } from '@/lib/auth/msal-config'
import { forgetPlace, savePlace } from '@/lib/auth/kept-place'
import {
  forgetIdentity,
  identityOf,
  pinIdentity,
  pinnedIdentity,
  sameIdentity,
  setIdentityInterruption,
} from '@/lib/auth/window-identity'

/** This window's own account in MSAL's cache, or null when it has gone (signed out elsewhere). */
export function windowAccount(instance: PublicClientApplication): AccountInfo | null {
  const pinned = pinnedIdentity()
  if (!pinned) return null
  return (
    instance.getAccountByHomeId(pinned.homeAccountId) ??
    instance.getAllAccounts().find((a) => sameIdentity(identityOf(a), pinned)) ??
    null
  )
}

/** Who to ask Entra for: this window's account if cached, else its sign-in name as a hint. */
function asThisWindow(instance: PublicClientApplication) {
  const account = windowAccount(instance)
  const pinned = pinnedIdentity()
  return account ? { account } : pinned ? { loginHint: pinned.username } : {}
}

/**
 * A full-page renewal as the same identity. The place is written down first and restored on return
 * only if the same identity comes back.
 */
export async function renewByRedirect(instance: PublicClientApplication): Promise<void> {
  const pinned = pinnedIdentity()
  if (pinned) savePlace(pinned.oid)
  await instance.acquireTokenRedirect({ ...apiTokenRequest, ...asThisWindow(instance) })
}

/**
 * Accepts the result of an interactive sign-in in this window only if it is this window's identity.
 * Another account is refused: the window is interrupted and keeps its own identity.
 */
export function acceptOnlySameIdentity(result: AuthenticationResult): boolean {
  if (!result.account) return false
  const back = identityOf(result.account)
  const pinned = pinnedIdentity()
  if (!pinned) {
    pinIdentity(back)
    return true
  }
  if (!sameIdentity(back, pinned)) {
    setIdentityInterruption({ reason: 'other-account', other: back.username })
    return false
  }
  pinIdentity({ ...pinned, homeAccountId: back.homeAccountId })
  return true
}

/** Renewal in a sign-in window as the same identity; the page stays as it is. */
export async function renewByPopup(instance: PublicClientApplication): Promise<boolean> {
  const result = await instance.acquireTokenPopup({ ...apiTokenRequest, ...asThisWindow(instance) })
  return acceptOnlySameIdentity(result)
}

/**
 * Starts this window again with whoever signs in. Its identity and its saved place are dropped
 * first, so nothing of the previous person's work can be restored to the next.
 */
export async function signInAgain(instance: PublicClientApplication): Promise<void> {
  forgetPlace()
  forgetIdentity()
  await instance.loginRedirect({ ...loginRequest, prompt: 'select_account' })
}

/** Signs this window's account out, and forgets the window's identity and place. */
export async function signOut(instance: PublicClientApplication): Promise<void> {
  const account = windowAccount(instance)
  forgetPlace()
  forgetIdentity()
  await instance.logoutRedirect(account ? { account } : undefined)
}
