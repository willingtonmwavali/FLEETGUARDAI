import { encodeEq, getSupabaseConfig, isSupabaseConfigured, supabaseRequest } from './supabaseClient';

export type FleetGuardRole = 'admin' | 'agency_manager' | 'mechanic' | 'viewer';

export type AuthUser = {
  id: string;
  email: string;
};

export type AuthSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  token_type?: string;
  user: AuthUser;
};

export type UserProfile = {
  id: string;
  email: string;
  agencyId: string | null;
  role: FleetGuardRole;
  createdAt: string;
};

type AuthResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  token_type?: string;
  user?: {
    id?: string;
    email?: string;
  };
  error?: string;
  error_description?: string;
  msg?: string;
};

export const authSessionStorageKey = 'fleetguard_supabase_auth_session';

function canUseWindow() {
  return typeof window !== 'undefined';
}

function getAuthHeaders(accessToken?: string) {
  const { anonKey } = getSupabaseConfig();

  return {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken || anonKey}`,
    'Content-Type': 'application/json',
  };
}

function getAuthErrorMessage(payload: AuthResponse, fallback: string) {
  return payload.error_description || payload.error || payload.msg || fallback;
}

async function authRequest(path: string, init: RequestInit = {}, accessToken?: string) {
  const { url } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    ...init,
    headers: {
      ...getAuthHeaders(accessToken),
      ...(init.headers || {}),
    },
    cache: 'no-store',
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) as AuthResponse : {};

  if (!response.ok) {
    throw new Error(getAuthErrorMessage(payload, `Supabase Auth request failed: ${response.status}`));
  }

  return payload;
}

function normalizeSession(payload: AuthResponse): AuthSession | null {
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id) return null;

  const expiresAt = payload.expires_at || Math.floor(Date.now() / 1000) + Number(payload.expires_in || 3600);

  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: expiresAt,
    token_type: payload.token_type,
    user: {
      id: payload.user.id,
      email: payload.user.email || '',
    },
  };
}

export function getStoredAuthSession(): AuthSession | null {
  if (!canUseWindow()) return null;

  try {
    const parsed = JSON.parse(window.localStorage.getItem(authSessionStorageKey) || 'null');
    return parsed && typeof parsed.access_token === 'string' ? parsed as AuthSession : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession) {
  if (!canUseWindow()) return session;
  window.localStorage.setItem(authSessionStorageKey, JSON.stringify(session));
  return session;
}

export function clearAuthSession() {
  if (!canUseWindow()) return;
  window.localStorage.removeItem(authSessionStorageKey);
}

export function isAuthConfigured() {
  return isSupabaseConfigured();
}

export function isSessionExpired(session: AuthSession | null, skewSeconds = 60) {
  if (!session) return true;
  return session.expires_at <= Math.floor(Date.now() / 1000) + skewSeconds;
}

export async function signInWithPassword(email: string, password: string) {
  const payload = await authRequest('token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const session = normalizeSession(payload);
  if (!session) throw new Error('Supabase Auth did not return a session.');
  return saveAuthSession(session);
}

export async function signUpWithPassword(email: string, password: string) {
  const payload = await authRequest('signup', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const session = normalizeSession(payload);
  if (session) saveAuthSession(session);
  return session;
}

export async function refreshAuthSession(session = getStoredAuthSession()) {
  if (!session?.refresh_token) return null;

  const payload = await authRequest('token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  const nextSession = normalizeSession(payload);
  if (!nextSession) return null;
  return saveAuthSession(nextSession);
}

export async function ensureActiveSession() {
  if (!isAuthConfigured()) return null;
  const session = getStoredAuthSession();
  if (!session) return null;
  if (!isSessionExpired(session)) return session;

  try {
    return await refreshAuthSession(session);
  } catch {
    clearAuthSession();
    return null;
  }
}

export async function signOut() {
  const session = getStoredAuthSession();

  try {
    if (session?.access_token) {
      await authRequest('logout', { method: 'POST' }, session.access_token);
    }
  } finally {
    clearAuthSession();
  }
}

function normalizeUserProfile(row: Record<string, unknown>): UserProfile {
  const role = row.role === 'admin' || row.role === 'mechanic' || row.role === 'viewer'
    ? row.role
    : 'agency_manager';

  return {
    id: String(row.id || ''),
    email: String(row.email || ''),
    agencyId: typeof row.agency_id === 'string' ? row.agency_id : null,
    role,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export async function getCurrentUserProfile() {
  const session = await ensureActiveSession();
  if (!session) return null;

  const rows = await supabaseRequest<Record<string, unknown>[]>(
    `users?id=eq.${encodeEq(session.user.id)}&select=id,email,agency_id,role,created_at&limit=1`,
    { authToken: session.access_token, useServiceRole: false }
  );

  return rows[0] ? normalizeUserProfile(rows[0]) : null;
}

export async function upsertCurrentUserProfile(input: {
  agencyId?: string | null;
  role?: FleetGuardRole;
}) {
  const session = await ensureActiveSession();
  if (!session) throw new Error('Sign in before creating a FleetGuardAI user profile.');

  const rows = await supabaseRequest<Record<string, unknown>[]>('users?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    authToken: session.access_token,
    useServiceRole: false,
    body: JSON.stringify({
      id: session.user.id,
      email: session.user.email,
      agency_id: input.agencyId || null,
      role: input.role || 'agency_manager',
    }),
  });

  return normalizeUserProfile(rows[0] || {
    id: session.user.id,
    email: session.user.email,
    agency_id: input.agencyId || null,
    role: input.role || 'agency_manager',
  });
}

export async function linkCurrentUserToAgency(agencyId: string, role: FleetGuardRole = 'agency_manager') {
  return upsertCurrentUserProfile({ agencyId, role });
}
