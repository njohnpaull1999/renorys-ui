'use client'

/**
 * RENORYS Administration → Users & Access (both themes): the people who have a
 * RENORYS role, what each can use, who administers RENORYS, and groups with
 * service access. "Add user or group" searches the directory and opens the
 * access panel; nothing is assigned until the panel is saved.
 */

import { useEffect, useState } from 'react'
import { Download, Search, ShieldCheck, UserPlus } from 'lucide-react'

import {
  SERVICE_ORDER,
  downloadCsv,
  listAccessGroups,
  listAccessUsers,
  searchDirectory,
  type AccessUserRow,
  type DirectoryHit,
  type UsersPage,
} from '@/lib/api/administration'
import { isServiceAdmin, useEntitlements } from '@/hooks/use-entitlements'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  ActionError,
  EmptyNote,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  errorText,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { Select, Table, td } from '@/components/shared/governance/identity-parts'
import { Initials, SERVICE_SHORT, STATUS_TEXT, ServiceArt } from '@/components/shared/administration/common'
import { UserAccessPanel } from '@/components/shared/administration/user-access-panel'

const PAGE = 25

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function Counter({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="flex min-w-[9rem] flex-1 flex-col rounded-lg border border-border/70 bg-card px-4 py-3 shadow-xs">
      <span className="text-2xl font-semibold tabular-nums text-foreground">{value ?? '—'}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function ServiceCells({ row }: { row: AccessUserRow }) {
  const on = SERVICE_ORDER.filter((sid) => row.services[sid]?.assigned)
  if (on.length === 0) return <span className="text-xs text-muted-foreground">None</span>
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {on.map((sid) => {
        const c = row.services[sid]
        const note = c.availability === 'disabled' ? ' (disabled for organisation)'
          : c.availability === 'not-licensed' ? ' (not included in subscription)'
          : c.direct ? '' : ` (through ${c.inheritedFrom.join(', ')})`
        return (
          <span key={sid} title={`${SERVICE_SHORT[sid]}${note}`} className={c.effective ? '' : 'opacity-40'}>
            <ServiceArt id={sid} size={20} />
            <span className="sr-only">{SERVICE_SHORT[sid]}{note}</span>
          </span>
        )
      })}
    </span>
  )
}

export function UsersAccessPage(_: { navigate: Navigate }) {
  const [q, setQ] = useState('')
  const [service, setService] = useState('')
  const [view, setView] = useState('')
  const [offset, setOffset] = useState(0)
  const [tick, setTick] = useState(0)
  const [page, setPage] = useState<UsersPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<{ kind: 'user' | 'group'; id: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const query = useDebounced(q)

  useEffect(() => setOffset(0), [query, service, view])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    listAccessUsers({ q: query, service, view, offset, limit: PAGE }, controller.signal)
      .then((p) => {
        setPage(p)
        setError(null)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load users.")))
      .finally(() => !controller.signal.aborted && setLoading(false))
    return () => controller.abort()
  }, [query, service, view, offset, tick])

  const groups = useLoad((signal) => listAccessGroups(signal))
  const reload = () => {
    setTick((t) => t + 1)
    groups.reload()
  }
  const s = page?.summary
  // Read-only for Identity viewers; the API refuses changes from anyone who isn't a Service Administrator.
  const canManage = isServiceAdmin(useEntitlements())

  async function exportCsv() {
    setExportError(null)
    try {
      await downloadCsv('/users/export', { q: query, service, view })
    } catch (e) {
      setExportError(errorText(e, "Couldn't export users."))
    }
  }

  return (
    <GovernancePage
      title="Users & Access"
      description="Who can use each RENORYS service, and who administers RENORYS. Access is given by service; specialist roles stay under Advanced."
      actions={
        <>
          <Button variant="outline" size="sm" onClick={exportCsv} data-testid="export-users">
            <Download className="size-4" aria-hidden /> Export
          </Button>
          <RefreshButton onClick={reload} loading={loading} />
          <Button size="sm" onClick={() => setAdding(true)} data-testid="add-user-or-group">
            <UserPlus className="size-4" aria-hidden /> Add user or group
          </Button>
        </>
      }
      error={error}
      testId="users-access"
    >
      <div className="flex flex-wrap gap-3">
        <Counter label="People with a RENORYS role" value={s?.users} />
        <Counter label="Active users" value={s?.active} />
        <Counter label="Service Administrators" value={s?.serviceAdmins} />
        <Counter label="Access through groups" value={s?.inherited} />
      </div>
      <ActionError message={exportError} />

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
        </TabsList>
        <TabsContent value="users" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or department"
                     aria-label="Search users" className="h-8 pl-8" data-testid="users-search" />
            </div>
            <Select value={service} onChange={setService} label="Service">
              <option value="">All services</option>
              {SERVICE_ORDER.map((sid) => <option key={sid} value={sid}>{SERVICE_SHORT[sid]}</option>)}
            </Select>
            <Select value={view} onChange={setView} label="Show">
              <option value="">Everyone</option>
              <option value="admins">Service Administrators</option>
              <option value="inherited">Access through groups</option>
              <option value="no-access">No service access</option>
            </Select>
          </div>
          <section className="rounded-lg border border-border/70 bg-card shadow-xs" aria-label="Users">
            {loading && !page && <div className="p-4"><LoadingRows rows={6} /></div>}
            {page && page.items.length === 0 && <div className="p-4"><EmptyNote>No one matches.</EmptyNote></div>}
            {page && page.items.length > 0 && (
              <Table head={['Name', 'Department', 'Services', 'Status', '']} min={720}>
                {page.items.map((r) => {
                  const st = STATUS_TEXT[r.status] ?? STATUS_TEXT['no-access']
                  return (
                    <tr key={r.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpen({ kind: 'user', id: r.id })}
                        data-testid={`user-row-${r.upn ?? r.id}`}>
                      <td className={td}>
                        <span className="flex items-center gap-2.5">
                          <Initials name={r.name} className="size-8 text-xs" />
                          <span className="flex min-w-0 flex-col">
                            <button type="button" className="truncate text-left font-medium hover:underline"
                                    onClick={(e) => { e.stopPropagation(); setOpen({ kind: 'user', id: r.id }) }}>
                              {r.name}
                            </button>
                            <span className="truncate text-xs text-muted-foreground">{r.upn}</span>
                          </span>
                        </span>
                      </td>
                      <td className={td}>{r.department ?? '—'}</td>
                      <td className={td}><ServiceCells row={r} /></td>
                      <td className={td}><ToneBadge tone={st.tone}>{st.text}</ToneBadge></td>
                      <td className={td}>
                        <span className="flex flex-col gap-0.5">
                          {r.serviceAdmin && (
                            <span className="inline-flex items-center gap-1 text-xs text-governance">
                              <ShieldCheck className="size-3.5" aria-hidden /> Service Administrator
                            </span>
                          )}
                          {r.deploymentAdmin && (
                            <span
                              className="inline-flex items-center gap-1 text-xs text-governance"
                              title="Named in the deployment (GOVERNANCE_ADMINS): every permission in every licensed service, without a role assignment. Not changed on this page."
                              data-testid="deployment-admin"
                            >
                              <ShieldCheck className="size-3.5" aria-hidden /> Platform Administrator (deployment)
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </Table>
            )}
            {page && page.total > PAGE && (
              <div className="flex items-center justify-between border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
                <span>{offset + 1}–{Math.min(offset + PAGE, page.total)} of {page.total}</span>
                <span className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={page.nextOffset === null} onClick={() => setOffset(page.nextOffset ?? offset)}>Next</Button>
                </span>
              </div>
            )}
          </section>
        </TabsContent>
        <TabsContent value="groups" className="flex flex-col gap-3">
          <section className="rounded-lg border border-border/70 bg-card shadow-xs" aria-label="Groups">
            {groups.loading && !groups.data && <div className="p-4"><LoadingRows rows={4} /></div>}
            <ActionError message={groups.error} />
            {groups.data && groups.data.items.length === 0 && (
              <div className="p-4"><EmptyNote>No group has service access. Use Add user or group to give a group access.</EmptyNote></div>
            )}
            {groups.data && groups.data.items.length > 0 && (
              <Table head={['Group', 'Members', 'Services']} min={560}>
                {groups.data.items.map((g) => (
                  <tr key={g.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpen({ kind: 'group', id: g.id })}>
                    <td className={td}><span className="font-medium">{g.name}</span></td>
                    <td className={td}>{g.members ?? '—'}</td>
                    <td className={td}>
                      <span className="flex flex-wrap gap-1.5">
                        {SERVICE_ORDER.filter((sid) => g.services[sid]?.length).map((sid) => (
                          <span key={sid} title={SERVICE_SHORT[sid]}><ServiceArt id={sid} size={20} /><span className="sr-only">{SERVICE_SHORT[sid]}</span></span>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
        </TabsContent>
      </Tabs>

      {adding && <AddDialog onClose={() => setAdding(false)} onPick={(h) => { setAdding(false); setOpen({ kind: h.type, id: h.id }) }} />}
      {open && (
        <UserAccessPanel kind={open.kind} id={open.id} canManage={canManage} onClose={() => setOpen(null)} onSaved={reload} />
      )}
    </GovernancePage>
  )
}

function AddDialog({ onClose, onPick }: { onClose: () => void; onPick: (hit: DirectoryHit) => void }) {
  const [q, setQ] = useState('')
  const query = useDebounced(q)
  const [hits, setHits] = useState<DirectoryHit[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (query.trim().length < 2) {
      setHits(null)
      return
    }
    const controller = new AbortController()
    searchDirectory(query.trim(), controller.signal)
      .then((r) => {
        setHits(r.items)
        setError(null)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't search the directory.")))
    return () => controller.abort()
  }, [query])
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="add-user-dialog">
        <DialogHeader>
          <DialogTitle>Add user or group</DialogTitle>
          <DialogDescription>
            Search your organisation&apos;s directory. Nothing is assigned until you choose services and save.
          </DialogDescription>
        </DialogHeader>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email"
               aria-label="Search the directory" data-testid="directory-search" />
        <ActionError message={error} />
        <ul className="flex max-h-72 flex-col divide-y divide-border/70 overflow-y-auto">
          {hits?.map((h) => (
            <li key={`${h.type}:${h.id}`}>
              <button type="button" onClick={() => onPick(h)} className="flex w-full items-center gap-2.5 px-1 py-2 text-left hover:bg-muted/50"
                      data-testid={`directory-hit-${h.id}`}>
                <Initials name={h.name} className="size-8 text-xs" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{h.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {h.type === 'group' ? 'Group' : h.detail}{h.guest ? ' · Guest' : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {hits && hits.length === 0 && <li className="py-2 text-sm text-muted-foreground">No matches.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
