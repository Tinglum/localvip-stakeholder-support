'use client'

import * as React from 'react'
import Link from 'next/link'
import { Loader2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'

type Referrer = { userId: number; name: string; email: string | null; referralCode: string | null }
type Candidate = { userId: number | string; accountId: number | string; name: string; email: string | null; type: string; referralCode: string | null }

/**
 * "Referred by" (#285): who is credited as this cause's parent in the network,
 * shown in the top row and editable by admins.
 */
export function CauseReferrerCard({
  causeId,
  referralCode,
  canEdit,
}: {
  causeId: number | string | null
  referralCode: string | null
  canEdit: boolean
}) {
  const [loading, setLoading] = React.useState(true)
  const [referrer, setReferrer] = React.useState<Referrer | null>(null)
  const [hasUser, setHasUser] = React.useState(true)
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')
  const [results, setResults] = React.useState<Candidate[]>([])
  const [searching, setSearching] = React.useState(false)
  const [picked, setPicked] = React.useState<Candidate | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Never name a query parameter `code`: the middleware treats ?code= as an
  // OAuth callback, and the failed callback signs the user out.
  const base = causeId ? `/api/dashboard/causes/${encodeURIComponent(String(causeId))}/referrer` : null

  React.useEffect(() => {
    if (!base || !referralCode) { setLoading(false); setHasUser(false); return }
    let cancelled = false
    setLoading(true)
    void fetch(`${base}?referralCode=${encodeURIComponent(referralCode)}`, { cache: 'no-store' })
      .then((r) => r.json().catch(() => null))
      .then((json) => {
        if (cancelled) return
        setHasUser(Boolean(json?.causeUserId))
        setReferrer(json?.referrer ?? null)
      })
      .catch(() => { if (!cancelled) setHasUser(false) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [base, referralCode])

  React.useEffect(() => {
    if (!open || picked || search.trim().length < 2) { setResults([]); return }
    const controller = new AbortController()
    setSearching(true)
    const handle = window.setTimeout(async () => {
      try {
        const q = new URLSearchParams({ type: 'all', search: search.trim(), page: '1', pageSize: '12' })
        const res = await fetch(`/api/dashboard/nodes?${q}`, { cache: 'no-store', signal: controller.signal })
        const json = await res.json().catch(() => null)
        if (!controller.signal.aborted) setResults(Array.isArray(json?.items) ? json.items : [])
      } catch {
        if (!controller.signal.aborted) setResults([])
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 250)
    return () => { controller.abort(); window.clearTimeout(handle) }
  }, [open, search, picked])

  const save = async () => {
    if (!base || !picked) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: referralCode, referrerUserId: Number(picked.userId) }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'The referrer could not be changed.')
      setReferrer(json?.referrer ?? null)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The referrer could not be changed.')
    } finally {
      setSaving(false)
    }
  }

  const editable = canEdit && hasUser
  return (
    <>
      <Card
        className={editable ? 'group cursor-pointer hover:shadow-card-hover transition-shadow' : undefined}
        onClick={editable ? () => { setPicked(null); setSearch(''); setError(null); setOpen(true) } : undefined}
      >
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-[0.16em] text-surface-500">Referred by</p>
            {editable && <Pencil className="h-3 w-3 text-surface-300 group-hover:text-brand-500 transition-colors" />}
          </div>
          <p className="mt-1 text-sm font-semibold text-surface-900 truncate">
            {loading ? 'Loading...' : !hasUser ? 'No login user' : referrer ? (
              <Link
                href={`/crm/contacts/${referrer.userId}`}
                className="hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {referrer.name || referrer.email || `User ${referrer.userId}`}
              </Link>
            ) : 'Nobody yet'}
          </p>
          {referrer?.email && <p className="truncate text-xs text-surface-500">{referrer.email}</p>}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Who referred this cause?</DialogTitle>
            <DialogDescription>
              The person, business or cause credited as this cause&apos;s parent in the network.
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
                <Input
                  autoFocus
                  placeholder="Search name, email or referral code..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {searching && <p className="flex items-center gap-2 text-xs text-surface-500"><Loader2 className="h-3 w-3 animate-spin" />Searching...</p>}
                <div className="max-h-64 overflow-y-auto">
                  {results
                    .filter((r) => String(r.accountId) !== String(causeId))
                    .map((r) => (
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
