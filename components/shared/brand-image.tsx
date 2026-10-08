import { cn } from '@/lib/utils'

/**
 * RenOrisX artwork, optimised for production: WebP at the sizes it is shown
 * (48 px for navigation, 128 px for cards and banners, enough for 2x screens),
 * in the versioned `/brand/renorisx/v2/` folder, which is served with a
 * long-lived immutable cache (next.config.mjs). Changing an image means a new
 * folder (v3), never editing a file in place.
 *
 * Always sets width and height, so nothing shifts as images arrive; loads
 * eagerly by default (above the fold), lazily when asked.
 */
export const BRAND_ASSETS = '/brand/renorisx/v2'

export type BrandArt =
  | 'agent'
  | 'agent-chat'
  | 'ai'
  | 'ai-agent'
  | 'approvals'
  | 'apps'
  | 'archive'
  | 'azure-storage'
  | 'compliance'
  | 'copilot'
  | 'documents'
  | 'entra-id'
  | 'environments'
  | 'exchange'
  | 'flows'
  | 'governance'
  | 'insights'
  | 'knowledge'
  | 'migration'
  | 'migrations'
  | 'onedrive'
  | 'outlook'
  | 'policies'
  | 'power-platform'
  | 'security'
  | 'settings'
  | 'sharepoint'
  | 'sharepoint-365'
  | 'storage'
  | 'taxonomy'
  | 'teams'
  | 'teams-365'
  | 'users'
  | 'workspaces'

export function BrandImage({
  name,
  size,
  className,
  lazy = false,
  priority = false,
}: {
  name: BrandArt
  /** Displayed size in CSS pixels. */
  size: number
  className?: string
  /** Below the fold: let the browser defer it. */
  lazy?: boolean
  /** The page's main visual: fetch it first. */
  priority?: boolean
}) {
  const file = size <= 24 ? 48 : 128
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static, pre-sized brand asset (images are unoptimized in next.config)
    <img
      src={`${BRAND_ASSETS}/${name}-${file}.webp`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      className={cn('shrink-0 object-contain', className)}
    />
  )
}
