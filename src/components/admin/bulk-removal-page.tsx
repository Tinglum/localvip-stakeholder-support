'use client'

import * as React from 'react'
import Link from 'next/link'
import { Download, Loader2, RotateCcw, Search, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { DeleteNodesDialog, type DeletableNode } from '@/components/crm/delete-nodes-dialog'

type YesNo = '' | 'yes' | 'no'
type Filter = {
  types: string[]
  status: 'active' | 'deleted' | 'all'
  sources: string[]
  createdFrom: string
  createdTo: string
  loggedIn: YesNo
  inactiveSince: string
  purchases: YesNo
  downline: YesNo
  referrer: YesNo
  state: string
  search: string
}
type Row = {
  type: 'customer' | 'business' | 'cause' | 'login'
  accountId: number
  userId: number
  name: string
  email: string | null
  state: string | null
  createdDate: string | null
  createdBy: string | null
  source: string
  lastLoginDate: string | null
  purchases: number
  community: number
  hasReferrer: boolean
  isDeleted: boolean
}

const EMPTY: Filter = {
  types: [], status: 'active', sources: [], createdFrom: '', createdTo: '', loggedIn: '',
  inactiveSince: '', purchases: '', downline: '', referrer: '', state: '', search: '',
}
const TYPES = [
  { v: 'customer', l: 'Customers' }, { v: 'business', l: 'Businesses' }, { v: 'cause', l: 'Causes' },
  { v: 'login', l: 'Other logins (Executive, Platinum...)' },
]
const SOURCES = [
  { v: 'organic', l: 'Signed up themselves', hint: 'Register / Web Signup / Google' },
  { v: 'invited', l: 'Invited by a friend', hint: '"5 friends" invites' },
  { v: 'team', l: 'Added by us', hint: 'Created in the dashboard by a team member' },
  { v: 'imported', l: 'Imported / seed', hint: 'demo2, Script, Init Seed, Demo:…' },
  { v: 'unknown', l: 'Unknown', hint: 'No creator recorded' },
]
const SOURCE_LABEL: Record<string, string> = {
  organic: 'Self sign-up', invited: 'Invited', team: 'Added by us', imported: 'Imported', unknown: 'Unknown',
}
const PAGE_SIZE = 100

function toBody(f: Filter) {
  const blank = (v: string) => (v ? v : null)
  return {
    types: f.types, status: f.status, sources: f.sources,
    createdFrom: blank(f.createdFrom), createdTo: blank(f.createdTo), inactiveSince: blank(f.inactiveSince),
    loggedIn: blank(f.loggedIn), purchases: blank(f.purchases), downline: blank(f.downline),
    referrer: blank(f.referrer), state: blank(f.state.trim()), search: blank(f.search.trim()),
  }
}
const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString() : '—')
const rowKey = (r: Row) => `${r.type}:${r.accountId}:${r.userId}`

async function post<T>(action: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/dashboard/node-removal/${action}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error(json?.error || 'Request failed.')
  return json as T
}

function YesNoSelect({ label, value, onChange, yes = 'Yes', no = 'No' }: {
  label: string; value: YesNo; onChange: (v: YesNo) => void; yes?: string; no?: string
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
      {label}
      <select
        className="h-9 rounded-lg border border-surface-300 bg-white px-2 text-sm text-surface-800"
        value={value}
        onChange={(e) => onChange(e.target.value as YesNo)}
      >
        <option value="">Any</option>
        <option value="yes">{yes}</option>
        <option value="no">{no}</option>
      </select>
    </label>
  )
}

