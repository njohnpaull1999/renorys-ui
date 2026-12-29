/**
 * The identity this browser window belongs to (identity isolation, UAT 24 Dec).
 *
 * MSAL keeps its sign-ins in localStorage, which every tab and every InPrivate window of the same
 * browser session share. The active account it remembers is shared too. If another window signed
 * in as someone else, or signed out, this window used to follow it without saying anything: its next
 * request carried the other person's token. Now each window keeps its own identity in sessionStorage,
 * which is per tab and survives a reload or a full-page sign-in in that tab:
 *
 * - tokens are only ever requested for this window's own account;
 * - every request names it (`X-Renorys-Session`), and the API refuses a request whose sign-in is
 *   someone else's (409 `identity_mismatch`), so the rule holds even if the front end got it wrong;
 * - when the window's account is gone, or another account turns up in it, the window stops sending
 *   requests and says so in place (`IdentityInterruption`), until the person continues as the same
 *   identity or signs in again from the start.
 *
 * Nothing here weakens sign-in: it only narrows which of the cached sign-ins a window may use.
 */

export interface WindowIdentity {
  /** MSAL's key for the account in its cache. */
  homeAccountId: string
  /** The Entra object id: what the API compares. */
  oid: string
  username: string
  name?: string
}

/** The subset of MSAL's AccountInfo this needs (kept loose so it can be tested without MSAL). */
export interface AccountLike {
  homeAccountId: string
  localAccountId: string
  username: string
  name?: string
  idTokenClaims?: { oid?: unknown }
}

export const SESSION_HEADER = 'X-Renorys-Session'
const KEY = 'renorys.window-identity'

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function identityOf(account: AccountLike): WindowIdentity {
  const claimed = account.idTokenClaims?.oid
  return {
    homeAccountId: account.homeAccountId,
    oid: typeof claimed === 'string' && claimed ? claimed : account.localAccountId,
    username: account.username,
    name: account.name,
  }
}

export function sameIdentity(a: WindowIdentity | null | undefined, b: WindowIdentity | null | undefined): boolean {
  return Boolean(a && b && a.oid && a.oid.toLowerCase() === b.oid.toLowerCase())
}

export function pinnedIdentity(): WindowIdentity | null {
  const raw = storage()?.getItem(KEY)
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as WindowIdentity
    return v && typeof v.oid === 'string' && typeof v.homeAccountId === 'string' ? v : null
  } catch {
    return null
  }
}

export function pinIdentity(identity: WindowIdentity): void {
  storage()?.setItem(KEY, JSON.stringify(identity))
}

export function forgetIdentity(): void {
  storage()?.removeItem(KEY)
}

/** The header naming this window's identity, when it has one. */
export function sessionHeader(): Record<string, string> {
  const pinned = pinnedIdentity()
  return pinned ? { [SESSION_HEADER]: pinned.oid } : {}
}

// ---- What to do when the boot finds an account (pure: tested in e2e/unit/window-identity.test.mts) ----

export type Settled =
  | { kind: 'pinned'; identity: WindowIdentity }
  | { kind: 'interrupted'; identity: WindowIdentity; reason: InterruptionReason; other?: string }
  | { kind: 'none' }

/**
 * Decides this window's identity when the app starts.
 *
 * - `returned`: the account a sign-in started in this window came back with (a redirect).
 * - `pinned`: the identity the window already had (sessionStorage).
 * - `cached`: finds an account in MSAL's shared cache by its key.
 * - `fallback`: the account a brand-new window would adopt (MSAL's active account, or the only one).
 *
 * An existing window never adopts a different identity: if a sign-in in it returns someone else, or
 * its account has gone from the cache, it is interrupted and keeps its own identity until the person
 * decides. Only a window with no identity yet takes one.
 */
export function settleIdentity(
  returned: AccountLike | null,
  pinned: WindowIdentity | null,
  cached: (homeAccountId: string) => AccountLike | null,
  fallback: AccountLike | null,
): Settled {
  if (pinned) {
    if (returned) {
      const back = identityOf(returned)
      return sameIdentity(back, pinned)
        ? { kind: 'pinned', identity: { ...pinned, homeAccountId: back.homeAccountId } }
        : { kind: 'interrupted', identity: pinned, reason: 'other-account', other: back.username }
    }
    return cached(pinned.homeAccountId)
      ? { kind: 'pinned', identity: pinned }
      : { kind: 'interrupted', identity: pinned, reason: 'signed-out' }
  }
  const chosen = returned ?? fallback
  return chosen ? { kind: 'pinned', identity: identityOf(chosen) } : { kind: 'none' }
}

// ---- Interruption: the window stops sending requests until the person decides ----

export type InterruptionReason = 'signed-out' | 'other-account' | 'refused'

export interface Interruption {
  reason: InterruptionReason
  /** The other account, when one turned up. */
  other?: string
}

type Listener = (value: Interruption | null) => void
let interruption: Interruption | null = null
const listeners = new Set<Listener>()

export function identityInterruption(): Interruption | null {
  return interruption
}

export function setIdentityInterruption(value: Interruption | null): void {
  // The first reason is kept: it is what happened; later ones are its consequences.
  if (value && interruption) return
  if (!value && !interruption) return
  interruption = value
  listeners.forEach((fn) => fn(value))
}

export function onIdentityInterruption(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

// ---- Settled: pages don't start (and read nothing) before the window's identity is known ----

let settled = false
const settledListeners = new Set<() => void>()

export function identitySettled(): boolean {
  return settled
}

export function markIdentitySettled(): void {
  if (settled) return
  settled = true
  settledListeners.forEach((fn) => fn())
}

export function onIdentitySettled(fn: () => void): () => void {
  settledListeners.add(fn)
  return () => {
    settledListeners.delete(fn)
  }
}
