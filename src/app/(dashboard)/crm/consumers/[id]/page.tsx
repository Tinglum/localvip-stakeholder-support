'use client'

import * as React from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Mail, Phone, MapPin, Calendar, CreditCard, Wallet, Heart, Users,
  Smartphone, Loader2, CheckCircle, AlertCircle, TrendingUp, ArrowRight, Copy, RefreshCw,
} from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { OpenInWebappButton } from '@/components/crm/open-in-webapp-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const TYPE_VARIANT: Record<string, 'default' | 'info' | 'warning' | 'success' | 'danger'> = {
  Normal: 'default',
  Intern: 'info',
  Volunteer: 'warning',
  LaunchTeamPartner: 'success',
  Influencer: 'danger',
}

interface ConsumerSummary {
  consumer: {
    id: number
    firstName: string
    lastName: string
    email: string
    phoneNumber: string | null
    city: string | null
    state: string | null
    country: string | null
    referralCode: string | null
    sharedURL: string | null
    createdDate: string
    isEnabled: boolean
    consumerType: string
  }
  wallet: { availableAmount: number; currentAmount: number; walletStatus: string }
  stripeOnboarded: boolean
  lifetimeCashback: number
  lifetimeBonusCash: number
  counts: { transactions: number; friends: number; causes: number; devices: number }
}

interface WalletDetail {
  id?: number
  prevAmount?: number
  addedAmount?: number
  currentAmount: number
  availableAmount: number
  walletStatus?: string
  walletYear?: number
  walletMonth?: number
  walletDay?: number
  hasStripeOnboarding: boolean
  bank: string | null
}

interface TransactionRow {
  id: number
  accountId: number
  amount: number
  tip: number
  cashback: number
  marketing: number
  txFee: number
  finalAmount: number
  transactionId: string | null
  transactionStatus: string | null
  createdDate: string | null
}

interface CashbackSummary {
  lifetimeTotal: number
  recent: { id: number; amount: number; accountId: number; createdDate: string | null }[]
}

interface FriendRow {
  id: number
  friendId: number
  firstName: string
  lastName: string
  email: string
  isActive: boolean
}

interface CauseRow {
  id: number
  accountId: number
  name: string
  ownerEmail: string | null
  isActive: boolean
}

interface DeviceRow {
  id: number
  deviceId: string
  createdDate: string | null
}

interface ConsumerType {
  id: number
  name: string
}

const CONSUMER_TYPE_HINTS: Record<string, string> = {
  Normal: 'Regular customer — no special privileges',
  Intern: 'Stakeholder — temporary internship role',
  Volunteer: 'Stakeholder — community volunteer',
  LaunchTeamPartner: 'Stakeholder — city launch team partner',
  Influencer: 'Stakeholder — social media influencer',
}

function formatTypeName(name: string) {
  return name === 'LaunchTeamPartner' ? 'Launch Team Partner' : name
}

function formatMoney(v: number | undefined | null) {
  if (v == null) return '$0.00'
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

function formatDate(d: string | null | undefined) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  } catch {
    return d
  }
}

