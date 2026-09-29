'use client'
// Polaris Classic: the origin/master version of components/operations/exception-groups-card.tsx, kept for the Classic theme.

import { useSectionData } from '@/hooks/use-section-data'
import { listExceptionGroups } from '@/lib/api/client'
import type { ExceptionGroup } from '@/lib/api/types'
import { ToneBadge } from '@/components/classic/shared/status'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

/**
 * Exception groups: Entra security groups migrations created to express a
 * Deny at a SharePoint destination (design doc §8.7).
 *
 * Their membership is a snapshot. A daily check compares each with its base
 * group now; certifiers fix drift by hand in recertification. Polaris never
 * changes membership itself, so this shows what to do, not a button that
 * does it.
 */

const identity = <T,>(x: T) => x

function Drift({ group }: { group: ExceptionGroup }) {
  if (!group.driftCheckedAt) return <ToneBadge tone="neutral">Not checked yet</ToneBadge>
  if (group.shouldRemove.length > 0) {
    return <ToneBadge tone="danger">{group.shouldRemove.length} to remove</ToneBadge>
  }
  if (group.missing.length > 0) return <ToneBadge tone="warning">{group.missing.length} missing</ToneBadge>
  return <ToneBadge tone="success">In sync</ToneBadge>
}

export function ExceptionGroupsCard() {
  const { items, loading } = useSectionData(listExceptionGroups, identity, undefined)
  if (!loading && items.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Exception groups</CardTitle>
        <CardDescription>
          Created by migration to leave denied people out of a group&apos;s access. Membership is a
          snapshot: people to remove have left the base group or been denied since, and certifiers
          remove them by hand.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Group</TableHead>
              <TableHead className="hidden md:table-cell">Based on</TableHead>
              <TableHead>Members</TableHead>
              <TableHead className="pr-4">Drift</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((g) => (
              <TableRow key={g.key} data-testid="exception-group-row">
                <TableCell className="pl-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-foreground">{g.displayName}</span>
                    <span className="font-mono text-xs text-muted-foreground">{g.mailNickname}</span>
                  </div>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                  {g.baseDisplay ?? g.baseGroup} · {g.excluded.length} left out
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{g.memberCount}</TableCell>
                <TableCell className="pr-4">
                  <Drift group={g} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
