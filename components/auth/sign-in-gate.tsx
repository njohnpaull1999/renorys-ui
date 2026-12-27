'use client'

import { useEffect, useState } from 'react'
import { useMsal, useIsAuthenticated } from '@azure/msal-react'
import { InteractionStatus } from '@azure/msal-browser'

import { isAuthConfigured, loginRequest } from '@/lib/auth/msal-config'
import { onIdentityInterruption, onIdentitySettled, pinnedIdentity } from '@/lib/auth/window-identity'
import { Button } from '@/components/ui/button'
import { RenorysLettering, RenorysMark } from '@/components/shared/polaris-mark'
import { SignatureWordmark } from '@/components/shared/signature-brand'
import { signatureOf, useThemeChoice } from '@/components/ui-theme'

/**
 * Gates the app behind an Entra ID sign-in.
 *
 * Renders children unconditionally when auth is not configured, so local
 * development against a demo/mock API keeps working exactly as before.
 */
export function SignInGate({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useIsAuthenticated()
  const { instance, inProgress } = useMsal()
  // Read after hydration: the server has no sessionStorage.
  const [hasIdentity, setHasIdentity] = useState(false)
  // Signature Light / Dark: the sign-in card shows the Signature lettering beside the shield.
  const choice = useThemeChoice()
  const signature = choice ? signatureOf(choice) : null
  useEffect(() => {
    const check = () => setHasIdentity(Boolean(pinnedIdentity()))
    check()
    const offSettled = onIdentitySettled(check)
    const offInterrupted = onIdentityInterruption(check)
    return () => {
      offSettled()
      offInterrupted()
    }
  }, [])

  if (!isAuthConfigured) {
    return <>{children}</>
  }

  // A window that already belongs to someone keeps its page, even if its sign-in has just gone
  // (another window signed out): the identity notice says so in place, instead of this page
  // replacing the work underneath (lib/auth/window-identity.ts).
  if (isAuthenticated || hasIdentity) {
    return <>{children}</>
  }

  const signingIn = inProgress !== InteractionStatus.None

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-xl border border-border bg-card p-8 text-center shadow-sm">
        {signature ? (
          // Signature themes: the shield beside the Signature lettering (dark-background shield in Dark).
          <div className="flex items-center gap-2 text-[28px] text-foreground" aria-hidden>
            <RenorysMark tone={signature === 'dark' ? 'dark' : 'light'} className="size-[46px]" />
            <SignatureWordmark />
          </div>
        ) : (
        <div className="flex items-center gap-1" aria-hidden>
          <RenorysMark tone="light" className="size-[46px] -translate-y-[1px]" />
          <RenorysLettering tone="light" capHeight="20px" />
        </div>
        )}
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold text-foreground">
            Sign in to RENORYS
          </h1>
          <p className="text-sm font-medium text-foreground/80">Create. Govern. Protect.</p>
          <p className="text-sm text-muted-foreground">
            Sign in with your organisation account to continue.
          </p>
        </div>
        <Button
          className="w-full"
          disabled={signingIn}
          onClick={() => {
            void instance.loginRedirect(loginRequest)
          }}
        >
          {signingIn ? 'Signing in…' : 'Sign in with Microsoft'}
        </Button>
      </div>
    </div>
  )
}
