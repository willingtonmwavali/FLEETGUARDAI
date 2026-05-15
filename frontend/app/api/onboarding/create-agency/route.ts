import { NextRequest } from 'next/server';
import { getSupabaseConfig, getSupabaseErrorMessage, isSupabaseConfigured } from '../../../../lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CreateAgencyPayload = {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  vehicleCount?: number;
  riskStatus?: 'low' | 'medium' | 'high';
};

type SupabaseAuthUser = {
  id?: string;
  email?: string;
};

type SupabaseAgencyRow = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  vehicle_count?: number | null;
  risk_status?: string | null;
  created_at?: string | null;
};

type SupabaseUserProfileRow = {
  id: string;
  email?: string | null;
  agency_id?: string | null;
  role?: string | null;
};

function isDevelopment() {
  return process.env.NODE_ENV !== 'production';
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function logOnboarding(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.log("TEST_SIMPLE:", process.env.TEST_SIMPLE)
  console.info('[FleetGuardAI Onboarding API]', message, {
    supabaseConfigured: isSupabaseConfigured(),
    serviceRoleLoaded: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    ...(details || {}),
  });
}

function logOnboardingError(message: string, error: unknown, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.error('[FleetGuardAI Onboarding API]', message, {
    error: getSupabaseErrorMessage(error),
    ...(details || {}),
  });
}

function getBearerToken(request: NextRequest) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

function normalizeCount(value: unknown) {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
}

function normalizeRiskStatus(value: unknown) {
  return value === 'medium' || value === 'high' ? value : 'low';
}

async function readPayload(request: NextRequest): Promise<CreateAgencyPayload> {
  try {
    return (await request.json()) as CreateAgencyPayload;
  } catch {
    return {};
  }
}

async function verifySupabaseUser(token: string) {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });
  const responseText = await response.text();
  const payload = responseText ? JSON.parse(responseText) as SupabaseAuthUser & { error?: string; msg?: string } : {};

  if (!response.ok || !payload.id) {
    throw new Error(payload.msg || payload.error || 'Invalid or expired Supabase session.');
  }

  return {
    id: payload.id,
    email: payload.email || '',
  };
}

async function serviceRoleRequest<T>(path: string, init: RequestInit): Promise<T> {
  const { url } = getSupabaseConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!serviceRoleKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY. Add it to .env.local for secure onboarding writes.');
  }

  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: 'application/json',
      'Accept-Profile': 'public',
      ...(init.body ? { 'Content-Type': 'application/json', 'Content-Profile': 'public' } : {}),
      ...(init.headers || {}),
    },
    cache: 'no-store',
  });
  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(`Supabase service role request failed for /rest/v1/${path} (${response.status} ${response.statusText}): ${responseText}`);
  }

  return responseText ? JSON.parse(responseText) as T : undefined as T;
}

async function getExistingUserProfile(userId: string) {
  const profiles = await serviceRoleRequest<SupabaseUserProfileRow[]>(
    `users?id=eq.${encodeURIComponent(userId)}&select=id,email,agency_id,role&limit=1`,
    { method: 'GET' }
  );

  return profiles[0] || null;
}

function normalizeAgency(row: SupabaseAgencyRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || 'No phone',
    location: row.location || 'Unknown location',
    vehicleCount: normalizeCount(row.vehicle_count),
    riskStatus: normalizeRiskStatus(row.risk_status),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonResponse({ success: false, error: 'Supabase is not configured.' }, 500);
  }

  const token = getBearerToken(request);
  if (!token) {
    return jsonResponse({ success: false, error: 'Authentication required. Sign in before creating an agency.' }, 401);
  }

  const payload = await readPayload(request);
  const name = String(payload.name || '').trim();
  const email = String(payload.email || '').trim();
  const phone = String(payload.phone || '').trim();
  const location = String(payload.location || '').trim();

  if (!name) return jsonResponse({ success: false, error: 'Agency name is required.' }, 400);
  if (!email) return jsonResponse({ success: false, error: 'Agency email is required.' }, 400);
  if (!location) return jsonResponse({ success: false, error: 'Agency location is required.' }, 400);

  let user: { id: string; email: string };

  try {
    user = await verifySupabaseUser(token);
  } catch (error) {
    logOnboardingError('Supabase Auth verification failed.', error);
    return jsonResponse({ success: false, error: getSupabaseErrorMessage(error) }, 401);
  }

  try {
    const profileEmail = user.email || email;
    const existingProfile = await getExistingUserProfile(user.id).catch((error) => {
      logOnboardingError('Unable to read existing user profile before agency create.', error, {
        userId: user.id,
      });
      return null;
    });
    const agencyPayload = {
      created_by: user.id,
      name,
      email,
      phone: phone || null,
      location,
      vehicle_count: normalizeCount(payload.vehicleCount),
      risk_status: normalizeRiskStatus(payload.riskStatus),
    };

    if (!profileEmail) {
      return jsonResponse({ success: false, error: 'Authenticated user email is missing.' }, 400);
    }

    logOnboarding('Creating agency with service role after Auth verification.', {
      currentUserId: user.id,
      currentAgencyId: existingProfile?.agency_id || null,
      email,
      createdByIncluded: true,
      payload: agencyPayload,
      fallbackUsed: false,
    });

    const agencyRows = await serviceRoleRequest<SupabaseAgencyRow[]>('agencies', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify(agencyPayload),
    });
    const createdAgency = agencyRows[0];

    if (!createdAgency?.id) {
      throw new Error('Agency creation did not return an agency id.');
    }

    const profileRows = await serviceRoleRequest<Record<string, unknown>[]>('users?on_conflict=id', {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        id: user.id,
        email: profileEmail,
        agency_id: createdAgency.id,
        role: 'agency_manager',
      }),
    });

    logOnboarding('Agency created and user profile linked.', {
      currentUserId: user.id,
      previousAgencyId: existingProfile?.agency_id || null,
      agencyId: createdAgency.id,
      profileLinked: Boolean(profileRows[0]),
      fallbackUsed: false,
    });

    return jsonResponse({
      success: true,
      agency: normalizeAgency(createdAgency),
      profile: profileRows[0] || null,
    });
  } catch (error) {
    logOnboardingError('Agency onboarding failed.', error, {
      email,
      location,
    });

    return jsonResponse({
      success: false,
      error: getSupabaseErrorMessage(error),
    }, 500);
  }
}

export function GET() {
  return jsonResponse({ success: true, message: 'FleetGuardAI agency onboarding API is online.' });
}
