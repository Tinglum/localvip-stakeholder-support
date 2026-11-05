import { NextRequest, NextResponse } from 'next/server'
import { fetchQaApi, parseQaResponse } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

/**
 * CRM delete (#303 / #300). Soft and reversible on the backend: customer logins
 * are disabled, business/cause accounts archived. Sysadmin only (backend checks).
 */
export async function POST(request: NextRequest) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  const body = await request.json().catch(() => null) as { userIds?: unknown; accountIds?: unknown } | null
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [])
  const userIds = ids(body?.userIds)
  const accountIds = ids(body?.accountIds)
  if (userIds.length + accountIds.length === 0) {
    return NextResponse.json({ error: 'Nothing selected.' }, { status: 400 })
  }
  try {
    const res = await fetchQaApi('/api/dashboard/v1/Nodes/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userIds, accountIds }),
    })
    return NextResponse.json(await parseQaResponse(res, 'Could not delete.'))
  } catch (error) {
    return qaRouteErrorResponse(error, 'Could not delete.')
  }
}
