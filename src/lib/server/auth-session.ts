import { cookies } from 'next/headers'
import { hasSysadminPinAccess } from '@/lib/auth/sysadmin-pin'
import {
  buildFallbackQaProfile,
  getQaSessionFromCookieStore,
  mapQaRoleFromSignals,
  PORTAL_BUSINESS_COOKIE,
  PORTAL_CAUSE_COOKIE,
  readSignedPortalCausePayload,
  readSignedPortalBusinessPayload,
  readSignedViewAsPayload,
  type QaAuthClaims,
  type QaSession,
} from '@/lib/auth/qa-auth'
import { getDemoProfileByEmail, getDemoSessionEmailFromCookieStore } from '@/lib/auth/demo-auth'
import { fetchQaUserProfile, resolveQaSessionWithRefresh } from '@/lib/auth/qa-api'
import { sanitizeStakeholderCodeValue, sanitizeStakeholderUrl } from '@/lib/stakeholder-codes'
import { asUuid } from '@/lib/uuid'
import { isSuperAdminRole, resolveUserDisplayName } from '@/lib/auth/display-name'
import type { Profile, UserRole } from '@/lib/types/database'

export type AuthSource = 'qa' | 'demo'

export interface ResolvedAuthSession {
  profile: Profile
  userId: string
  localProfileId: string | null
  source: AuthSource
  qaClaims?: QaAuthClaims
  qaSession?: QaSession
  /**
   * Set when the access token was refreshed while resolving this session, meaning
   * the auth cookies are now stale and should be rewritten with `qaSession`.
   *
   * Only a Route Handler or Server Action may set cookies, so persistence is left
   * to the caller (see /api/auth/session). A Server Component still gets a working
   * session in-process even if nothing persists it.
   */
  qaSessionRefreshed?: boolean
  viewingAs?: {
    targetUserId: number
    targetEmail: string
    targetName: string
    targetRole: string
    targetConsumerType: string | null
    adminId: string
    adminEmail: string | null
    /**
     * The business account the admin actually launched this session from.
     *
     * The portal used to resolve its business from the target USER alone, which
     * always picked the same business for an owner of several — clicking
     * "Log in as Business" on one business could open another's portal. This
     * carries the selection through. It is only a HINT: `resolvePortalBusinessId`
     * verifies the target user really belongs to the account before honouring it.
     */
    targetBusinessAccountId?: number
  }
  /**
   * Business account explicitly selected for this portal session (see
   * `lib/server/portal-business`). Present for impersonated sessions AND for
   * "Real log in as", which replaces the session outright and so has no
   * `viewingAs`. Unverified on its own — resolve through
   * `resolvePortalBusinessId`.
   */
  portalBusinessAccountId?: number
  /**
   * Cause account explicitly selected for this portal session. Same role as
   * portalBusinessAccountId, and needed for the same reason: one user can own a
   * business AND a cause, so a session that knows only the user id resolves to
   * whichever the by-user lookup happens to return first.
   */
  portalCauseAccountId?: number
}

interface ViewAsCookiePayload {
  userId: number
  email: string
  name: string
  role: string
  accountType?: string | number
  consumerType?: string
  causeAccountId?: number
  since: string
}

const AUTH_IO_TIMEOUT_MS = process.env.NODE_ENV === 'development' ? 1200 : 5000

function withTimeout<T>(promise: Promise<T>, timeoutMs = AUTH_IO_TIMEOUT_MS, label = 'auth operation'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    promise
      .then((value) => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch((error) => {
        clearTimeout(timer)
        reject(error)
      })
  })
}

const RETIRED_VIEW_AS = true

async function getViewAsPayload(cookieStore: ReturnType<typeof cookies>): Promise<ViewAsCookiePayload | null> {
  // The read-only overlay is retired (see /api/admin/view-as): a leftover cookie
  // must not re-skin an admin session as someone else while using the admin's data.
  const raw = RETIRED_VIEW_AS ? undefined : cookieStore.get('lvip_view_as')?.value
  if (!raw) return null
  // Verify the HMAC signature before trusting the impersonation payload. A forged
  // or edited cookie fails signature validation and is ignored.
  const verified = await readSignedViewAsPayload(raw)
  if (!verified) return null
  return verified as ViewAsCookiePayload
}

