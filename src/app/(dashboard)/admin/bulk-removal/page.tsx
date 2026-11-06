import { redirect } from 'next/navigation'
import { getAuthenticatedSession } from '@/lib/server/auth-session'
import { isSuperAdminRole } from '@/lib/auth/display-name'
import { BulkRemovalPage } from '@/components/admin/bulk-removal-page'

export default async function AdminBulkRemovalPage() {
  const session = await getAuthenticatedSession()
  if (!session || !isSuperAdminRole(session.profile.role, session.profile.role_subtype)) {
    redirect('/dashboard')
  }
  return <BulkRemovalPage />
}
