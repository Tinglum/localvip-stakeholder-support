import { NextRequest, NextResponse } from 'next/server'
import { fetchQaNodeEdit, saveQaNodeEdit, type QaNodeEditPatch } from '@/lib/auth/qa-api'
import { qaRouteErrorResponse, requireQaRouteAccess, parseJsonRequest } from '@/lib/server/qa-route'
import { getSessionOperator } from '@/lib/auth/operator-identity'

export const dynamic = 'force-dynamic'

// SysAdmin Edit tab. The backend enforces SysAdmin itself; this is defence in depth.
export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error
  try {
    return NextResponse.json(await fetchQaNodeEdit(params.id))
  } catch (error) {
    return qaRouteErrorResponse(error, 'This person could not be loaded for editing.')
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireQaRouteAccess(['admin'])
  if ('error' in access) return access.error

  const body = await parseJsonRequest<QaNodeEditPatch>(request)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 })
  }
  const patch: QaNodeEditPatch = {}
  if (body.person && typeof body.person === 'object') patch.person = body.person
  if (body.account && typeof body.account === 'object') patch.account = body.account
  if (typeof body.email === 'string') patch.email = body.email
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled
  if (typeof body.role === 'string') patch.role = body.role
  if (typeof body.consumerType === 'number') patch.consumerType = body.consumerType
  // Who is behind the shared SuperAdmin login, from the signed operator cookie —
  // never from the request body, so it cannot be spoofed.
  patch.operatorName = await getSessionOperator(access.session.profile)

  try {
    return NextResponse.json(await saveQaNodeEdit(params.id, patch))
  } catch (error) {
    return qaRouteErrorResponse(error, 'The changes could not be saved.')
  }
}