function Chips({ options, value, onChange }: {
  options: { v: string; l: string; hint?: string }[]; value: string[]; onChange: (v: string[]) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.v)
        return (
          <button
            key={o.v}
            type="button"
            title={o.hint}
            onClick={() => onChange(on ? value.filter((x) => x !== o.v) : [...value, o.v])}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-surface-300 bg-white text-surface-600 hover:bg-surface-50'
            }`}
          >
            {o.l}
          </button>
        )
      })}
    </div>
  )
}

export function BulkRemovalPage() {
  const [draft, setDraft] = React.useState<Filter>(EMPTY)
  const [filter, setFilter] = React.useState<Filter>(EMPTY)
  const [page, setPage] = React.useState(1)
  const [rows, setRows] = React.useState<Row[]>([])
  const [total, setTotal] = React.useState(0)
  const [trackingSince, setTrackingSince] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [bulk, setBulk] = React.useState<null | 'delete' | 'restore'>(null)
  const [confirmText, setConfirmText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [bulkError, setBulkError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await post<{ items: Row[]; totalCount: number; loginTrackingSince: string }>('search', {
        filter: toBody(filter), page, pageSize: PAGE_SIZE,
      })
      const items = data.items || []
      setRows(items)
      // Drop ticks for rows that left the list (deleted/restored).
      const keys = new Set(items.map(rowKey))
      setSelected((prev) => new Set(Array.from(prev).filter((k) => keys.has(k))))
      setTotal(data.totalCount || 0)
      setTrackingSince(data.loginTrackingSince || null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the list.')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  React.useEffect(() => { void load() }, [load])
  React.useEffect(() => { setSelected(new Set()) }, [filter, page])

  const set = <K extends keyof Filter>(k: K, v: Filter[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const apply = () => { setNotice(null); setPage(1); setFilter(draft) }
  const reset = () => { setNotice(null); setDraft(EMPTY); setPage(1); setFilter(EMPTY) }

  const selectedRows = rows.filter((r) => selected.has(rowKey(r)))
  const selectedNodes: DeletableNode[] = selectedRows.map((r) => ({
    userId: r.userId, accountId: r.accountId, type: r.type, name: r.name || r.email || 'Unnamed',
  }))
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const viewingDeleted = filter.status === 'deleted'
  const bulkWord = `${bulk === 'restore' ? 'RESTORE' : 'DELETE'} ${total}`

  const restoreSelected = async () => {
    setBusy(true)
    try {
      const userIds = selectedRows.filter((r) => r.type === 'customer' || r.type === 'login').map((r) => r.userId)
      const accountIds = selectedRows.filter((r) => r.type === 'business' || r.type === 'cause').map((r) => r.accountId)
      const done = await post<{ users: number; accounts: number }>('restore', { userIds, accountIds })
      setNotice(`Restored ${done.users + done.accounts}.`)
      void load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore.')
    } finally {
      setBusy(false)
    }
  }

  const runBulk = async () => {
    if (!bulk) return
    setBusy(true)
    setBulkError(null)
    try {
      const done = await post<{ users: number; accounts: number }>('apply', {
        filter: toBody(filter), action: bulk, expectedCount: total,
      })
      setNotice(`${bulk === 'restore' ? 'Restored' : 'Deleted'} ${done.users + done.accounts}.`)
      setBulk(null)
      setPage(1)
      void load()
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Could not apply that.')
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = () => {
    const head = ['type', 'name', 'email', 'state', 'created', 'createdBy', 'source', 'lastLogin', 'purchases', 'community', 'referred', 'deleted', 'userId', 'accountId']
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = rows.map((r) => [r.type, r.name, r.email, r.state, r.createdDate, r.createdBy, r.source, r.lastLoginDate,
      r.purchases, r.community, r.hasReferrer, r.isDeleted, r.userId, r.accountId].map(esc).join(','))
    const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `localvip-removal-page${page}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bulk Removal"
        description="Find test, seed and inactive customers, businesses and causes, then delete them in bulk. Deletes are soft: logins are disabled and businesses/causes archived, so anything can be restored from the Deleted view."
        breadcrumb={[{ label: 'Admin', href: '/admin' }, { label: 'Bulk Removal' }]}
      />

      <div className="space-y-4 rounded-2xl border border-surface-200 bg-white p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-surface-600">Type</p>
            <Chips options={TYPES} value={draft.types} onChange={(v) => set('types', v)} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-surface-600">How they were added</p>
            <Chips options={SOURCES} value={draft.sources} onChange={(v) => set('sources', v)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
            Created from
            <Input type="date" value={draft.createdFrom} onChange={(e) => set('createdFrom', e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
            Created to
            <Input type="date" value={draft.createdTo} onChange={(e) => set('createdTo', e.target.value)} />
          </label>
          <YesNoSelect label="Has logged in" value={draft.loggedIn} onChange={(v) => set('loggedIn', v)} />
          <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
            No login since
            <Input type="date" value={draft.inactiveSince} onChange={(e) => set('inactiveSince', e.target.value)} />
          </label>
          <YesNoSelect label="Has purchases / sales" value={draft.purchases} onChange={(v) => set('purchases', v)} />
          <YesNoSelect label="Has a downline" value={draft.downline} onChange={(v) => set('downline', v)} />
          <YesNoSelect label="Was referred" value={draft.referrer} onChange={(v) => set('referrer', v)} />
          <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
            State
            <Input placeholder="e.g. TX" value={draft.state} onChange={(e) => set('state', e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-surface-600">
            Status
            <select
              className="h-9 rounded-lg border border-surface-300 bg-white px-2 text-sm text-surface-800"
              value={draft.status}
              onChange={(e) => set('status', e.target.value as Filter['status'])}
            >
              <option value="active">Active</option>
              <option value="deleted">Deleted</option>
              <option value="all">All</option>
            </select>
          </label>
          <label className="col-span-2 flex flex-col gap-1 text-xs font-medium text-surface-600 md:col-span-3">
            Search name, email or created-by
            <Input
              value={draft.search}
              onChange={(e) => set('search', e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') apply() }}
              placeholder="e.g. yopmail, demo2, Daniel"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={apply}><Search className="h-4 w-4" /> Apply filters</Button>
          <Button variant="outline" onClick={reset}>Reset</Button>
          {trackingSince && (
            <p className="text-xs text-surface-500">
              Login tracking started {new Date(trackingSince).toLocaleDateString()}. Earlier sign-ins only show when the person
              registered an app device or used a set-password link, so &quot;never logged in&quot; is not proof for older accounts.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-surface-200 bg-surface-50 px-4 py-3 text-sm">
        <span className="font-semibold text-surface-900">{loading ? 'Loading…' : `${total.toLocaleString()} match`}</span>
        {selected.size > 0 && <span className="text-surface-600">{selected.size} selected</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          {!viewingDeleted && selected.size > 0 && (
            <Button size="sm" variant="outline" className="border-danger-200 text-danger-700 hover:bg-danger-50" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" /> Delete selected
            </Button>
          )}
          {selected.size > 0 && selectedRows.some((r) => r.isDeleted) && (
            <Button size="sm" variant="outline" onClick={() => void restoreSelected()} disabled={busy}>
              <RotateCcw className="h-4 w-4" /> Restore selected
            </Button>
          )}
          {filter.status === 'active' && total > 0 && (
            <Button size="sm" className="bg-danger-600 text-white hover:bg-danger-700" onClick={() => { setConfirmText(''); setBulkError(null); setBulk('delete') }}>
              <Trash2 className="h-4 w-4" /> Delete all {total.toLocaleString()} matching
            </Button>
          )}
          {viewingDeleted && total > 0 && (
            <Button size="sm" variant="outline" onClick={() => { setConfirmText(''); setBulkError(null); setBulk('restore') }}>
              <RotateCcw className="h-4 w-4" /> Restore all {total.toLocaleString()} matching
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-4 w-4" /> Export page (CSV)
          </Button>
        </div>
      </div>

      {notice && <div className="rounded-md border border-success-200 bg-success-50 p-3 text-sm text-success-700">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-2xl border border-surface-200 bg-white">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-surface-200 bg-surface-50 text-xs uppercase tracking-wide text-surface-500">
            <tr>
              <th className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  className="h-4 w-4 accent-brand-600"
                  checked={rows.length > 0 && rows.every((r) => selected.has(rowKey(r)))}
                  onChange={(e) => setSelected(e.target.checked ? new Set(rows.map(rowKey)) : new Set())}
                />
              </th>
              <th className="px-3 py-3 font-medium">Name</th>
              <th className="px-3 py-3 font-medium">Added</th>
              <th className="px-3 py-3 font-medium">Last login</th>
              <th className="px-3 py-3 text-right font-medium">Purchases</th>
              <th className="px-3 py-3 text-right font-medium">Downline</th>
              <th className="px-3 py-3 font-medium">Referred</th>
              <th className="px-3 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-surface-500"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-surface-500">Nothing matches these filters.</td></tr>
            ) : rows.map((r) => (
              <tr key={rowKey(r)} className="hover:bg-surface-50">
                <td className="px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.name}`}
                    className="h-4 w-4 accent-brand-600"
                    checked={selected.has(rowKey(r))}
                    onChange={(e) => setSelected((prev) => {
                      const next = new Set(prev)
                      if (e.target.checked) next.add(rowKey(r)); else next.delete(rowKey(r))
                      return next
                    })}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    {r.userId > 0 ? (
                      <Link href={`/crm/contacts/${r.userId}`} className="font-medium text-surface-900 hover:text-brand-700">{r.name || 'Unnamed'}</Link>
                    ) : (
                      <span className="font-medium text-surface-900">{r.name || 'Unnamed'}</span>
                    )}
                    <Badge variant="outline" className="capitalize">{r.type}</Badge>
                  </div>
                  <div className="text-xs text-surface-500">{r.email || 'No email'}{r.state ? ` · ${r.state}` : ''}</div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="text-surface-800">{fmt(r.createdDate)}</div>
                  <div className="text-xs text-surface-500" title={r.createdBy || ''}>
                    {SOURCE_LABEL[r.source] || r.source}{r.createdBy ? ` · ${r.createdBy}` : ''}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-surface-700">{r.lastLoginDate ? fmt(r.lastLoginDate) : <span className="text-surface-400">Never seen</span>}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.purchases}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.community}</td>
                <td className="px-3 py-2.5">{r.hasReferrer ? 'Yes' : 'No'}</td>
                <td className="px-3 py-2.5">
                  {r.isDeleted ? <Badge variant="danger">Deleted</Badge> : <Badge variant="success">Active</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-surface-600">Page {page} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}

      <DeleteNodesDialog
        nodes={selectedNodes}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => { setNotice(`Deleted ${selectedNodes.length}.`); setSelected(new Set()); void load() }}
      />

      <Dialog open={bulk !== null} onOpenChange={(o) => { if (!busy && !o) setBulk(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{bulk === 'restore' ? 'Restore' : 'Delete'} all {total.toLocaleString()} matching?</DialogTitle>
            <DialogDescription>
              {bulk === 'restore'
                ? 'Every deleted row these filters match is restored: logins work again and businesses/causes come back (active).'
                : 'Every active row these filters match is deleted, not just this page: customers can no longer sign in and businesses/causes leave the app and CRM. History is kept and it can be restored from the Deleted view.'}
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-1.5 text-sm text-surface-700">
            <span>Type <strong>{bulkWord}</strong> to confirm</span>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoFocus />
          </label>
          {bulkError && <p className="text-sm text-danger-700">{bulkError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulk(null)} disabled={busy}>Cancel</Button>
            <Button
              className={bulk === 'restore' ? '' : 'bg-danger-600 text-white hover:bg-danger-700'}
              disabled={busy || confirmText.trim() !== bulkWord}
              onClick={() => void runBulk()}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : bulk === 'restore' ? `Restore ${total}` : `Delete ${total}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
