/**
 * MSAL (Microsoft Authentication Library) configuration for signing users
 * into the Polaris tenant.
 *
 * Both values are public identifiers, not secrets: the client id names this
 * app registration and the tenant id names the directory, and both are
 * visible in any access token issued to the browser regardless. What must
 * stay secret — the client secret used by the API's app-only Graph calls —
 * never appears here.
 *
 * Configure via env so the same build can point at a different app
 * registration/tenant without a code change:
 *   NEXT_PUBLIC_AZURE_CLIENT_ID
 *   NEXT_PUBLIC_AZURE_TENANT_ID
 */
import type { Configuration } from '@azure/msal-browser'

const clientId = process.env.NEXT_PUBLIC_AZURE_CLIENT_ID ?? ''
const tenantId = process.env.NEXT_PUBLIC_AZURE_TENANT_ID ?? ''

export const isAuthConfigured = clientId.length > 0 && tenantId.length > 0

/**
 * The RENORYS API's delegated scope, e.g. `api://<API client id>/access_as_user`.
 * When set, every API call carries an Entra access token for it
 * (`Authorization: Bearer …`), which the service verifies. Unset: calls carry
 * only `X-Polaris-User`, as before (the service's AUTH_MODE decides whether
 * that is still accepted).
 */
export const apiScope = (process.env.NEXT_PUBLIC_POLARIS_API_SCOPE ?? '').trim()

export const msalConfig: Configuration = {
  auth: {
    clientId,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    redirectUri: typeof window !== 'undefined' ? window.location.origin : '/',
    postLogoutRedirectUri:
      typeof window !== 'undefined' ? window.location.origin : '/',
  },
  cache: {
    // localStorage rather than sessionStorage: a refresh or a new tab should
    // not force a re-login for what is, today, a read-mostly console.
    cacheLocation: 'localStorage',
    storeAuthStateInCookie: false,
  },
}

/**
 * The only scope requested at sign-in. `User.Read` is delegated and lets the
 * signed-in user read their own profile — enough to prove who they are.
 * Nothing here grants access to other users or to provisioning; those stay
 * on the API's own app-only Graph credentials.
 */
export const loginRequest = {
  scopes: ['User.Read'],
  // Consent to the API scope at sign-in, so the first API call needs no prompt.
  extraScopesToConsent: apiScope ? [apiScope] : [],
}

/** The token request for API calls. */
export const apiTokenRequest = { scopes: apiScope ? [apiScope] : [] }
