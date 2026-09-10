'use client'

import { useApi } from '@/hooks/use-api'
import { getMe } from '@/lib/api/client'
import type { Principal } from '@/lib/api/types'

/**
 * The signed-in user, as the service reports them.
 *
 * Returns null until it loads and if the call fails — callers render a neutral
 * placeholder rather than a plausible-looking invented name, which in a
 * governance console would be worse than an obvious gap.
 */
export function useCurrentUser(): { user: Principal | null; loading: boolean } {
  const { data, loading } = useApi(getMe)
  return { user: data, loading }
}

/** Initials for an avatar, or a neutral placeholder. */
export function initialsOf(user: Principal | null): string {
  if (!user) return '··'
  return user.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
