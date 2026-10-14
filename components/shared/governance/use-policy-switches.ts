'use client'

import { useCallback, useEffect, useState } from 'react'

import { isApiConfigured } from '@/lib/api/client'
import { getPolicySwitches, setPolicySwitch, type PolicySwitches } from '@/lib/api/governance'

/**
 * The Policies page's switches, wired to the governance service for the
 * policies it can switch off (GET/PUT /governance/policies). The others keep
 * their catalogue state and can't be toggled: the service always applies them,
 * or doesn't enforce them yet.
 */
export function usePolicySwitches<P extends { id: string; code: string; enabled: boolean }>(initial: P[]) {
  const [switches, setSwitches] = useState<PolicySwitches | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getPolicySwitches(controller.signal)
      .then(setSwitches)
      .catch((e) => !controller.signal.aborted && setError(e instanceof Error ? e.message : String(e)))
    return () => controller.abort()
  }, [])

  const switchable = useCallback((code: string) => Boolean(switches?.switchable.includes(code)), [switches])

  const policies: P[] = initial.map((p) =>
    switches && switches.switchable.includes(p.code) ? { ...p, enabled: !switches.disabled.includes(p.code) } : p,
  )

  const toggle = useCallback(
    (id: string) => {
      const policy = policies.find((p) => p.id === id)
      if (!policy || !switchable(policy.code) || !switches?.canChange) return
      setBusy(policy.code)
      setError(null)
      setPolicySwitch(policy.code, !policy.enabled)
        .then(setSwitches)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)))
        .finally(() => setBusy(null))
    },
    [policies, switchable, switches],
  )

  /** The switch's tooltip and whether it can be used. */
  const control = (p: P) => {
    if (!switchable(p.code)) {
      return { disabled: true, title: `${p.enabled ? 'On' : 'Off'} · not switchable here yet` }
    }
    if (!switches?.canChange) return { disabled: true, title: 'Only a governance admin can change policies' }
    return {
      disabled: busy === p.code,
      title: p.enabled ? 'On · applied to every new request' : 'Off · switched off by an administrator',
    }
  }

  return { policies, toggle, control, error }
}
