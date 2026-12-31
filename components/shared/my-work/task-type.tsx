/**
 * The type a task belongs to (Workspace, Migration, Environment) and the header My Tasks shows above
 * each type's items, with the same mark the navigation uses for that service.
 */

import type { WorkItem } from '@/lib/api/my-work'
import { BrandImage, type BrandArt } from '@/components/shared/brand-image'

export type TaskType = WorkItem['module']

/** Every type, in the order My Tasks shows them. */
export const TASK_TYPES: readonly TaskType[] = ['workspace', 'migration', 'environments']

export const taskTypeName: Record<TaskType, string> = {
  workspace: 'Workspace',
  migration: 'Migration',
  environments: 'Environment',
}

const TASK_TYPE_ART: Record<TaskType, BrandArt> = {
  workspace: 'sharepoint-365',
  migration: 'migration',
  environments: 'power-platform',
}

export function TaskTypeHeader({ type, count }: { type: TaskType; count?: number }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold text-foreground" data-testid={`task-type-${type}`}>
      <BrandImage name={TASK_TYPE_ART[type]} size={20} className="size-5" />
      {taskTypeName[type]}
      {count !== undefined && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
    </h2>
  )
}
