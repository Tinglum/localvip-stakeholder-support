import { NextRequest, NextResponse } from 'next/server'
import { fetchQaApi, fetchQaNodeDetail, fetchQaNodes, parseQaResponse } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

/**
 * Who referred this cause (#285). A cause's place in the network is the
 * referral edge of its NonProfit user, found by the cause's referral code and
 * matched back to the cause account id so a code collision cannot pick the
 * wrong node.
 */
async function resolveCauseUserId(causeId: string, code: string): Promise<number | null> {
  if (!code) return null
  const list = await fetchQaNodes({ type: 'cause', search: code, page: 1, pageSize: 25 })
  const match = list.items.find((n) => String(n.accountId) === causeId)
  const id = Number(match?.userId)
  return Number.isFinite(id) && id > 0 ? id : null
}

export async function GET(request: NextRequest, { params }: { params: { causeId: string } }) {
  const access = await requireQaRouteAccess(['admin', 'field', 'launch_partner'])
  if ('error' in access) return access.error
  try {
    const code = request.nextUrl.searchParams.get('referralCode')?.trim() || ''
    const causeUserId = await resolveCauseUserId(params.causeId, code)
    if (!causeUserId) return NextResponse.json({ causeUserId: null, referrer: null })
    const detail = await fetchQaNodeDetail(causeUserId)
    return NextResponse.json({ causeUserId, referrer: detail.network?.referrer ?? null })
  } catch (error) {
    return qaRouteErrorResponse(error, 'The referrer could not be loaded.')
  }
}

export async function POST(request: NextRequest, { params }: { params: { causeId: string } }) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  const body = await request.json().catch(() => null) as { code?: unknown; referrerUserId?: unknown; reason?: unknown } | null
  const referrerUserId = Number(body?.referrerUserId)
  const code = typeof body?.code === 'string' ? body.code.trim() : ''
  if (!Number.isFinite(referrerUserId) || referrerUserId <= 0) {
    return NextResponse.json({ error: 'Pick who referred this cause.' }, { status: 400 })
  }
  try {
    const causeUserId = await resolveCauseUserId(params.causeId, code)
    if (!causeUserId) return NextResponse.json({ error: 'This cause has no login user to attach a referrer to.' }, { status: 404 })
    const res = await fetchQaApi(`/api/dashboard/v1/User/${causeUserId}/repair-referrer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ referrerUserId, reason: typeof body?.reason === 'string' ? body.reason : 'Set from cause CRM page' }),
    })
    await parseQaResponse(res, 'The referrer could not be changed.')
    const detail = await fetchQaNodeDetail(causeUserId)
    return NextResponse.json({ causeUserId, referrer: detail.network?.referrer ?? null })
  } catch (error) {
    return qaRouteErrorResponse(error, 'The referrer could not be changed.')
  }
}
