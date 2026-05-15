import { getCurrentUserProfile } from './auth';
import { encodeEq } from './supabaseClient';

const emptyAgencyId = '00000000-0000-0000-0000-000000000000';

export async function getCurrentAgencyId() {
  try {
    const profile = await getCurrentUserProfile();
    return profile?.agencyId || null;
  } catch (error) {
    console.warn('Unable to resolve current agency tenant.', error);
    return null;
  }
}

export async function requireCurrentAgencyId() {
  const agencyId = await getCurrentAgencyId();

  if (!agencyId) {
    throw new Error('Your FleetGuardAI user profile is not linked to an agency. Complete agency onboarding before syncing vehicles.');
  }

  return agencyId;
}

export async function withAgencyScope(path: string, column = 'agency_id') {
  const agencyId = await getCurrentAgencyId();
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}${column}=eq.${encodeEq(agencyId || emptyAgencyId)}`;
}

export async function getAgencyScopedInsert(input: Record<string, unknown>) {
  const agencyId = await requireCurrentAgencyId();
  return { ...input, agency_id: agencyId };
}
