/**
 * Whether the signed-in session needs the person to renew it.
 *
 * When a token can't be renewed silently (Entra wants an interaction: a browser refresh token is held
 * for at most 24 hours, and the hidden-frame renewal fails when the browser blocks third-party
 * cookies), the app must not leave the page on its own. That used to happen: a background poll
 * redirected to Entra, which returned to the address the session had started on. That could be an
 * approval link from days before. Now the token provider marks the session as needing renewal and
 * returns no token, and the prompt (`SessionRenewalPrompt`) lets the person renew when they choose.
 */

type Listener = (needed: boolean) => void

let needed = false
const listeners = new Set<Listener>()

export function sessionRenewalNeeded(): boolean {
  return needed
}

export function setSessionRenewalNeeded(value: boolean): void {
  if (needed === value) return
  needed = value
  listeners.forEach((fn) => fn(value))
}

export function onSessionRenewal(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