function applyViewAsOverride(
  session: ResolvedAuthSession,
  payload: ViewAsCookiePayload,
): ResolvedAuthSession {
  const original = session.profile
  if (original.role !== 'admin' && original.role !== 'super_admin' && original.role !== 'internal_admin') {
    return session
  }

  const targetProfile: Profile = {
    ...original,
    id: original.id,
    email: payload.email,
    full_name: payload.name,
    role: payload.role as Profile['role'],
    // Do NOT inherit the admin's own subtype (e.g. 'super'). It made
    // deriveSubtype() return the admin's value, which caused isConsumerProfile()
    // to bail and an impersonated CONSUMER to render the 'community' shell instead
    // of the consumer one. Null lets the subtype derive from the target's role.
    role_subtype: null,
    metadata: {
      ...(original.metadata as object || {}),
      view_as_target_user_id: payload.userId,
      view_as_target_email: payload.email,
      view_as_account_type: payload.accountType ?? null,
      view_as_consumer_type: payload.consumerType ?? null,
      view_as_cause_account_id: payload.causeAccountId ?? null,
    },
  }

  return {
    ...session,
    profile: targetProfile,
    viewingAs: {
      targetUserId: payload.userId,
      targetEmail: payload.email,
      targetName: payload.name,
      targetRole: payload.role,
      targetConsumerType: payload.consumerType ?? null,
      adminId: original.id,
      adminEmail: original.email,
    },
  }
}

/**
 * Apply the explicitly-selected business account (the one the admin launched the
 * portal from) to a resolved session.
 *
 * `profile.business_id` is the single hinge every business-portal surface reads
 * (Home, My Business, Grow, Materials all do `useBusinesses({ id: business_id })`
 * and fall back to "the owner's first business" when it is null). Setting it here
 * is what stops one page showing a different business than the rest.
 *
 * The cookie is HMAC-signed, httpOnly, and only ever minted by the admin-gated
 * login-as routes AFTER they confirmed with the backend that the target user
 * belongs to that account — so it is not re-verified on every page load. Server
 * API routes go through `resolvePortalBusinessId`, which does re-check membership.
 */
/**
 * Pin the cause this session opens on.
 *
 * The cause counterpart of applyPortalBusinessSelection. Where that one sets
 * `profile.business_id`, this sets `metadata.view_as_cause_account_id` — the
 * hinge `resolveCommunityCause` already reads — so the community portal lands on
 * the right cause with no change to the resolution logic itself.
 *
 * Bound to the user it was minted for, so a leftover cookie from a previous
 * impersonation cannot bleed into a different session.
 */
async function applyPortalCauseSelection(session: ResolvedAuthSession): Promise<ResolvedAuthSession> {
  const raw = cookies().get(PORTAL_CAUSE_COOKIE)?.value
  if (!raw) return session

  const payload = await readSignedPortalCausePayload(raw)
  if (!payload) return session

  const effectiveUserId =
    session.viewingAs?.targetUserId
    ?? (session.localProfileId != null && /^\d+$/.test(session.localProfileId) ? Number(session.localProfileId) : null)
  if (effectiveUserId == null || effectiveUserId !== payload.userId) return session

  return {
    ...session,
    profile: {
      ...session.profile,
      metadata: {
        ...((session.profile.metadata as Record<string, unknown> | null) || {}),
        view_as_cause_account_id: payload.accountId,
      },
    },
    portalCauseAccountId: payload.accountId,
  }
}

async function applyPortalBusinessSelection(session: ResolvedAuthSession): Promise<ResolvedAuthSession> {
  const raw = cookies().get(PORTAL_BUSINESS_COOKIE)?.value
  if (!raw) return session

  const payload = await readSignedPortalBusinessPayload(raw)
  if (!payload) return session

  // Bind the selection to the user it was minted for, so a leftover cookie from a
  // previous impersonation cannot bleed into a different session.
  const effectiveUserId =
    session.viewingAs?.targetUserId
    ?? (session.localProfileId != null && /^\d+$/.test(session.localProfileId) ? Number(session.localProfileId) : null)
  if (effectiveUserId == null || effectiveUserId !== payload.userId) return session

  return {
    ...session,
    profile: { ...session.profile, business_id: String(payload.accountId) },
    portalBusinessAccountId: payload.accountId,
    viewingAs: session.viewingAs
      ? { ...session.viewingAs, targetBusinessAccountId: payload.accountId }
      : session.viewingAs,
  }
}

/**
 * Display name for the session profile. See `lib/auth/display-name` — the same
 * helper is used by the View As override, which is the other place full_name is set.
 */
function resolveDisplayName(
  qaProfile: Awaited<ReturnType<typeof fetchQaUserProfile>>,
  baseProfile: Profile,
  role: UserRole,
  subtype: string | null | undefined,
): string {
  return resolveUserDisplayName({
    firstName: qaProfile?.firstName,
    lastName: qaProfile?.lastName,
    email: qaProfile?.email,
    existing: baseProfile.full_name,
    isSuperAdmin: isSuperAdminRole(role, subtype),
  })
}

