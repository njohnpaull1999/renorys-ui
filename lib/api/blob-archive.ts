/**
 * RENORYS Blob Archive (services/api/app/api/routes/blob_archive.py): SharePoint
 * files copied to Azure Blob storage, a `.url` stub left in their place, and
 * brought back ("rehydrated") from the stub's link.
 */

import { request, v1 } from '@/lib/api/client'

export interface BlobArchiveConfig {
  available: boolean
  /** True when it writes to SharePoint and Azure for real (not the local demo). */
  live: boolean
  /** Storage accounts archiving is restricted to; empty means any. Archive administrators only. */
  accounts: string[]
  defaultAccount: string
  defaultContainer: string
  /** Whether a default destination is set (what non-administrators archive to). */
  destinationConfigured?: boolean
  isAdmin: boolean
  /** Blob Archive Demonstration Mode: storage is simulated and SharePoint is only read. */
  simulated?: boolean
  /** Turned off in Settings (Blob Archive mode). */
  disabled?: boolean
}

export type BlobArchiveMode = 'replace' | 'keep'
export type BlobAccessTier = 'Hot' | 'Cool' | 'Cold'

export interface BlobArchiveJob {
  id: string
  siteUrl: string
  workspaceName: string | null
  library: string
  path: string
  account: string
  container: string
  mode: BlobArchiveMode
  tier: BlobAccessTier
  status: 'running' | 'completed' | 'partial' | 'failed'
  startedBy: string
  startedAt: string
  finishedAt: string | null
  total: number
  archived: number
  failed: number
  bytes: number
  errors: { file: string; message: string }[]
  /** Demonstration Mode: simulated. */
  simulated?: boolean
}

export interface BlobArchivedFile {
  id: string
  siteUrl: string
  library: string
  folder: string
  name: string
  size: number
  account: string
  container: string
  blob: string
  tier: BlobAccessTier
  originalKept: boolean
  status: 'archived' | 'rehydrated'
  archivedBy: string
  archivedAt: string
  rehydratedBy: string | null
  rehydratedAt: string | null
  /** The file's own access when archived: inherited from its folder, its own, or not recorded. */
  permissions?: { model: 'inherited' | 'unique' | 'unknown'; grants?: { name: string; roles: string[] }[] }
  /** Released from a permissions hold: its permissions must be re-applied. */
  permissionsToReapply?: boolean
  /** Demonstration Mode: simulated. */
  simulated?: boolean
}

export interface BlobArchiveJobBody {
  siteUrl: string
  driveId: string
  library: string
  path: string
  storageAccount: string
  container: string
  mode: BlobArchiveMode
  tier: BlobAccessTier
}

export const getBlobArchiveConfig = (signal?: AbortSignal) =>
  request<BlobArchiveConfig>(v1('/blob-archive/config'), { signal })

export const startBlobArchive = (body: BlobArchiveJobBody, signal?: AbortSignal) =>
  request<BlobArchiveJob>(v1('/blob-archive/jobs'), { method: 'POST', body, signal })

export const getBlobArchiveJob = (id: string, signal?: AbortSignal) =>
  request<BlobArchiveJob>(v1(`/blob-archive/jobs/${encodeURIComponent(id)}`), { signal })

export const listBlobArchiveJobs = (signal?: AbortSignal) =>
  request<BlobArchiveJob[]>(v1('/blob-archive/jobs'), { signal })

export const listBlobArchivedFiles = (signal?: AbortSignal, siteUrl?: string) =>
  request<BlobArchivedFile[]>(
    v1(`/blob-archive/files${siteUrl ? `?siteUrl=${encodeURIComponent(siteUrl)}` : ''}`),
    { signal },
  )

export const getBlobArchivedFile = (id: string, signal?: AbortSignal) =>
  request<BlobArchivedFile>(v1(`/blob-archive/files/${encodeURIComponent(id)}`), { signal })

/**
 * Bring it back. A file that had its own permissions (or a confidential one whose permissions weren't
 * recorded) is held: the API answers 423, and an Archive & Restore administrator passes
 * `confirmPermissions` to release it, undertaking to re-apply its permissions.
 */
export const rehydrateBlobFile = (id: string, confirmPermissions = false, signal?: AbortSignal) =>
  request<BlobArchivedFile>(
    v1(`/blob-archive/files/${encodeURIComponent(id)}/rehydrate${confirmPermissions ? '?confirm_permissions=true' : ''}`),
    { method: 'POST', signal },
  )
