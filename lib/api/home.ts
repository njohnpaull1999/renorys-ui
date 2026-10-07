/** Compact Home KPIs for the signed-in user (`GET /home/kpis`). */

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
