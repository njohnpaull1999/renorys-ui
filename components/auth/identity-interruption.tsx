'use client'

import { useEffect, useState } from 'react'
import { BrowserAuthError, type PublicClientApplication } from '@azure/msal-browser'
import { ShieldAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { setActingUser } from '@/lib/api/client'
import { setSessionRenewalNeeded } from '@/lib/auth/session-renewal'
import { renewByPopup, renewByRedirect, signInAgain } from '@/lib/auth/sign-in'
import {
  identityInterruption,
  onIdentityInterruption,
  pinnedIdentity,
  setIdentityInterruption,
  type Interruption,
} from '@/lib/auth/window-identity'
import { workChanged } from '@/lib/work-changed'

function firstName(name: string | undefined, username: string): string {
  const n = (name ?? '').trim()
  return n ? n.split(/\s+/)[0] : username
}

function says(i: Interruption, who: string, other: string | undefined): { title: string; body: string } {
  if (i.reason === 'signed-out') {
    return {
      title: 'You were signed out in another window',
      body: `This window belongs to ${who}. It has stopped sending requests, and nothing has been done since.`,
    }
  }
  if (i.reason === 'other-account') {
    return {
      title: 'Another account signed in',
      body: `${other ?? 'Someone else'} signed in, but this window belongs to ${who}. RENORYS hasn't switched to that account, and nothing was done as them in this window.`,
    }
  }
  return {
    title: 'A request was refused to protect this window',
    body: `RENORYS checks that every request comes from the person a window belongs to. One from this window didn't come from ${who}, so the service refused it and nothing was done.`,
  }
}

/**
 * Stops the window in place when its identity is in question (lib/auth/window-identity.ts): signed
 * out in another window, another account signed in, or a request refused by the service. The page
 * underneath stays as it was, but nothing is sent until the person continues as the same identity
 * (the page then carries on) or signs in again from the start (nothing of this window's work is
 * kept for the next person).
 *
 * Without MSAL (local development, the E2E build) only a refusal by the service can happen, and the
 * one way on is to reload.
 */
export function IdentityInterruptionNotice({ instance }: { instance?: PublicClientApplication | null }) {
  const [interruption, setInterruption] = useState(identityInterruption)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => onIdentityInterruption(setInterruption), [])

  if (!interruption) return null

  const pinned = pinnedIdentity()
  const who = pinned ? `${pinned.name ?? pinned.username} (${pinned.username})` : 'the person who signed in here'
  const { title, body } = says(interruption, who, interruption.other)

  async function continueAsSame() {
    if (!instance) return
    setBusy(true)
    setProblem(null)
    try {
      if (await renewByPopup(instance)) {
        const p = pinnedIdentity()
        if (p) setActingUser(p.username)
        setSessionRenewalNeeded(false)
        setIdentityInterruption(null)
        workChanged() // the page reads again, as the same person
      } else {
        setProblem(
          `That sign-in wasn't ${pinned?.username ?? 'this window’s account'}, so it wasn't used. Try again with that account, or sign in again from the start.`,
        )
      }
    } catch (error) {
      if (error instanceof BrowserAuthError && error.errorCode === 'popup_window_error') {
        await renewByRedirect(instance) // full page: the place is kept for the same identity only
        return
      }
      // Closed or cancelled: the notice stays.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="identity-interruption-title"
        aria-describedby="identity-interruption-body"
        data-testid="identity-interruption"
        data-reason={interruption.reason}
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-6 text-sm text-foreground shadow-lg"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div className="flex flex-col gap-1.5">
            <h2 id="identity-interruption-title" className="text-base font-semibold">
              {title}
            </h2>
            <p id="identity-interruption-body" className="text-muted-foreground">
              {body}
            </p>
          </div>
        </div>
        {problem && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-destructive">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {instance ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void signInAgain(instance)}>
                Sign in again
              </Button>
              {pinned && (
                <Button disabled={busy} onClick={() => void continueAsSame()} data-testid="identity-continue">
                  {busy ? 'Signing in…' : `Continue as ${firstName(pinned.name, pinned.username)}`}
                </Button>
              )}
            </>
          ) : (
            <Button onClick={() => window.location.reload()}>Reload this window</Button>
          )}
        </div>
      </div>
    </div>
  )
}
