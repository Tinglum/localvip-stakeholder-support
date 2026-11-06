import { NextRequest, NextResponse } from 'next/server'
import { fetchQaApi, parseQaResponse } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

const ACTIONS = new Set(['search', 'apply', 'restore'])

/**
 * Sysadmin Bulk Removal proxy: search | apply (delete/restore everything the
 * filters match) | restore (selected rows). The backend enforces SysAdmin.
 */
export async function POST(request: NextRequest, { params }: { params: { action: string } }) {
  const { action } = params
  if (!ACTIONS.has(action)) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  const body = await request.json().catch(() => ({}))
  try {
    const res = await fetchQaApi(`/api/dashboard/v1/NodeRemoval/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    if (res.status === 409) {
      return NextResponse.json(await res.json().catch(() => ({ error: 'The list changed.' })), { status: 409 })
    }
    return NextResponse.json(await parseQaResponse(res, 'Request failed.'))
  } catch (error) {
    return qaRouteErrorResponse(error, 'Request failed.')
  }
}
