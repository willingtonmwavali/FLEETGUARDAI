import {
  getSupabaseErrorMessage,
  getSupabaseRuntimeStatus,
  isSupabaseConfigured,
  logSupabaseDebug,
  logSupabaseFallback,
  supabaseRequest,
} from './supabaseClient';
import type { AuthSession } from './auth';
import { ensureActiveSession } from './auth';
import { getCurrentAgencyId, withAgencyScope } from './tenant';

export type RiskStatus = 'low' | 'medium' | 'high';

export type Agency = {
  id: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  vehicleCount: number;
  riskStatus: RiskStatus;
  createdAt: string;
};

export type AgencyInput = {
  name: string;
  email: string;
  phone: string;
  location: string;
  vehicleCount?: number;
  riskStatus?: RiskStatus;
};

type OnboardingCreateAgencyResponse = {
  success?: boolean;
  agency?: Record<string, unknown>;
  error?: string;
};

export type AgencyPersistenceStatus = {
  source: 'supabase' | 'localStorage';
  operation: 'read' | 'create';
  fallbackUsed: boolean;
  message: string;
  error?: string;
  configured: boolean;
  urlLoaded: boolean;
  anonKeyLoaded: boolean;
  urlHost: string;
  at: string;
};

const mockAgencies: Agency[] = [
  {
    id: 'agency-demo',
    name: 'Demo Agency',
    email: 'demo@fleetguard.ai',
    phone: '+254 700 000 000',
    location: 'Nairobi',
    vehicleCount: 0,
    riskStatus: 'low',
    createdAt: '2026-04-01T08:00:00.000Z',
  },
  {
    id: 'agency-1',
    name: 'Lipri Safaris',
    email: 'ops@liprisafaris.co.ke',
    phone: '+254 712 345 678',
    location: 'Eldoret',
    vehicleCount: 12,
    riskStatus: 'medium',
    createdAt: '2026-04-12T09:00:00.000Z',
  },
  {
    id: 'agency-2',
    name: 'Nairobi Executive Rentals',
    email: 'fleet@ner.co.ke',
    phone: '+254 722 410 908',
    location: 'Nairobi',
    vehicleCount: 28,
    riskStatus: 'high',
    createdAt: '2026-04-18T11:30:00.000Z',
  },
  {
    id: 'agency-3',
    name: 'Rift Valley Hire',
    email: 'service@riftvalleyhire.co.ke',
    phone: '+254 733 200 144',
    location: 'Nakuru',
    vehicleCount: 7,
    riskStatus: 'low',
    createdAt: '2026-04-25T14:15:00.000Z',
  },
];

const localAgencyStorageKey = 'fleetguard_local_agencies';
let lastAgencyPersistenceStatus = buildAgencyPersistenceStatus({
  source: isSupabaseConfigured() ? 'supabase' : 'localStorage',
  operation: 'read',
  fallbackUsed: !isSupabaseConfigured(),
  message: isSupabaseConfigured()
    ? 'Supabase is configured. Agency operations will use public.agencies.'
    : 'Supabase environment variables are not loaded. Agency operations will use localStorage/mock fallback.',
});

function buildAgencyPersistenceStatus(input: {
  source: 'supabase' | 'localStorage';
  operation: 'read' | 'create';
  fallbackUsed: boolean;
  message: string;
  error?: string;
}): AgencyPersistenceStatus {
  const runtime = getSupabaseRuntimeStatus();

  return {
    ...input,
    configured: runtime.configured,
    urlLoaded: runtime.urlLoaded,
    anonKeyLoaded: runtime.anonKeyLoaded,
    urlHost: runtime.urlHost,
    at: new Date().toISOString(),
  };
}

function setAgencyPersistenceStatus(input: {
  source: 'supabase' | 'localStorage';
  operation: 'read' | 'create';
  fallbackUsed: boolean;
  message: string;
  error?: string;
}) {
  lastAgencyPersistenceStatus = buildAgencyPersistenceStatus(input);
  return lastAgencyPersistenceStatus;
}

function logAgencyDev(message: string, details?: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'production') return;
  console.info(`[FleetGuardAI Agencies] ${message}`, {
    ...(details || {}),
  });
}

export function getAgencyPersistenceStatus() {
  return lastAgencyPersistenceStatus;
}

function toText(value: unknown, fallback = 'N/A') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function toCount(value: unknown) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function toRiskStatus(value: unknown): RiskStatus {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'low';
}

