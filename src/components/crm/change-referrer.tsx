'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'

type Candidate = { userId: number | string; name: string; email: string | null; type: string }

/**
 * "Change referrer" on the CRM person page (#301). Search any customer,
 * business or cause; saving reloads the page so placement and counts refresh.
 */
export function ChangeReferrer({ userId }: { userId: number | string }) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')
  const [results, setResults] = React.useState<Candidate[]>([])
  const [searching, setSearching] = React.useState(false)
  const [picked, setPicked] = React.useState<Candidate | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!open || picked || search.trim().length < 2) { setResults([]); return }
    const controller = new AbortController()
    setSearching(true)
    const handle = window.setTimeout(async () => {
      try {
        const q = new URLSearchParams({ type: 'all', search: search.trim(), page: '1', pageSize: '12' })
        const res = await fetch(`/api/dashboard/nodes?${q}`, { cache: 'no-store', signal: controller.signal })
        const json = await res.json().catch(() => null)
        if (!controller.signal.aborted) {
          setResults((Array.isArray(json?.items) ? json.items : []).filter((r: Candidate) => String(r.userId) !== String(userId)))
        }
      } catch {
        if (!controller.signal.aborted) setResults([])
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 250)
    return () => { controller.abort(); window.clearTimeout(handle) }
  }, [open, search, picked, userId])

  const save = async () => {
    if (!picked) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/dashboard/users/${encodeURIComponent(String(userId))}/referrer`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ referrerUserId: Number(picked.userId) }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'The referrer could not be changed.')
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The referrer could not be changed.')
      setSaving(false)
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setPicked(null); setSearch(''); setError(null); setOpen(true) }}>
        Change referrer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change who referred this person</DialogTitle>
            <DialogDescription>
              The customer, business or cause credited as their referrer. Only this one link moves; the change is logged.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {picked ? (
              <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
                <span><strong>{picked.name}</strong> · {picked.type}{picked.email ? ` · ${picked.email}` : ''}</span>
                <button type="button" className="text-xs font-medium text-brand-700" onClick={() => setPicked(null)}>Change</button>
              </div>
            ) : (
              <>
                <Input autoFocus placeholder="Search name, email or referral code..." value={search} onChange={(e) => setSearch(e.target.value)} />
                {searching && <p className="flex items-center gap-2 text-xs text-surface-500"><Loader2 className="h-3 w-3 animate-spin" />Searching...</p>}
                <div className="max-h-64 overflow-y-auto">
                  {results.map((r) => (
                    <button
                      key={`${r.type}-${r.userId}`}
                      type="button"
                      className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface-50"
                      onClick={() => setPicked(r)}
                    >
                      <span className="font-medium text-surface-900">{r.name}</span>
                      <span className="ml-2 text-xs text-surface-500">{r.type}{r.email ? ` · ${r.email}` : ''}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {error && <p className="text-sm text-danger-700">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={!picked || saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save referrer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