function mergeQaProfileIntoSessionProfile(
  baseProfile: Profile,
  qaClaims: QaAuthClaims,
  qaProfile: Awaited<ReturnType<typeof fetchQaUserProfile>>,
): Profile {
  const accountType = qaProfile?.accountType || null
  const profileRole = qaProfile?.role || null
  const nextRole = mapQaRoleFromSignals({
    claims: qaClaims,
    accountType,
    profileRole,
  })

  const fullName = resolveDisplayName(qaProfile, baseProfile, nextRole.role, nextRole.roleSubtype)

  return {
    ...baseProfile,
    full_name: fullName,
    role: nextRole.role,
    role_subtype: nextRole.roleSubtype ?? null,
    referral_code: sanitizeStakeholderCodeValue(qaProfile?.referralCode) ?? baseProfile.referral_code,
    metadata: {
      ...((baseProfile.metadata as Record<string, unknown> | null) || {}),
      auth_source: 'qa_oauth',
      qa_roles: qaClaims.roles,
      qa_claims: qaClaims.raw,
      qa_subject: qaClaims.sub || null,
      qa_account_type: accountType,
      qa_profile_role: profileRole,
      qa_shared_url: sanitizeStakeholderUrl(qaProfile?.sharedURL),
      qa_referral_link: sanitizeStakeholderUrl(qaProfile?.referralLink),
      qa_email: qaProfile?.email || qaClaims.email || null,
      qa_phone_number: qaProfile?.phoneNumber || null,
      qa_first_name: qaProfile?.firstName || null,
      qa_last_name: qaProfile?.lastName || null,
      qa_city: qaProfile?.city || null,
      qa_state: qaProfile?.state || null,
      qa_country: qaProfile?.country || null,
      qa_zip_code: qaProfile?.zipCode || null,
      qa_referral_synced_at: new Date().toISOString(),
      // First-login flag from the QA profile. The layout reads this to force the
      // invited owner through /set-password before using the dashboard.
      qa_force_password_reset: qaProfile?.forcePasswordReset === true,
    },
  }
}

function buildQaSessionProfile(
  qaSession: QaSession,
  qaProfile: Awaited<ReturnType<typeof fetchQaUserProfile>>,
): Profile {
  const fallback = buildFallbackQaProfile(qaSession.claims)
  return mergeQaProfileIntoSessionProfile(fallback, qaSession.claims, qaProfile)
}

export async function getAuthenticatedSession(): Promise<ResolvedAuthSession | null> {
  const cookieStore = cookies()
  if (!await hasSysadminPinAccess(cookieStore, getQaSessionFromCookieStore(cookieStore, { allowExpired: true }))) return null
  const demoSessionEmail = getDemoSessionEmailFromCookieStore(cookieStore)
  // Refresh an expired access token rather than treating it as "no session".
  // Previously an expired token logged the user straight out to QA even though a
  // valid refresh token was sitting in the cookie.
  const resolved = await resolveQaSessionWithRefresh(cookieStore)
  const qaSession = resolved?.session ?? null

  if (!demoSessionEmail && !qaSession) {
    return null
  }

  if (demoSessionEmail) {
    const profile = getDemoProfileByEmail(demoSessionEmail)
    if (profile) {
      const baseSession: ResolvedAuthSession = {
        profile,
        userId: profile.id,
        localProfileId: asUuid(profile.id),
        source: 'demo',
      }
      const viewAs = await getViewAsPayload(cookieStore)
      return applyPortalCauseSelection(
        await applyPortalBusinessSelection(viewAs ? applyViewAsOverride(baseSession, viewAs) : baseSession))
    }
  }

  if (qaSession) {
    const qaProfile = await withTimeout(
      fetchQaUserProfile(),
      AUTH_IO_TIMEOUT_MS,
      'QA profile sync',
    ).catch(() => null)

    const profile = buildQaSessionProfile(qaSession, qaProfile)

    // The QA `sub` claim is the numeric backend user id (the backend does
    // `sub.ToLong()` for _currentUser.UserId, which is what it stamps on
    // created_by columns). profile.id is a derived UUID, so it can't be used
    // to match ownership — expose the numeric id as localProfileId instead.
    const qaLocalProfileId =
      typeof qaSession.claims.sub === 'string' && /^\d+$/.test(qaSession.claims.sub.trim())
        ? qaSession.claims.sub.trim()
        : null

    const baseSession: ResolvedAuthSession = {
      profile,
      userId: profile.id,
      localProfileId: qaLocalProfileId,
      source: 'qa',
      qaClaims: qaSession.claims,
      qaSession,
      qaSessionRefreshed: resolved?.refreshed ?? false,
    }

    const viewAs = await getViewAsPayload(cookieStore)
    return applyPortalCauseSelection(
        await applyPortalBusinessSelection(viewAs ? applyViewAsOverride(baseSession, viewAs) : baseSession))
  }

  return null
}

export async function requireAuthenticatedSession(): Promise<ResolvedAuthSession> {
  const session = await getAuthenticatedSession()
  if (!session) {
    throw new UnauthorizedError('Unauthorized.')
  }
  return session
}

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized.') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}