function dedupeAgencies(agencies: Agency[]) {
  const seen = new Set<string>();

  return agencies.filter((agency) => {
    const key = agency.email.toLowerCase() || agency.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function normalizeAgency(value: Partial<Agency> | Record<string, unknown>, index = 0): Agency {
  const record = value as Partial<Agency> & Record<string, unknown>;

  return {
    id: toText(record.id, `agency-${index + 1}`),
    name: toText(record.name, 'Unnamed agency'),
    email: toText(record.email, 'No email'),
    phone: toText(record.phone, 'No phone'),
    location: toText(record.location, 'Unknown location'),
    vehicleCount: toCount(record.vehicleCount ?? record.vehicle_count ?? record.vehicles_count),
    riskStatus: toRiskStatus(record.riskStatus ?? record.risk_status),
    createdAt: toText(record.createdAt ?? record.created_at, new Date().toISOString()),
  };
}

function readLocalAgencies(): Agency[] {
  if (typeof window === 'undefined') return mockAgencies.map(normalizeAgency);

  try {
    const parsed = JSON.parse(window.localStorage.getItem(localAgencyStorageKey) || '[]');
    const savedAgencies = Array.isArray(parsed) ? parsed.map(normalizeAgency) : [];
    return dedupeAgencies([...savedAgencies, ...mockAgencies.map(normalizeAgency)]);
  } catch {
    return mockAgencies.map(normalizeAgency);
  }
}

function saveLocalAgency(input: AgencyInput): Agency {
  const createdAgency = normalizeAgency({
    ...input,
    id: `agency-${Date.now()}`,
    vehicleCount: input.vehicleCount ?? 0,
    riskStatus: input.riskStatus ?? 'low',
    createdAt: new Date().toISOString(),
  });

  if (typeof window !== 'undefined') {
    const agencies = dedupeAgencies([createdAgency, ...readLocalAgencies()]);
    const localOnlyAgencies = agencies.filter(
      (agency) => !mockAgencies.some((mockAgency) => mockAgency.email.toLowerCase() === agency.email.toLowerCase())
    );
    window.localStorage.setItem(localAgencyStorageKey, JSON.stringify(localOnlyAgencies));
  }

  return createdAgency;
}

async function getSupabaseAgencies(): Promise<Agency[]> {
  const session = await ensureActiveSession();
  if (!session?.access_token || !session.user?.id) {
    throw new Error('Sign in before reading agencies from Supabase.');
  }
  const currentAgencyId = await getCurrentAgencyId();
  const path = await withAgencyScope('agencies?select=id,name,email,phone,location,vehicle_count,risk_status,created_at&order=created_at.desc', 'id');

  logSupabaseDebug('Fetching agencies from public.agencies.', {
    operation: 'read',
    table: 'public.agencies',
    method: 'GET',
    currentUserId: session.user.id,
    currentAgencyId,
    path,
    fallbackUsed: false,
  });

  const rows = await supabaseRequest<Record<string, unknown>[]>(path, {
    authToken: session.access_token,
    useServiceRole: false,
  });

  logAgencyDev('Supabase agencies read response received.', {
    currentUserId: session.user.id,
    currentAgencyId,
    rowCount: rows.length,
    fallbackUsed: false,
  });

  return rows.map(normalizeAgency);
}

async function getRequiredAgencyCreationSession(session?: AuthSession | null) {
  const activeSession = session || await ensureActiveSession();

  if (!activeSession?.access_token || !activeSession.user?.id) {
    throw new Error('Sign in before creating an agency. Supabase requires an authenticated user for agency onboarding.');
  }

  return activeSession;
}

async function createSupabaseAgency(input: AgencyInput, session?: AuthSession | null): Promise<Agency> {
  const activeSession = await getRequiredAgencyCreationSession(session);

  logSupabaseDebug('Inserting agency into public.agencies.', {
    operation: 'create',
    table: 'public.agencies',
    method: 'POST',
    email: input.email.trim(),
    authenticated: true,
    authUserId: activeSession.user.id,
    includesCreatedBy: true,
    includesSessionToken: Boolean(activeSession.access_token),
  });

  const rows = await supabaseRequest<Record<string, unknown>[]>('agencies', {
    method: 'POST',
    prefer: 'return=representation',
    authToken: activeSession.access_token,
    useServiceRole: false,
    body: JSON.stringify({
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      location: input.location.trim(),
      vehicle_count: input.vehicleCount ?? 0,
      risk_status: input.riskStatus ?? 'low',
      created_by: activeSession.user.id,
    }),
  });

  return normalizeAgency(rows[0] || input);
}

export async function createAgencyForAuthenticatedOnboarding(input: AgencyInput): Promise<Agency> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured. Authenticated agency onboarding requires Supabase.');
  }

  const session = await ensureActiveSession();
  if (!session) {
    throw new Error('You must be signed in before creating an agency.');
  }
  if (!session.user?.id || !session.access_token) {
    throw new Error('Your Supabase session is incomplete. Please sign in again before creating an agency.');
  }
  const currentAgencyId = await getCurrentAgencyId();

  logSupabaseDebug('Creating onboarding agency through secure server API.', {
    operation: 'create',
    route: '/api/onboarding/create-agency',
    authenticated: true,
    authUserId: session.user.id,
    currentUserId: session.user.id,
    currentAgencyId,
    payload: {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      location: input.location.trim(),
      vehicle_count: input.vehicleCount ?? 0,
      risk_status: input.riskStatus ?? 'low',
    },
    fallbackUsed: false,
  });

  let response: Response;
  try {
    response = await fetch('/api/onboarding/create-agency', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });
  } catch (error) {
    logAgencyDev('Secure agency API request failed before response.', {
      currentUserId: session.user.id,
      fallbackUsed: false,
      error: getSupabaseErrorMessage(error),
    });
    throw new Error(`Agency onboarding request failed: ${getSupabaseErrorMessage(error)}`);
  }

  const result = await response.json().catch(() => ({})) as OnboardingCreateAgencyResponse;

  logAgencyDev('Secure agency API response received.', {
    currentUserId: session.user.id,
    status: response.status,
    ok: response.ok,
    agencyId: typeof result.agency?.id === 'string' ? result.agency.id : null,
    error: result.error,
    fallbackUsed: false,
  });

  if (!response.ok || !result.success || !result.agency) {
    throw new Error(result.error || `Agency onboarding failed with ${response.status} ${response.statusText}.`);
  }

  setAgencyPersistenceStatus({
    source: 'supabase',
    operation: 'create',
    fallbackUsed: false,
    message: 'Agency saved through secure onboarding API and linked to the authenticated user profile.',
  });

  return normalizeAgency(result.agency);
}

