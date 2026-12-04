'use client'

import * as React from 'react'

type Business = {
  id: string; name: string; address: string | null; city: string | null; category: string; approved: boolean
  directoryUrl: string | null; googlePlaceId: string | null; selections: number; schools: number; spiritNights: number
  parentOwned: number; owners: number; introductions: { email: string; school: string | null; relationship: string }[]
  invitationPath: string
}
type Prospect = {
  id: string; code: string; firstName: string; email: string; schoolName: string | null; source: string | null
  referredByCode: string | null; referredBy: string | null; userId: number | null; claimedAtUtc: string | null
  createdAtUtc: string; unsubscribed: boolean; votes: number; held: number; joined: number
}
type Hold = {
  id: string; userId: number; userFirstName: string | null; prospect: string | null; status: string
  heldAtUtc: string; expiresAtUtc: string; remindersSent: number; resolvedAtUtc: string | null; resolvedToUserId: number | null
}
type Data = {
  votes: { items: Business[]; updates: { email: string; school: string | null; consentAtUtc: string }[]; note: string }
  referrals: {
    totals: { ballots: number; referredBallots: number; prospects: number; prospectsSignedUp: number; held: number; claimed: number; passedUp: number; expired: number }
    sources: { source: string; ballots: number; referred: number }[]
    byRole: { role: string; ballots: number }[]
    prospects: Prospect[]
    holds: Hold[]
  }
}

