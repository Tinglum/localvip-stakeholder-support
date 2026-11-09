import { NextRequest, NextResponse } from 'next/server'
import { fetchQaApi, parseQaResponse } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

const ACTIONS = new Set(['check', 'fix'])

/** Sysadmin Location Check proxy (#204). The backend enforces SysAdmin. */
export async function POST(request: NextRequest, { params }: { params: { action: string } }) {
  if (!ACTIONS.has(params.action)) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  const body = await request.json().catch(() => ({}))
  try {
    const res = await fetchQaApi(`/api/dashboard/v1/LocationCheck/${params.action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    return NextResponse.json(await parseQaResponse(res, 'Request failed.'))
  } catch (error) {
    return qaRouteErrorResponse(error, 'Request failed.')
  }
}
