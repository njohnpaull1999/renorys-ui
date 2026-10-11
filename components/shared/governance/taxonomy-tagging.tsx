'use client'

/** Tag a workspace with terms from each term set (spec 16). Owners only — the service enforces it. */

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Panel } from '@/components/shared/panel'
import { ApiError, isApiConfigured, listMyWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace } from '@/lib/api/types'
import { getWorkspaceTags, setWorkspaceTags, type TagMap, type TermSet } from '@/lib/api/taxonomy'

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

const OWNER_ROLES = new Set(['Owner', 'Secondary Owner'])

function message(e: unknown) {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.'
}

export function TagWorkspacePanel({ termSets, onSaved }: { termSets: TermSet[]; onSaved: () => void }) {
  const [workspaces, setWorkspaces] = useState<ApiWorkspace[] | null>(null)
  const [workspaceId, setWorkspaceId] = useState('')
  const [tags, setTags] = useState<TagMap | null>(null)
  const [updated, setUpdated] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedNote, setSavedNote] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    listMyWorkspaces(ctrl.signal)
      .then((ws) => setWorkspaces(ws.filter((w) => w.status !== 'Deleted')))
      .catch((e) => !ctrl.signal.aborted && setError(message(e)))
    return () => ctrl.abort()
  }, [])

  useEffect(() => {
    setTags(null)
    setSavedNote(null)
    if (!workspaceId) return
    const ctrl = new AbortController()
    getWorkspaceTags(workspaceId, ctrl.signal)
      .then((t) => {
        setTags(t.tags)
        setUpdated(t.updatedAt ? `Last tagged by ${t.updatedBy} on ${new Date(t.updatedAt).toLocaleString()}` : null)
      })
      .catch((e) => !ctrl.signal.aborted && setError(message(e)))
    return () => ctrl.abort()
  }, [workspaceId])

  const selected = workspaces?.find((w) => w.id === workspaceId)
  const canTag = selected ? OWNER_ROLES.has(selected.role) : false

  const setSet = (setId: string, ids: string[]) => setTags((t) => ({ ...(t ?? {}), [setId]: ids }))

  const save = async () => {
    if (!tags) return
    setSaving(true)
    setError(null)
    try {
      const saved = await setWorkspaceTags(workspaceId, tags)
      setTags(saved.tags)
      setSavedNote('Tags saved.')
      onSaved()
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel title="Tag a workspace" description="Choose terms from each set. Only a workspace's owners can change its tags.">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Workspace</span>
          <select
            className={selectClass}
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
            disabled={!workspaces}
            data-testid="taxonomy-workspace"
          >
            <option value="">{workspaces ? 'Choose one of your workspaces…' : 'Loading…'}</option>
            {workspaces?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.displayName} ({w.role})
              </option>
            ))}
          </select>
          {selected && !canTag && (
            <span className="text-xs text-muted-foreground">
              You&apos;re a {selected.role.toLowerCase()} of this workspace — you can see its tags, but only owners can
              change them.
            </span>
          )}
          {updated && <span className="text-xs text-muted-foreground">{updated}</span>}
        </label>

        {workspaceId && !tags && !error && <Skeleton className="h-40 w-full" />}

        {workspaceId && tags && (
          <div className="grid gap-4 md:grid-cols-2">
            {termSets.map((ts) => {
              const current = tags[ts.id] ?? []
              const options = ts.terms.filter((t) => !t.deprecated || current.includes(t.id))
              return (
                <fieldset key={ts.id} className="flex min-w-0 flex-col gap-1.5 text-sm" disabled={!canTag}>
                  <legend className="mb-1.5 font-medium">{ts.name}</legend>
                  {ts.multiValue ? (
                    <div className="flex max-h-44 flex-col gap-1.5 overflow-auto rounded-lg border border-border/70 p-2">
                      {options.length === 0 && <span className="text-xs text-muted-foreground">No terms yet.</span>}
                      {options.map((t) => (
                        <label key={t.id} className="flex items-center gap-2">
                          <Checkbox
                            checked={current.includes(t.id)}
                            disabled={!canTag}
                            onCheckedChange={(v) =>
                              setSet(ts.id, v ? [...current, t.id] : current.filter((id) => id !== t.id))
                            }
                          />
                          <span className={t.deprecated ? 'text-muted-foreground line-through' : undefined}>{t.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <select
                      className={selectClass}
                      value={current[0] ?? ''}
                      disabled={!canTag}
                      onChange={(e) => setSet(ts.id, e.target.value ? [e.target.value] : [])}
                    >
                      <option value="">Not set</option>
                      {options.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                          {t.deprecated ? ' (deprecated)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </fieldset>
              )
            })}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {workspaceId && tags && (
          <div className="flex items-center gap-3">
            <Tooltip>
              <TooltipTrigger render={<Button onClick={save} disabled={!canTag || saving} />}>
                <Save /> {saving ? 'Saving…' : 'Save tags'}
              </TooltipTrigger>
              <TooltipContent>Saves the workspace&apos;s tags in RENORYS. The change is audited.</TooltipContent>
            </Tooltip>
            {savedNote && <span className="text-sm text-muted-foreground">{savedNote}</span>}
          </div>
        )}
      </div>
    </Panel>
  )
}
