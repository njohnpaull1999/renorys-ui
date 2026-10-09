/**
 * Application configuration and feature flags.
 *
 * Read once from the environment at build time (`NEXT_PUBLIC_*`), so a flag
 * is changed by configuration and a redeploy, never by editing components.
 * A disabled feature keeps its implementation; only its UI is hidden.
 */

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback
  return !['false', '0', 'off', 'no'].includes(value.trim().toLowerCase())
}

export const featureFlags = {
  /** The Live Summary panel beside the create-workspace conversation (default on). */
  liveSummaryEnabled: flag(process.env.NEXT_PUBLIC_LIVE_SUMMARY_ENABLED, true),
  /**
   * The ROT approval workflow preview on AI ROT Intelligence (default off). The
   * approval API and its persistence don't exist yet, so even when on the page
   * only previews the workflow; nothing is approved from it.
   */
  rotApprovalsEnabled: flag(process.env.NEXT_PUBLIC_ROT_APPROVALS_ENABLED, false),
} as const
