'use client'

/**
 * SysAdmin Edit tab for any customer, business or cause.
 *
 * The form is drawn from the field list the backend sends (NodeEditFields), so a
 * new editable field needs no change here. Edits stay in a draft until Save; only
 * the fields that differ are sent, and every save shows up under History.
 */
import * as React from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, History, Loader2, MapPin, RotateCcw, Save } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import type {
  QaNodeEditField,
  QaNodeEditForm,
  QaNodeEditHistoryItem,
  QaNodeEditPatch,
  QaNodeEditResult,
} from '@/lib/auth/qa-api'

type Values = Record<string, string>

const selectClass =
  'flex h-9 w-full rounded-lg border border-surface-300 bg-surface-0 px-3 text-sm hover:border-surface-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50'

function toValues(source: Record<string, string | null> | null | undefined): Values {
  const out: Values = {}
  for (const [k, v] of Object.entries(source ?? {})) out[k] = v ?? ''
  return out
}

function diff(original: Values, draft: Values): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(draft)) {
    if ((original[k] ?? '').trim() !== v.trim()) out[k] = v.trim() === '' ? null : v
  }
  return out
}

function groupFields(fields: QaNodeEditField[]) {
  const groups: Array<{ name: string; fields: QaNodeEditField[] }> = []
  for (const f of fields) {
    const g = groups.find((x) => x.name === f.group)
    if (g) g.fields.push(f)
    else groups.push({ name: f.group, fields: [f] })
  }
  return groups
}

