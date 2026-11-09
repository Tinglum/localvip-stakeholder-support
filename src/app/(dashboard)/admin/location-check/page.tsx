import { redirect } from 'next/navigation'
import { getAuthenticatedSession } from '@/lib/server/auth-session'
import { isSuperAdminRole } from '@/lib/auth/display-name'
import { LocationCheckPage } from '@/components/admin/location-check-page'

export default async function AdminLocationCheckPage() {
  const session = await getAuthenticatedSession()
  if (!session || !isSuperAdminRole(session.profile.role, session.profile.role_subtype)) {
    redirect('/dashboard')
  }
  return <LocationCheckPage />
}
