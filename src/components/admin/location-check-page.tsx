'use client'

import * as React from 'react'
import { Loader2, MapPin } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

type Row = {
  accountId: number
  name: string
  type: 'business' | 'cause'
  address: string
  active: boolean
  milesOff: number | null
}

const PAGE = 25
const FIX_BATCH = 50

async function post<T>(action: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/dashboard/location-check/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error(json?.error || 'Request failed.')
  return json as T
}

/**
 * #204: find businesses and causes whose map pin does not match their address.
 * Checking changes nothing; only the ticked rows move, after "Fix selected".
 */
export function LocationCheckPage() {
  const [rows, setRows] = React.useState<Row[]>([])
  const [selected, setSelected] = React.useState<Set<number>>(new Set())
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null)
  const [unresolved, setUnresolved] = React.useState(0)
  const [running, setRunning] = React.useState(false)
  const [finished, setFinished] = React.useState(false)
  const [fixing, setFixing] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const run = async () => {
    setRunning(true); setFinished(false); setError(null); setNotice(null)
    setRows([]); setSelected(new Set()); setUnresolved(0); setProgress(null)
    try {
      let skip = 0
      for (;;) {
        const page = await post<{ items: Row[]; total: number; checkedCount: number; unresolved: number }>('check', { skip, take: PAGE })
        skip += page.checkedCount
        setRows((r) => [...r, ...page.items])
        setUnresolved((n) => n + page.unresolved)
        setProgress({ done: skip, total: page.total })
        if (page.checkedCount === 0 || skip >= page.total) break
      }
      setFinished(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check locations.')
    } finally {
      setRunning(false)
    }
  }

  const fix = async () => {
    setFixing(true); setError(null); setNotice(null)
    const ids = Array.from(selected)
    try {
      let count = 0
      for (let i = 0; i < ids.length; i += FIX_BATCH) {
        const done = await post<{ fixedCount: number }>('fix', { accountIds: ids.slice(i, i + FIX_BATCH) })
        count += done.fixedCount
      }
      setRows((r) => r.filter((x) => !selected.has(x.accountId)))
      setSelected(new Set())
      setNotice(`Moved ${count} to the address on file.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update locations.')
    } finally {
      setFixing(false)
    }
  }

  const toggle = (id: number, on: boolean) => setSelected((prev) => {
    const next = new Set(prev)
    if (on) next.add(id); else next.delete(id)
    return next
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Location Check"
        description="Compares where each real business and cause sits on the map with where Google places its address. Checking changes nothing. Only the rows you tick are moved."
        breadcrumb={[{ label: 'Admin', href: '/admin' }, { label: 'Location Check' }]}
        actions={
          <Button onClick={() => void run()} disabled={running || fixing}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
            {running ? 'Checking...' : 'Check all addresses'}
          </Button>
        }
      />

      {progress && (
        <div className="rounded-2xl border border-surface-200 bg-surface-50 px-4 py-3 text-sm text-surface-700">
          Checked {progress.done} of {progress.total}. {rows.length} off by more than a quarter mile or missing.
          {unresolved > 0 ? ` ${unresolved} could not be matched to a street, so they were left out.` : ''}
        </div>
      )}
      {notice && <div className="rounded-md border border-success-200 bg-success-50 p-3 text-sm text-success-700">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {rows.length > 0 && (
        <>
          <div className="flex items-center gap-3">
            <Button variant="outline" disabled={fixing || running} onClick={() => setSelected(new Set(rows.map((r) => r.accountId)))}>Select all</Button>
            <Button disabled={fixing || running || selected.size === 0} onClick={() => void fix()}>
              {fixing ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Fix selected ({selected.size})
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-surface-200 bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-surface-200 bg-surface-50 text-xs uppercase tracking-wide text-surface-500">
                <tr>
                  <th className="w-10 px-3 py-3" />
                  <th className="px-3 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Address on file</th>
                  <th className="px-3 py-3 text-right font-medium">Pin is off by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {[...rows].sort((a, b) => (b.milesOff ?? Infinity) - (a.milesOff ?? Infinity)).map((r) => (
                  <tr key={r.accountId}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox" aria-label={`Select ${r.name}`} className="h-4 w-4 accent-brand-600"
                        checked={selected.has(r.accountId)} onChange={(e) => toggle(r.accountId, e.target.checked)} />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-surface-900">{r.name}</span>{' '}
                      <Badge variant="outline" className="capitalize">{r.type}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-surface-600">{r.address}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.milesOff == null ? 'No pin' : `${r.milesOff} mi`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {finished && rows.length === 0 && !notice && (
        <p className="text-sm text-surface-600">Every address that could be checked matches its pin.</p>
      )}
    </div>
  )
}
