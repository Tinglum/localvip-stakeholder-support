import { NextRequest, NextResponse } from 'next/server'
import { fetchQaApi, fetchQaNodeDetail, parseQaResponse } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

/**
 * Move a person to a different referrer (#301). Thin wrapper over the backend's
 * User/{id}/repair-referrer, which is sysadmin-only and writes an audit line.
 */
export async function POST(request: NextRequest, { params }: { params: { userId: string } }) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  if (!/^\d+$/.test(params.userId)) return NextResponse.json({ error: 'Invalid user.' }, { status: 400 })

  const body = await request.json().catch(() => null) as { referrerUserId?: unknown; reason?: unknown } | null
  const referrerUserId = Number(body?.referrerUserId)
  if (!Number.isFinite(referrerUserId) || referrerUserId <= 0) {
    return NextResponse.json({ error: 'Pick the new referrer.' }, { status: 400 })
  }
  try {
    const res = await fetchQaApi(`/api/dashboard/v1/User/${params.userId}/repair-referrer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        referrerUserId,
        reason: typeof body?.reason === 'string' ? body.reason : 'Changed from CRM person page',
      }),
    })
    await parseQaResponse(res, 'The referrer could not be changed.')
    const detail = await fetchQaNodeDetail(params.userId)
    return NextResponse.json({ referrer: detail.network?.referrer ?? null })
  } catch (error) {
    return qaRouteErrorResponse(error, 'The referrer could not be changed.')
  }
}
