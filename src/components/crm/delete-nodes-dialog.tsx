'use client'

import * as React from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'

export type DeletableNode = { userId: number | string; accountId: number | string; type: string; name: string }

/** What a node's delete means: a customer's login, or a business/cause account. */
export function deletePayload(nodes: DeletableNode[]) {
  const userIds: number[] = []
  const accountIds: number[] = []
  for (const n of nodes) {
    const accountId = Number(n.accountId)
    if ((n.type === 'business' || n.type === 'cause') && accountId > 0) accountIds.push(accountId)
    else if (Number(n.userId) > 0) userIds.push(Number(n.userId))
  }
  return { userIds, accountIds }
}

/**
 * Two-step delete (#303 / #300): the button opens this confirmation, which
 * names what goes and needs a second click. Deletes are soft on the backend
 * (login disabled / account archived), so support can restore them.
 */
export function DeleteNodesDialog({
  nodes,
  open,
  onOpenChange,
  onDeleted,
}: {
  nodes: DeletableNode[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted: () => void
}) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => { if (open) setError(null) }, [open])

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/dashboard/nodes/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(deletePayload(nodes)),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not delete.')
      onOpenChange(false)
      onDeleted()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete.')
    } finally {
      setBusy(false)
    }
  }

  const count = nodes.length
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{count === 1 ? `Delete ${nodes[0]?.name || 'this account'}?` : `Delete ${count} accounts?`}</DialogTitle>
          <DialogDescription>
            Customers can no longer sign in; businesses and causes are removed from the app and the CRM lists.
            Their transactions and history are kept, and LocalVIP support can restore them.
          </DialogDescription>
        </DialogHeader>
        {count > 1 && (
          <ul className="max-h-40 overflow-y-auto rounded-lg border border-surface-200 px-3 py-2 text-sm text-surface-700">
            {nodes.map((n) => <li key={`${n.type}-${n.accountId}-${n.userId}`}>{n.name} <span className="text-xs text-surface-500">({n.type})</span></li>)}
          </ul>
        )}
        {error && <p className="text-sm text-danger-700">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button className="bg-danger-600 text-white hover:bg-danger-700" onClick={() => void confirm()} disabled={busy || count === 0}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Trash2 className="h-4 w-4" /> {count === 1 ? 'Yes, delete' : `Yes, delete ${count}`}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
