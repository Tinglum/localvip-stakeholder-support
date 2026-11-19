import { NextRequest, NextResponse } from 'next/server'
import { fetchQaNodeEditHistory } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess } from '@/lib/server/qa-route'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  try {
    return NextResponse.json(await fetchQaNodeEditHistory(params.id))
  } catch (error) {
    return qaRouteErrorResponse(error, 'The edit history could not be loaded.')
  }
}
