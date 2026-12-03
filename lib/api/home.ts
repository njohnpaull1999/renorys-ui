/** Compact Home KPIs for the signed-in user (`GET /home/kpis`). */

import type { ModuleId } from '@/lib/api/entitlements'
import { request, v1 } from '@/lib/api/client'

export interface HomeKpis {
  myWorkspaces: number
  /** Null when Microsoft Graph was asked and failed (see `teamsError`). */
  myTeams: number | null
  myAgents: number
  aiReadyWorkspaces: number
  environments: number
  apps: number
  flows: number
  teamsSource: 'graph' | 'demo'
  teamsError: string | null
  powerPlatformSource: string
}

export const getHomeKpis = (signal?: AbortSignal) => request<HomeKpis>(v1('/home/kpis'), { signal })

/* ---------------------------------------------------------- personalised Home */


/** One row on the personalised Home: a workspace, job, request or approval. */
export interface HomeItem {
  id: string
  title: string
  subtitle: string
  status: string
  /** `success` | `warning` | `danger` | `info` | `governance` | `neutral`. */
  tone: string
  /** The page that opens it. */
  view: string
  /** Opens this workspace's page instead of `view`. */
  workspaceId: string | null
  /** 0–100 for a running job. */
  progress: number | null
}

/**
 * One licensed module's part of Home. A KPI key that is absent isn't shown
 * (not licensed or not authorised); `null` means the source couldn't be read.
 */
export interface HomeSection {
  module: ModuleId
  kpis: Record<string, number | null>
  items: HomeItem[]
  /** Why some of this module's data isn't available (a Microsoft API or licence limit). */
  note: string | null
}

export interface LicensedService {
  id: ModuleId
  label: string
  role: 'user' | 'administrator'
}

export interface PersonalHome {
  services: LicensedService[]
  sections: HomeSection[]
  /** Requests waiting for this person's decision, across their modules. */
  approvals: HomeItem[]
}

/** The signed-in person's Home, built by the server from their licensed modules only. */
export const getPersonalHome = (signal?: AbortSignal) => request<PersonalHome>(v1('/me/home'), { signal })