export default function ConsumerDetailPage() {
  const params = useParams()
  const router = useRouter()
  const consumerId = params.id as string

  const [summary, setSummary] = React.useState<ConsumerSummary | null>(null)
  const [consumerTypes, setConsumerTypes] = React.useState<ConsumerType[]>([])
  const [typeSaving, setTypeSaving] = React.useState(false)
  const [typeSavedMsg, setTypeSavedMsg] = React.useState<string | null>(null)
  const [wallet, setWallet] = React.useState<WalletDetail | null>(null)
  const [transactions, setTransactions] = React.useState<TransactionRow[]>([])
  const [cashback, setCashback] = React.useState<CashbackSummary | null>(null)
  const [bonusCash, setBonusCash] = React.useState<CashbackSummary | null>(null)
  const [friends, setFriends] = React.useState<FriendRow[]>([])
  const [causes, setCauses] = React.useState<CauseRow[]>([])
  const [devices, setDevices] = React.useState<DeviceRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [reloadKey, setReloadKey] = React.useState(0)
  const [supportOpen, setSupportOpen] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [
          summaryRes,
          walletRes,
          txRes,
          cbRes,
          bcRes,
          friendsRes,
          causesRes,
          devicesRes,
        ] = await Promise.all([
          fetch(`/api/qa/consumers/${consumerId}/summary`),
          fetch(`/api/qa/consumers/${consumerId}/wallet`),
          fetch(`/api/qa/consumers/${consumerId}/transactions`),
          fetch(`/api/qa/consumers/${consumerId}/cashback`),
          fetch(`/api/qa/consumers/${consumerId}/bonuscash`),
          fetch(`/api/qa/consumers/${consumerId}/five-friends`),
          fetch(`/api/qa/consumers/${consumerId}/ten-causes`),
          fetch(`/api/qa/consumers/${consumerId}/devices`),
        ])

        if (cancelled) return
        if (!summaryRes.ok) throw new Error('Failed to load consumer')

        setSummary(await summaryRes.json())
        if (walletRes.ok) setWallet(await walletRes.json())
        if (txRes.ok) setTransactions(await txRes.json())
        if (cbRes.ok) setCashback(await cbRes.json())
        if (bcRes.ok) setBonusCash(await bcRes.json())
        if (friendsRes.ok) setFriends(await friendsRes.json())
        if (causesRes.ok) setCauses(await causesRes.json())
        if (devicesRes.ok) setDevices(await devicesRes.json())

        // Load the consumer-type enum for the admin selector
        try {
          const typesRes = await fetch('/api/qa/consumers/types')
          if (typesRes.ok) setConsumerTypes(await typesRes.json())
        } catch {}
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [consumerId, reloadKey])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-surface-400" />
      </div>
    )
  }

  if (error || !summary) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Consumer not found.'}
        </div>
      </div>
    )
  }

  const c = summary.consumer
  const fullName = `${c.firstName} ${c.lastName}`.trim() || c.email
  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-surface-200 bg-surface-0 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-surface-900">{fullName}</h1>
            <Badge variant={TYPE_VARIANT[c.consumerType] || 'default'}>
              {formatTypeName(c.consumerType)}
            </Badge>
            {c.isEnabled
              ? <Badge variant="success" dot>active</Badge>
              : <Badge variant="default" dot>inactive</Badge>}
            {summary.stripeOnboarded
              ? <Badge variant="success">Stripe Connected</Badge>
              : <Badge variant="warning">No Stripe</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm text-surface-600">
            <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" />{c.email}</span>
            {c.phoneNumber && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{c.phoneNumber}</span>}
            {(c.city || c.state) && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{[c.city, c.state, c.country].filter(Boolean).join(', ')}</span>}
            <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />Joined {formatDate(c.createdDate)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            <RefreshCw className="h-4 w-4" /> Refresh QA
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (!window.confirm(`Sign in as ${fullName}? You will need to sign in again to return to admin.`)) return
              const res = await fetch('/api/dashboard/real-login-as', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ targetUserId: c.id }),
              })
              if (res.ok) window.location.href = '/dashboard'
              else window.alert('Could not sign in as this user.')
            }}
          >
            Real log in as user
          </Button>
          <OpenInWebappButton
            userId={c.id}
            userName={fullName}
            stakeholderType="Consumer"
          />
          <Button size="sm" onClick={() => setSupportOpen(true)}>Edit/support profile</Button>
        </div>
      </div>

      {/* Admin tag & access panel */}
      <Card id="transactions" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Admin: tag & access</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-wider text-surface-500">
              Consumer type
            </div>
            <div className="flex flex-wrap gap-2">
              {consumerTypes.map((t) => {
                const isCurrent = t.name === c.consumerType
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={typeSaving || isCurrent}
                    onClick={async () => {
                      setTypeSaving(true)
                      setTypeSavedMsg(null)
                      try {
                        const res = await fetch(`/api/qa/consumers/${c.id}/consumer-type`, {
                          method: 'PATCH',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({ consumerTypeId: t.id }),
                        })
                        if (res.ok) {
                          setTypeSavedMsg(`Updated to ${formatTypeName(t.name)}`)
                          // Refetch summary so the badge updates
                          const s = await fetch(`/api/qa/consumers/${c.id}/summary`)
                          if (s.ok) setSummary(await s.json())
                        } else {
                          setTypeSavedMsg('Update failed — try again.')
                        }
                      } catch {
                        setTypeSavedMsg('Update failed — try again.')
                      } finally {
                        setTypeSaving(false)
                      }
                    }}
                    className={
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition ' +
                      (isCurrent
                        ? 'border-blue-500 bg-blue-50 text-blue-900 cursor-default'
                        : 'border-surface-300 bg-surface-0 text-surface-700 hover:border-blue-400 hover:bg-blue-50 disabled:opacity-50')
                    }
                  >
                    {formatTypeName(t.name)}
                    {isCurrent && <span className="ml-1.5 text-blue-600">✓</span>}
                  </button>
                )
              })}
            </div>
            <p className="mt-2 text-xs text-surface-500">
              {CONSUMER_TYPE_HINTS[c.consumerType] || 'Regular customer'}
            </p>
            {typeSavedMsg && (
              <p className="mt-2 text-xs text-emerald-700">{typeSavedMsg}</p>
            )}
          </div>
          <div className="border-t border-surface-200 pt-3 text-xs text-surface-600">
            <strong className="font-semibold text-surface-800">Normal</strong> means a regular customer.
            The other types promote the user to a stakeholder role that drives LocalVIP growth.
            Higher-level roles (admin / business / cause) are set on the user record at <code>/admin/users</code>.
          </div>
        </CardContent>
      </Card>

      {/* Top metric tiles */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
        <MetricActionCard label="Wallet balance" value={formatMoney(summary.wallet.availableAmount)} onClick={() => scrollToSection('wallet-referral')} />
        <MetricActionCard label="Lifetime cashback" value={formatMoney(summary.lifetimeCashback)} onClick={() => scrollToSection('cashback-history')} />
        <MetricActionCard label="Community Cash" value={formatMoney(summary.lifetimeBonusCash)} onClick={() => scrollToSection('bonus-history')} />
        <MetricActionCard label="Transactions" value={String(summary.counts.transactions)} onClick={() => scrollToSection('transactions')} />
        <MetricActionCard label="5 friends" value={`${summary.counts.friends}/5`} onClick={() => scrollToSection('network')} />
        <MetricActionCard label="10 causes" value={`${summary.counts.causes}/10`} onClick={() => scrollToSection('network')} />
      </div>

      {/* Wallet + Referral */}
      <div id="wallet-referral" className="grid scroll-mt-24 grid-cols-1 gap-4 lg:grid-cols-2">
        <Card id="cashback-history" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wallet className="h-4 w-4" />Wallet</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-baseline justify-between">
              <span className="text-surface-500">Available</span>
              <span className="text-2xl font-semibold text-surface-900">{formatMoney(wallet?.availableAmount)}</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-surface-500">Current</span>
              <span className="text-surface-700">{formatMoney(wallet?.currentAmount)}</span>
            </div>
            {wallet?.walletStatus && (
              <div className="flex items-baseline justify-between">
                <span className="text-surface-500">Status</span>
                <Badge variant="info">{wallet.walletStatus}</Badge>
              </div>
            )}
            <div className="flex items-baseline justify-between">
              <span className="text-surface-500">Payout method</span>
              <span className="text-surface-700">{wallet?.bank || 'Not configured'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CreditCard className="h-4 w-4" />Referral & links</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <div className="text-surface-500">Referral code</div>
              <div className="mt-1 font-mono text-surface-900">{c.referralCode || '—'}</div>
            </div>
            <div>
              <div className="text-surface-500">Shared URL</div>
              <div className="mt-1 break-all text-surface-700">
                {c.sharedURL
                  ? <a href={c.sharedURL} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{c.sharedURL}</a>
                  : '—'}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Network — 5 Friends + 10 Causes */}
      <div id="network" className="grid scroll-mt-24 grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Users className="h-4 w-4" />5 Friends Network ({friends.length}/5)</CardTitle>
          </CardHeader>
          <CardContent>
            {friends.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm text-surface-400">No friends linked yet.</p>
                {c.sharedURL ? (
                  <a href={c.sharedURL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
                    Open referral link <ArrowRight className="h-4 w-4" />
                  </a>
                ) : (
                  <button type="button" onClick={() => setSupportOpen(true)} className="mt-3 text-sm font-semibold text-brand-700 hover:text-brand-800">
                    Review referral setup
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {friends.map(f => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg border border-surface-200 p-3">
                    <div>
                      <div className="font-medium text-surface-900">{f.firstName} {f.lastName}</div>
                      <div className="text-xs text-surface-500">{f.email}</div>
                    </div>
                    {f.isActive
                      ? <Badge variant="success" dot>active</Badge>
                      : <Badge variant="default" dot>inactive</Badge>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Heart className="h-4 w-4" />10 Causes ({causes.length}/10)</CardTitle>
          </CardHeader>
          <CardContent>
            {causes.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm text-surface-400">No causes linked yet.</p>
                <Link href="/crm/causes" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
                  Browse causes <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {causes.map(cz => (
                  <div key={cz.id} className="flex items-center justify-between rounded-lg border border-surface-200 p-3">
                    <div>
                      <div className="font-medium text-surface-900">{cz.name}</div>
                      <div className="text-xs text-surface-500">{cz.ownerEmail || '—'}</div>
                    </div>
                    {cz.isActive
                      ? <Badge variant="success" dot>active</Badge>
                      : <Badge variant="default" dot>inactive</Badge>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transactions */}
      <Card id="devices" className="scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><TrendingUp className="h-4 w-4" />Recent Transactions ({transactions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <div className="py-4 text-center">
              <p className="text-sm text-surface-400">No transactions yet.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh transactions
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-200 text-left text-xs uppercase tracking-wider text-surface-500">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Tip</th>
                    <th className="px-3 py-2">Cashback</th>
                    <th className="px-3 py-2">Fee</th>
                    <th className="px-3 py-2">Final</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map(t => (
                    <tr key={t.id} className="border-b border-surface-100">
                      <td className="px-3 py-2 text-surface-600">{formatDate(t.createdDate)}</td>
                      <td className="px-3 py-2 font-medium text-surface-900">{formatMoney(t.amount)}</td>
                      <td className="px-3 py-2 text-surface-600">{formatMoney(t.tip)}</td>
                      <td className="px-3 py-2 text-emerald-600">{formatMoney(t.cashback)}</td>
                      <td className="px-3 py-2 text-surface-600">{formatMoney(t.txFee)}</td>
                      <td className="px-3 py-2 font-medium text-surface-900">{formatMoney(t.finalAmount)}</td>
                      <td className="px-3 py-2">
                        <Badge variant={t.transactionStatus === 'completed' ? 'success' : 'default'}>
                          {t.transactionStatus || 'pending'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cashback + Bonus history */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cashback history (lifetime {formatMoney(cashback?.lifetimeTotal)})</CardTitle>
          </CardHeader>
          <CardContent>
            {(cashback?.recent.length ?? 0) === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm text-surface-400">No cashback yet.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh cashback
                </Button>
              </div>
            ) : (
              <div className="space-y-1 text-sm">
                {cashback!.recent.slice(0, 10).map(r => (
                  <div key={r.id} className="flex items-center justify-between border-b border-surface-100 py-1.5">
                    <span className="text-surface-600">{formatDate(r.createdDate)} • Account {r.accountId}</span>
                    <span className="font-medium text-emerald-600">+{formatMoney(r.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card id="bonus-history" className="scroll-mt-24">
          <CardHeader>
            <CardTitle>Community Cash (lifetime {formatMoney(bonusCash?.lifetimeTotal)})</CardTitle>
          </CardHeader>
          <CardContent>
            {(bonusCash?.recent.length ?? 0) === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm text-surface-400">No Community Cash yet.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh Community Cash
                </Button>
              </div>
            ) : (
              <div className="space-y-1 text-sm">
                {bonusCash!.recent.slice(0, 10).map(r => (
                  <div key={r.id} className="flex items-center justify-between border-b border-surface-100 py-1.5">
                    <span className="text-surface-600">{formatDate(r.createdDate)} • Account {r.accountId}</span>
                    <span className="font-medium text-emerald-600">+{formatMoney(r.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Devices */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Smartphone className="h-4 w-4" />Registered Devices ({devices.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <div className="py-4 text-center">
              <p className="text-sm text-surface-400">No devices registered.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh devices
              </Button>
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              {devices.map(d => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border border-surface-200 p-3">
                  <div>
                    <div className="font-mono text-xs text-surface-600">Device {d.deviceId}</div>
                  </div>
                  <span className="text-xs text-surface-500">{formatDate(d.createdDate)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={supportOpen} onOpenChange={setSupportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Customer support actions</DialogTitle>
            <DialogDescription>
              QA currently exposes customer type updates and read-only profile details here. Use these actions to support the customer without leaving the CRM.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <SupportRow label="Name" value={fullName} />
            <SupportRow label="Email" value={c.email || 'Missing'} copyValue={c.email || undefined} href={c.email ? `mailto:${c.email}` : undefined} />
            <SupportRow label="Phone" value={c.phoneNumber || 'Missing'} copyValue={c.phoneNumber || undefined} href={c.phoneNumber ? `tel:${c.phoneNumber}` : undefined} />
            <SupportRow label="Referral code" value={c.referralCode || 'Missing'} copyValue={c.referralCode || undefined} />
            <SupportRow label="Shared URL" value={c.sharedURL || 'Missing'} copyValue={c.sharedURL || undefined} href={c.sharedURL || undefined} external />
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Direct name/email/phone editing needs a QA customer update endpoint. Until that exists, this modal gives support staff the live data, copy actions, contact links, type updates, refresh, and view-as access.
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
              <RefreshCw className="h-4 w-4" /> Refresh QA
            </Button>
            <Button onClick={() => setSupportOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function MetricActionCard({
  label,
  value,
  onClick,
}: {
  label: string
  value: string
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border border-surface-200 bg-white text-left transition-colors hover:border-brand-200 hover:bg-brand-50">
      <div className="p-4">
        <div className="text-xs uppercase tracking-wider text-surface-500">{label}</div>
        <div className="mt-1 text-2xl font-semibold text-surface-900">{value}</div>
        <div className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
          Open <ArrowRight className="h-3.5 w-3.5" />
        </div>
      </div>
    </button>
  )
}

function SupportRow({
  label,
  value,
  copyValue,
  href,
  external,
}: {
  label: string
  value: string
  copyValue?: string
  href?: string
  external?: boolean
}) {
  const content = (
    <>
      <span className="truncate">{value}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
    </>
  )

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-surface-200 bg-surface-50 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.14em] text-surface-500">{label}</p>
        <p className="truncate font-medium text-surface-900">{value}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {copyValue ? (
          <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(copyValue)}>
            <Copy className="h-3.5 w-3.5" />
          </Button>
        ) : null}
        {href ? (
          external ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800">
              {content}
            </a>
          ) : (
            <a href={href} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800">
              {content}
            </a>
          )
        ) : null}
      </div>
    </div>
  )
}
