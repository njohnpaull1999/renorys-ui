import { request, v1 } from '@/lib/api/client'
import type { ApprovalProgress } from '@/lib/api/governance'

/**
 * My Requests and My Approvals across modules (`/me/requests`, `/me/approvals`):
 * one list, one status vocabulary. Deciding still happens on each module's
 * page; `view` says which.
 */

export type WorkStatus =
  | 'Draft'
  | 'Blocked'
  | 'Awaiting Approval'
  | 'More Information Requested'
  | 'Approved'
  | 'Provisioning'
  | 'Completed'
  /** A guest creation request approved, but not every guest invited yet. */
  | 'Completed with exceptions'
  | 'Failed'
  | 'Rejected'
  | 'Cancelled'
  | 'Expired'

export interface WorkItem {
  id: string
  module: 'workspace' | 'environments' | 'migration'
  type: string
  /** Which record it is, so its details are read from that record's own endpoint. */
  family?: 'workspace' | 'access' | 'enrolment' | 'change' | 'environment' | 'migration' | 'guest-request' | 'sponsor-change'
  title: string
  status: WorkStatus
  /** The module's own word for it, when different. */
  moduleStatus: string
  requester: string | null
  createdAt: string | null
  updatedAt: string | null
  /** The page that acts on it. */
  view: string
  canDecide: boolean
  detail: string | null
  open: boolean
  /** Nominee approvals: the current stage and who it waits for. */
  stage?: string
  waitingFor?: string[]
  approvalProgress?: ApprovalProgress
}

export const getMyRequests = (signal?: AbortSignal) =>
  request<{ items: WorkItem[]; open: number }>(v1('/me/requests'), { signal })

export const getMyApprovals = (signal?: AbortSignal) =>
  request<{ items: WorkItem[]; count: number }>(v1('/me/approvals'), { signal })
