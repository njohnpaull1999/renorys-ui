import { cn } from '@/lib/utils'
import { Panel } from '@/components/shared/panel'

/**
 * Storage overview, in the place the Home design gives it. The governance
 * service has no storage endpoint yet, so the panel keeps its structure
 * (total, the active / archived / other split, the segmented bar) and says
 * plainly that nothing is reported. No figure is ever shown that the service
 * didn't provide.
 */
const segments = [
  { id: 'active', label: 'Active', dot: 'bg-primary' },
  { id: 'archived', label: 'Archived', dot: 'bg-teal' },
  { id: 'other', label: 'Other', dot: 'bg-muted-foreground/50' },
] as const

export function StorageOverview() {
  return (
    <Panel title="Storage overview" testId="storage-overview">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">Total storage (SharePoint)</span>
          <span className="text-[13px] font-medium text-muted-foreground" title="Storage reporting isn&apos;t connected to the governance service yet.">
            Not reported yet
          </span>
        </div>
        <div
          className="h-2 w-full rounded-full bg-muted"
          role="img"
          aria-label="Storage breakdown not reported"
        />
        <ul className="flex flex-col gap-1.5">
          {segments.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-[13px]">
              <span className={cn('size-2 shrink-0 rounded-full', s.dot)} aria-hidden />
              <span className="flex-1 text-foreground/85">{s.label}</span>
              <span className="tabular-nums text-muted-foreground">—</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}
