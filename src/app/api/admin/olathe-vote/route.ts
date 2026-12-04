import { NextResponse } from 'next/server'
import { getOperatorRouteContext } from '@/lib/server/operator-access'
import { fetchQaApi } from '@/lib/auth/qa-api'

// Olathe community vote: business votes + approvals and vote referrals.
// Backend: CommunityCampaignAdminController (SysAdmin only).
const BASE = '/api/dashboard/v1/CommunityCampaignAdmin'

export async function GET() {
  const operator = await getOperatorRouteContext(['admin'])
  if ('error' in operator) return operator.error
  if (!operator.session.qaSession) return NextResponse.json({ error: 'A QA session is required.' }, { status: 401 })
  try {
    const [votes, referrals] = await Promise.all([fetchQaApi(BASE), fetchQaApi(`${BASE}/referrals`)])
    if (!votes.ok || !referrals.ok) {
      return NextResponse.json({ error: `Backend returned ${votes.status}/${referrals.status}. SysAdmin access is required.` }, { status: 502 })
    }
    return NextResponse.json({ votes: await votes.json(), referrals: await referrals.json() })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load the vote.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const operator = await getOperatorRouteContext(['admin'])
  if ('error' in operator) return operator.error
  if (!operator.session.qaSession) return NextResponse.json({ error: 'A QA session is required.' }, { status: 401 })
  const body = await request.json().catch(() => null) as { id?: string; approved?: boolean; sourceUrl?: string } | null
  if (!body?.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: 'Missing business id.' }, { status: 400 })
  const response = await fetchQaApi(`${BASE}/${body.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approved: !!body.approved, sourceUrl: body.sourceUrl || null }),
  })
  const result = await response.json().catch(() => ({}))
  return NextResponse.json(result, { status: response.status })
}
