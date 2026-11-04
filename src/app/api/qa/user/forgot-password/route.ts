import { NextRequest, NextResponse } from 'next/server'
import { fetchQaPublicApi } from '@/lib/auth/qa-api'

// Public: the login page calls this before anyone is signed in. One answer
// whether or not the email exists, so it cannot be used to discover accounts;
// only a mail outage is reported differently.
const SENT_MESSAGE = 'If that email has a LocalVIP account, a reset link is on its way. Check your inbox and spam folder.'
const MAIL_DOWN = 'We could not send the email right now. Please try again in a few minutes.'

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { email?: unknown } | null
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Enter a valid email.' }, { status: 400 })
  }

  try {
    const res = await fetchQaPublicApi('/api/dashboard/v1/User/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (res.status === 503 || res.status >= 500) {
      return NextResponse.json({ error: MAIL_DOWN }, { status: 503 })
    }
    return NextResponse.json({ success: true, message: SENT_MESSAGE })
  } catch {
    return NextResponse.json({ error: MAIL_DOWN }, { status: 503 })
  }
}