const date = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')
const card = 'rounded-xl border border-gray-200 bg-white p-5'
const th = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-500'
const td = 'px-3 py-2 align-top text-sm text-gray-800'
const STATUS: Record<string, string> = {
  held: 'bg-amber-100 text-amber-800', claimed: 'bg-green-100 text-green-800',
  passed_up: 'bg-blue-100 text-blue-800', expired: 'bg-gray-100 text-gray-700', conflict: 'bg-red-100 text-red-800',
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return <div className={card}>
    <p className="text-sm text-gray-500">{label}</p>
    <p className="mt-1 text-3xl font-semibold text-gray-900">{value}</p>
    {hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
  </div>
}

/** Share-link tree: each prospect under the person whose link they voted through. */
function Tree({ prospects }: { prospects: Prospect[] }) {
  const byCode = new Map(prospects.map(p => [p.code, p]))
  const children = new Map<string, Prospect[]>()
  const roots: Prospect[] = []
  for (const p of prospects) {
    const parent = p.referredByCode && byCode.get(p.referredByCode)
    if (parent) children.set(parent.code, [...(children.get(parent.code) || []), p])
    else roots.push(p)
  }
  const Node = ({ p, depth }: { p: Prospect; depth: number }): React.ReactElement => <li>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1" style={{ paddingLeft: depth * 20 }}>
      <span className="font-medium text-gray-900">{p.firstName}</span>
      <span className="font-mono text-xs text-gray-500">{p.code}</span>
      {p.userId ? <span className="rounded-full bg-green-100 px-2 text-xs text-green-800">signed up</span> : <span className="rounded-full bg-gray-100 px-2 text-xs text-gray-600">prospect</span>}
      <span className="text-xs text-gray-500">{p.votes} votes · {p.joined} joined · {p.held} held</span>
      {!byCode.get(p.referredByCode || '') && p.referredByCode ? <span className="text-xs text-gray-400">via member {p.referredByCode}</span> : null}
    </div>
    {children.get(p.code)?.length ? <ul>{children.get(p.code)!.map(c => <Node key={c.id} p={c} depth={depth + 1} />)}</ul> : null}
  </li>
  if (!prospects.length) return <p className="text-sm text-gray-500">No personal links yet.</p>
  return <ul>{roots.map(p => <Node key={p.id} p={p} depth={0} />)}</ul>
}

export default function OlatheVoteAdminPage() {
  const [data, setData] = React.useState<Data | null>(null)
  const [error, setError] = React.useState('')
  const [tab, setTab] = React.useState<'referrals' | 'businesses' | 'review'>('referrals')
  const [busy, setBusy] = React.useState('')

  const load = React.useCallback(() => {
    fetch('/api/admin/olathe-vote', { cache: 'no-store' })
      .then(async r => { const b = await r.json(); if (!r.ok) throw new Error(b.error || 'Could not load the vote.'); setData(b) })
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load the vote.'))
  }, [])
  React.useEffect(load, [load])

  async function review(b: Business, approved: boolean) {
    let sourceUrl = b.directoryUrl || ''
    if (approved) {
      const entered = window.prompt(`HTTPS source that confirms ${b.name} at ${b.address || 'this address'} (Google Maps, business site or chamber page):`, sourceUrl)
      if (!entered) return
      sourceUrl = entered.trim()
    }
    setBusy(b.id)
    const r = await fetch('/api/admin/olathe-vote', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.id, approved, sourceUrl }) })
    const body = await r.json().catch(() => ({}))
    setBusy('')
    if (!r.ok) { window.alert(body.error || 'Could not save.'); return }
    load()
  }

  if (error) return <main className="p-8"><h1 className="text-2xl font-semibold">Olathe vote</h1><p role="alert" className="mt-4 text-red-700">{error}</p></main>
  if (!data) return <main className="p-8"><h1 className="text-2xl font-semibold">Olathe vote</h1><p className="mt-4 text-gray-500">Loading…</p></main>

  const t = data.referrals.totals
  const businesses = [...data.votes.items].sort((a, b) => b.selections - a.selections)
  const pending = businesses.filter(b => !b.approved)
  const approved = businesses.filter(b => b.approved)

  return <main className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
    <div>
      <h1 className="text-3xl font-semibold text-gray-900">Olathe vote</h1>
      <p className="mt-1 text-sm text-gray-600">Ballots, where voters came from, personal share links and families held for people who haven’t signed up yet. Holds last 14 days; unclaimed holds pass up the chain.</p>
    </div>

    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat label="Ballots" value={t.ballots} hint={`${t.referredBallots} came through a share link`} />
      <Stat label="Personal links" value={t.prospects} hint={`${t.prospectsSignedUp} have signed up`} />
      <Stat label="Families held" value={t.held} hint="waiting for their referrer to join" />
      <Stat label="Holds resolved" value={t.claimed + t.passedUp + t.expired} hint={`${t.claimed} claimed · ${t.passedUp} passed up · ${t.expired} expired`} />
    </div>

    <div role="tablist" className="flex gap-2 border-b border-gray-200">
      {([['referrals', 'Referrals & sources'], ['businesses', `Businesses (${approved.length})`], ['review', `Needs review (${pending.length})`]] as const).map(([k, label]) =>
        <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>{label}</button>)}
    </div>

    {tab === 'referrals' ? <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="font-semibold text-gray-900">Where voters came from</h2>
          <table className="mt-3 w-full"><thead><tr><th className={th}>Source (?src=)</th><th className={th}>Ballots</th><th className={th}>Via a link</th></tr></thead>
            <tbody>{data.referrals.sources.map(s => <tr key={s.source} className="border-t border-gray-100"><td className={td}>{s.source}</td><td className={td}>{s.ballots}</td><td className={td}>{s.referred}</td></tr>)}</tbody></table>
        </section>
        <section className={card}>
          <h2 className="font-semibold text-gray-900">Who voted</h2>
          <table className="mt-3 w-full"><thead><tr><th className={th}>Role</th><th className={th}>Ballots</th></tr></thead>
            <tbody>{data.referrals.byRole.map(r => <tr key={r.role} className="border-t border-gray-100"><td className={`${td} capitalize`}>{r.role}</td><td className={td}>{r.ballots}</td></tr>)}</tbody></table>
        </section>
      </div>

      <section className={card}>
        <h2 className="font-semibold text-gray-900">Share-link tree</h2>
        <p className="mt-1 text-xs text-gray-500">Each person sits under the link they voted through.</p>
        <div className="mt-3"><Tree prospects={data.referrals.prospects} /></div>
      </section>

      <section className={`${card} overflow-x-auto`}>
        <h2 className="font-semibold text-gray-900">Personal links (prospects)</h2>
        <table className="mt-3 w-full min-w-[760px]"><thead><tr>
          <th className={th}>Name</th><th className={th}>Email</th><th className={th}>School</th><th className={th}>Invited by</th><th className={th}>Source</th>
          <th className={th}>Votes</th><th className={th}>Joined / held</th><th className={th}>Status</th><th className={th}>Created</th></tr></thead>
          <tbody>{data.referrals.prospects.map(p => <tr key={p.id} className="border-t border-gray-100">
            <td className={td}>{p.firstName}<div className="font-mono text-xs text-gray-500">{p.code}</div></td>
            <td className={td}>{p.email}{p.unsubscribed ? <div className="text-xs text-gray-500">unsubscribed</div> : null}</td>
            <td className={td}>{p.schoolName || '—'}</td>
            <td className={td}>{p.referredBy || p.referredByCode || '—'}</td>
            <td className={td}>{p.source || '—'}</td>
            <td className={td}>{p.votes}</td>
            <td className={td}>{p.joined} / {p.held}</td>
            <td className={td}>{p.userId ? `Member #${p.userId}` : 'Not signed up'}</td>
            <td className={td}>{date(p.createdAtUtc)}</td>
          </tr>)}</tbody></table>
      </section>

      <section className={`${card} overflow-x-auto`}>
        <h2 className="font-semibold text-gray-900">Held families</h2>
        <table className="mt-3 w-full min-w-[680px]"><thead><tr>
          <th className={th}>Family</th><th className={th}>Held for</th><th className={th}>Status</th><th className={th}>Joined</th><th className={th}>Expires</th><th className={th}>Reminders</th><th className={th}>Resolved to</th></tr></thead>
          <tbody>{data.referrals.holds.length ? data.referrals.holds.map(h => <tr key={h.id} className="border-t border-gray-100">
            <td className={td}>{h.userFirstName || 'Member'} <span className="text-xs text-gray-500">#{h.userId}</span></td>
            <td className={td}>{h.prospect || '—'}</td>
            <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[h.status] || STATUS.expired}`}>{h.status.replace('_', ' ')}</span></td>
            <td className={td}>{date(h.heldAtUtc)}</td>
            <td className={td}>{h.status === 'held' ? date(h.expiresAtUtc) : '—'}</td>
            <td className={td}>{h.remindersSent}</td>
            <td className={td}>{h.resolvedToUserId ? `#${h.resolvedToUserId}` : h.status === 'expired' ? 'House account' : '—'}</td>
          </tr>) : <tr><td className={td} colSpan={7}>No held families yet.</td></tr>}</tbody></table>
      </section>
    </div> : null}

    {tab !== 'referrals' ? <section className={`${card} overflow-x-auto`}>
      <p className="text-xs text-gray-500">{data.votes.note}</p>
      <table className="mt-3 w-full min-w-[760px]"><thead><tr>
        <th className={th}>Business</th><th className={th}>Category</th><th className={th}>Votes</th><th className={th}>Schools</th>
        <th className={th}>Spirit nights</th><th className={th}>Owner intros</th><th className={th}>{tab === 'review' ? 'Action' : 'Source'}</th></tr></thead>
        <tbody>{(tab === 'review' ? pending : approved).map(b => <tr key={b.id} className="border-t border-gray-100">
          <td className={td}><span className="font-medium">{b.name}</span><div className="text-xs text-gray-500">{[b.address, b.city].filter(Boolean).join(', ')}</div></td>
          <td className={`${td} capitalize`}>{b.category}</td>
          <td className={td}>{b.selections}</td>
          <td className={td}>{b.schools}</td>
          <td className={td}>{b.spiritNights}</td>
          <td className={td}>{b.introductions.length ? b.introductions.map(i => <div key={i.email} className="text-xs">{i.email} ({i.relationship})</div>) : '—'}</td>
          <td className={td}>{tab === 'review'
            ? <button disabled={busy === b.id} onClick={() => void review(b, true)} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
            : <div className="flex flex-col gap-1">
                {b.directoryUrl ? <a className="text-xs text-brand-700 underline" href={b.directoryUrl} target="_blank" rel="noreferrer">Source</a> : null}
                <button disabled={busy === b.id} onClick={() => void review(b, false)} className="text-left text-xs text-red-700 underline disabled:opacity-50">Hide</button>
              </div>}</td>
        </tr>)}</tbody></table>
      {(tab === 'review' ? pending : approved).length === 0 ? <p className="mt-3 text-sm text-gray-500">Nothing here.</p> : null}
    </section> : null}

    {tab === 'referrals' && data.votes.updates.length ? <section className={card}>
      <h2 className="font-semibold text-gray-900">Weekly Top 10 sign-ups ({data.votes.updates.length})</h2>
      <p className="mt-1 text-xs text-gray-500">Consent covers campaign updates only.</p>
      <ul className="mt-2 columns-1 text-sm sm:columns-2">{data.votes.updates.map(u => <li key={u.email}>{u.email}{u.school ? <span className="text-gray-500"> · {u.school}</span> : null}</li>)}</ul>
    </section> : null}
  </main>
}
