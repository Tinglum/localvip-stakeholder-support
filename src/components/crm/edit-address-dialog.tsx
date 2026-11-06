'use client'

import * as React from 'react'
import { Loader2, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AddressFields, EMPTY_ADDRESS, type AddressValue } from '@/components/ui/address-fields'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'

type Kind = 'business' | 'cause'

/**
 * Edit a business or cause address (#315/#316), for sysadmins in the CRM and
 * for owners in their portal. The backend re-geocodes a changed address, which
 * is what places the business on the app's map and distance list.
 */
export function EditAddressButton({
  kind,
  qaAccountId,
  initial,
  onSaved,
  label = 'Edit address',
  className,
}: {
  kind: Kind
  qaAccountId: number | string | null | undefined
  initial: Partial<AddressValue>
  onSaved?: () => void
  label?: string
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [value, setValue] = React.useState<AddressValue>(EMPTY_ADDRESS)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const id = qaAccountId != null && /^\d+$/.test(String(qaAccountId).replace(/^qa-/, ''))
    ? String(qaAccountId).replace(/^qa-/, '')
    : null

  if (!id) return null

  const openDialog = () => {
    setValue({
      ...EMPTY_ADDRESS,
      ...Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, v ?? ''])),
      country: initial.country || 'US',
    } as AddressValue)
    setError(null)
    setOpen(true)
  }

  const save = async () => {
    if (!value.address1.trim() || !value.city.trim()) {
      setError('Street address and city are required.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = kind === 'business'
        ? {
            address1: value.address1.trim(), address2: value.address2.trim(), city: value.city.trim(),
            state: value.state.trim(), zipCode: value.zipCode.trim(), country: value.country || 'US',
          }
        : {
            address: value.address1.trim(), address2: value.address2.trim(), city_name: value.city.trim(),
            city_state: value.state.trim(), zip_code: value.zipCode.trim(), country: value.country || 'US',
          }
      const res = await fetch(kind === 'business' ? `/api/qa/businesses/${id}` : `/api/qa/nonprofits/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not save the address.')
      setOpen(false)
      onSaved?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the address.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={className ?? 'inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800'}
      >
        <MapPin className="h-3 w-3" /> {label}
      </button>
      <Dialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o) }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{kind === 'business' ? 'Business address' : 'Cause address'}</DialogTitle>
            <DialogDescription>
              {kind === 'business'
                ? 'Where customers find you. Saving also updates where the business shows on the map and how far away it appears in the app.'
                : 'Saving also updates where the cause shows on the map.'}
            </DialogDescription>
          </DialogHeader>
          <AddressFields value={value} onChange={setValue} onPick={setValue} required />
          {error && <p className="text-sm text-danger-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save address'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