export function NodeEditTab({ userId, onSaved }: { userId: number | string; onSaved?: () => void }) {
  const [form, setForm] = React.useState<QaNodeEditForm | null>(null)
  const [history, setHistory] = React.useState<QaNodeEditHistoryItem[]>([])
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)

  const [person, setPerson] = React.useState<Values>({})
  const [account, setAccount] = React.useState<Values>({})
  const [email, setEmail] = React.useState('')
  const [enabled, setEnabled] = React.useState(true)
  const [role, setRole] = React.useState('')
  const [consumerType, setConsumerType] = React.useState('')

  const [saving, setSaving] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const reset = React.useCallback((f: QaNodeEditForm) => {
    setPerson(toValues(f.person))
    setAccount(toValues(f.account))
    setEmail(f.email ?? '')
    setEnabled(f.status.enabled && !f.status.accountDeleted)
    setRole(f.status.role ?? '')
    setConsumerType(f.status.consumerType == null ? '0' : String(f.status.consumerType))
  }, [])

  const load = React.useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [formRes, historyRes] = await Promise.all([
        fetch(`/api/dashboard/nodes/${encodeURIComponent(String(userId))}/edit`, { cache: 'no-store' }),
        fetch(`/api/dashboard/nodes/${encodeURIComponent(String(userId))}/edit/history`, { cache: 'no-store' }),
      ])
      const formJson = await formRes.json().catch(() => null)
      if (!formRes.ok || !formJson) throw new Error(formJson?.error || 'This person could not be loaded for editing.')
      const historyJson = await historyRes.json().catch(() => null)
      setForm(formJson as QaNodeEditForm)
      reset(formJson as QaNodeEditForm)
      setHistory(historyRes.ok && Array.isArray(historyJson?.items) ? historyJson.items : [])
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'This person could not be loaded for editing.')
    } finally {
      setLoading(false)
    }
  }, [userId, reset])

  React.useEffect(() => { void load() }, [load])

  const patch = React.useMemo<QaNodeEditPatch>(() => {
    if (!form) return {}
    const p: QaNodeEditPatch = {}
    const personDiff = diff(toValues(form.person), person)
    if (Object.keys(personDiff).length) p.person = personDiff
    if (form.account) {
      const accountDiff = diff(toValues(form.account), account)
      if (Object.keys(accountDiff).length) p.account = accountDiff
    }
    if (email.trim() !== (form.email ?? '')) p.email = email.trim()
    const wasEnabled = form.status.enabled && !form.status.accountDeleted
    if (enabled !== wasEnabled) p.enabled = enabled
    if (role && role !== (form.status.role ?? '')) p.role = role
    if (form.status.canSetConsumerType && consumerType !== String(form.status.consumerType ?? 0)) {
      p.consumerType = Number(consumerType)
    }
    return p
  }, [form, person, account, email, enabled, role, consumerType])

  const changeCount =
    Object.keys(patch.person ?? {}).length +
    Object.keys(patch.account ?? {}).length +
    (patch.email !== undefined ? 1 : 0) +
    (patch.enabled !== undefined ? 1 : 0) +
    (patch.role !== undefined ? 1 : 0) +
    (patch.consumerType !== undefined ? 1 : 0)

  async function save() {
    if (!form || changeCount === 0) return
    if (patch.enabled === false && !window.confirm('Switch this login off? They will be signed out, hidden from CRM lists, and their business/cause archived. You can switch it back on here.')) return
    if (patch.role && !window.confirm(`Change role to ${patch.role}? This changes what they can see and do when they sign in.`)) return
    setSaving(true)
    setSaveError(null)
    setNotice(null)
    try {
      const res = await fetch(`/api/dashboard/nodes/${encodeURIComponent(String(userId))}/edit`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const json = (await res.json().catch(() => null)) as (QaNodeEditResult & { error?: string }) | null
      if (!res.ok || !json) throw new Error(json?.error || 'The changes could not be saved.')
      const parts = [`Saved ${json.changed} change${json.changed === 1 ? '' : 's'}.`]
      if (json.geocoded) parts.push('Map position updated from the new address.')
      if (json.geocodeFailed) parts.push('The new address could not be found on the map, so the map position was left as it was.')
      setNotice(parts.join(' '))
      await load()
      onSaved?.()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'The changes could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  if (loading && !form) {
    return <p className="flex items-center gap-2 text-sm text-surface-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
  }
  if (loadError || !form) {
    return <p className="text-sm text-danger-600">{loadError || 'This person could not be loaded for editing.'}</p>
  }

  const orgLabel = form.accountType === 'cause' ? 'Cause' : 'Business'
  const orgHref = form.accountId
    ? form.accountType === 'cause' ? `/crm/causes/${form.accountId}` : `/crm/businesses/${form.accountId}`
    : null
  const lockedStatus = form.status.isSysAdmin

  return (
    <div className="space-y-5">
      {form.status.accountDeleted || !form.status.enabled ? (
        <p className="flex items-start gap-2 rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          This person is deleted: their login is off and they are hidden from CRM lists. Turn “Login enabled” on under Status to restore them.
        </p>
      ) : null}

      <Section title="Person">
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldShell label="Login email" hint="Also their sign-in name. Must not be used by another login.">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={256} />
          </FieldShell>
        </div>
        <FieldGroups fields={form.fields.person} values={person} original={toValues(form.person)} onChange={setPerson} />
      </Section>

      {form.account ? (
        <Section
          title={orgLabel}
          aside={orgHref ? (
            <Link href={orgHref} className="text-sm font-medium text-brand-700 hover:underline">
              Logo, cover photo, deals and landing page →
            </Link>
          ) : null}
        >
          <FieldGroups fields={form.fields.account} values={account} original={toValues(form.account)} onChange={setAccount} />
          {form.location ? (
            <p className="flex items-center gap-1.5 text-xs text-surface-500">
              <MapPin className="h-3.5 w-3.5" />
              Map position: {form.location.latitude && form.location.longitude
                ? `${form.location.latitude.toFixed(5)}, ${form.location.longitude.toFixed(5)}`
                : 'not set — this business will not show in the app until the address is found'}
              {' '}· Changing the address moves it automatically.
            </p>
          ) : null}
        </Section>
      ) : null}

      <Section title="Status and role">
        {lockedStatus ? (
          <p className="text-sm text-surface-500">This is a SysAdmin login. Its role and login status can’t be changed here.</p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldShell label="Login enabled" changed={enabled !== (form.status.enabled && !form.status.accountDeleted)}>
            <select className={selectClass} value={enabled ? 'on' : 'off'} disabled={lockedStatus}
              onChange={(e) => setEnabled(e.target.value === 'on')}>
              <option value="on">On — can sign in, shown in lists</option>
              <option value="off">Off — deleted (soft, reversible)</option>
            </select>
          </FieldShell>
          <FieldShell label="Role" changed={role !== (form.status.role ?? '')}
            hint={form.status.roles.length > 1 ? `Currently: ${form.status.roles.join(', ')}. Saving sets exactly one.` : undefined}>
            <select className={selectClass} value={role} disabled={lockedStatus} onChange={(e) => setRole(e.target.value)}>
              {!form.options.roles.some((r) => r.value === role) ? <option value={role}>{role || '— none —'}</option> : null}
              {form.options.roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </FieldShell>
          {form.status.canSetConsumerType ? (
            <FieldShell label="Customer type" changed={consumerType !== String(form.status.consumerType ?? 0)}>
              <select className={selectClass} value={consumerType} onChange={(e) => setConsumerType(e.target.value)}>
                {form.options.consumerTypes.map((c) => <option key={c.value} value={String(c.value)}>{c.label}</option>)}
              </select>
            </FieldShell>
          ) : null}
        </div>
        <p className="text-xs text-surface-500">Who referred them is changed on the Network tab. Access grants are on the Access tab.</p>
      </Section>

      <Section title="History" icon={<History className="h-4 w-4 text-surface-400" />}>
        {history.length === 0 ? (
          <p className="text-sm text-surface-500">No edits recorded yet. Every save from this tab will be listed here.</p>
        ) : (
          <ul className="space-y-3">
            {history.map((h) => (
              <li key={h.id} className="rounded-xl border border-surface-200 bg-surface-50 px-4 py-3">
                <p className="text-xs text-surface-500">
                  {new Date(h.at.endsWith('Z') ? h.at : `${h.at}Z`).toLocaleString()} · {h.by || 'Unknown'}
                </p>
                <ul className="mt-1.5 space-y-1 text-sm">
                  {h.changes.map((c) => (
                    <li key={c.field} className="break-words">
                      <span className="font-medium text-surface-800">{prettyField(c.field, form)}</span>:{' '}
                      <span className="text-surface-500 line-through">{c.oldValue ?? 'empty'}</span>{' → '}
                      <span className="text-surface-900">{c.newValue ?? 'empty'}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="sticky bottom-0 z-30 -mx-1 rounded-2xl border border-surface-200 bg-surface-0/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {saveError ? (
              <span className="flex items-center gap-1.5 text-danger-600"><AlertTriangle className="h-4 w-4" />{saveError}</span>
            ) : notice && changeCount === 0 ? (
              <span className="flex items-center gap-1.5 text-success-600"><CheckCircle2 className="h-4 w-4" />{notice}</span>
            ) : (
              <span className="text-surface-600">
                {changeCount === 0 ? 'No unsaved changes.' : `${changeCount} unsaved change${changeCount === 1 ? '' : 's'}.`}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={changeCount === 0 || saving}
              onClick={() => { reset(form); setSaveError(null) }}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Discard
            </Button>
            <Button size="sm" disabled={changeCount === 0 || saving} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
              Save changes
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function prettyField(key: string, form: QaNodeEditForm) {
  const [section, field] = key.split('.')
  const list = section === 'account' ? form.fields.account : form.fields.person
  const label = list.find((f) => f.key === field)?.label
    ?? ({ email: 'Login email', role: 'Role', enabled: 'Login enabled', consumerType: 'Customer type' } as Record<string, string>)[field]
    ?? field
  return section === 'account' ? `${form.accountType === 'cause' ? 'Cause' : 'Business'} · ${label}` : label
}

function Section({ title, icon, aside, children }: { title: string; icon?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-surface-200 bg-surface-0 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-surface-900">{icon}{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function FieldShell({ label, hint, changed, children }: { label: string; hint?: string; changed?: boolean; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center gap-1.5 text-xs font-medium text-surface-600">
        {label}
        {changed ? <span className="h-1.5 w-1.5 rounded-full bg-brand-500" title="Changed, not saved yet" /> : null}
      </span>
      {children}
      {hint ? <span className="block text-[11px] text-surface-400">{hint}</span> : null}
    </label>
  )
}

function FieldGroups({ fields, values, original, onChange }: {
  fields: QaNodeEditField[]
  values: Values
  original: Values
  onChange: React.Dispatch<React.SetStateAction<Values>>
}) {
  return (
    <div className="space-y-4">
      {groupFields(fields).map((group) => (
        <div key={group.name} className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-surface-400">{group.name}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields.map((f) => {
              const value = values[f.key] ?? ''
              const set = (v: string) => onChange((prev) => ({ ...prev, [f.key]: v }))
              const changed = (original[f.key] ?? '').trim() !== value.trim()
              const wide = f.kind === 'longtext' || f.kind === 'json'
              return (
                <div key={f.key} className={wide ? 'sm:col-span-2' : undefined}>
                  <FieldShell label={f.label} changed={changed}
                    hint={f.maxLength && wide ? `${value.length}/${f.maxLength}` : undefined}>
                    {f.kind === 'bool' ? (
                      <select className={selectClass} value={value} onChange={(e) => set(e.target.value)}>
                        <option value="">Default</option>
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                      </select>
                    ) : wide ? (
                      <Textarea value={value} onChange={(e) => set(e.target.value)} maxLength={f.maxLength ?? undefined}
                        rows={f.kind === 'json' ? 4 : 3} className={f.kind === 'json' ? 'font-mono text-xs' : undefined} />
                    ) : (
                      <Input
                        type={f.kind === 'date' ? 'date' : f.kind === 'email' ? 'email' : 'text'}
                        value={value}
                        onChange={(e) => set(e.target.value)}
                        maxLength={f.maxLength ?? undefined}
                      />
                    )}
                  </FieldShell>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