export async function getAgencies(): Promise<Agency[]> {
  if (isSupabaseConfigured()) {
    const session = await ensureActiveSession();

    try {
      const agencies = await getSupabaseAgencies();
      setAgencyPersistenceStatus({
        source: 'supabase',
        operation: 'read',
        fallbackUsed: false,
        message: 'Agencies loaded from Supabase public.agencies.',
      });
      return agencies;
    } catch (error) {
      const errorMessage = getSupabaseErrorMessage(error);
      logAgencyDev('Supabase agency read failed.', {
        currentUserId: session?.user.id || null,
        fallbackUsed: !session,
        error: errorMessage,
      });
      setAgencyPersistenceStatus({
        source: session ? 'supabase' : 'localStorage',
        operation: 'read',
        fallbackUsed: !session,
        message: session
          ? 'Supabase agency read failed for the authenticated user.'
          : 'Supabase read failed without an authenticated session, so agencies were loaded from localStorage/mock data.',
        error: errorMessage,
      });

      if (session) {
        throw new Error(errorMessage);
      }
    }
  } else {
    logSupabaseFallback('Supabase is not configured for agency reads');
    setAgencyPersistenceStatus({
      source: 'localStorage',
      operation: 'read',
      fallbackUsed: true,
      message: 'Supabase env vars are not loaded in the running app, so agencies were loaded from localStorage/mock data.',
    });
  }

  return readLocalAgencies();
}

export async function createAgency(input: AgencyInput): Promise<Agency> {
  if (isSupabaseConfigured()) {
    const session = await ensureActiveSession();

    if (!session) {
      const message = 'Sign in before creating an agency in Supabase.';
      setAgencyPersistenceStatus({
        source: 'supabase',
        operation: 'create',
        fallbackUsed: false,
        message,
        error: message,
      });
      throw new Error(message);
    }

    try {
      const agency = await createAgencyForAuthenticatedOnboarding(input);
      setAgencyPersistenceStatus({
        source: 'supabase',
        operation: 'create',
        fallbackUsed: false,
        message: 'Agency saved through secure Supabase onboarding API.',
      });
      return agency;
    } catch (error) {
      const errorMessage = getSupabaseErrorMessage(error);
      logAgencyDev('Authenticated agency creation failed.', {
        currentUserId: session.user.id,
        fallbackUsed: false,
        error: errorMessage,
      });
      setAgencyPersistenceStatus({
        source: 'supabase',
        operation: 'create',
        fallbackUsed: false,
        message: 'Supabase agency create failed for the authenticated user.',
        error: errorMessage,
      });
      throw new Error(errorMessage);
    }
  } else {
    logSupabaseFallback('Supabase is not configured for agency creation');
    setAgencyPersistenceStatus({
      source: 'localStorage',
      operation: 'create',
      fallbackUsed: true,
      message: 'Supabase env vars are not loaded in the running app, so the agency was saved locally instead.',
    });
  }

  return saveLocalAgency(input);
}

export async function getAgencyNames(): Promise<string[]> {
  const agencies = await getAgencies();
  const names = agencies.map((agency) => agency.name).filter(Boolean);
  return Array.from(new Set(names));
}
