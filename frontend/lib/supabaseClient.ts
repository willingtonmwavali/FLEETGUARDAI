const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const authSessionStorageKey = 'fleetguard_supabase_auth_session';

export type SupabaseQueryInit = RequestInit & {
  prefer?: string;
  authToken?: string;
  useServiceRole?: boolean;
};

export type SupabaseRuntimeStatus = {
  configured: boolean;
  urlLoaded: boolean;
  anonKeyLoaded: boolean;
  serviceRoleLoaded: boolean;
  urlHost: string;
};

function isDevelopment() {
  return process.env.NODE_ENV !== 'production';
}

function getSupabaseHost() {
  if (!supabaseUrl) return 'missing';

  try {
    return new URL(supabaseUrl).host;
  } catch {
    return 'invalid-url';
  }
}

export function isSupabaseConfigured() {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseRuntimeStatus(): SupabaseRuntimeStatus {
  return {
    configured: isSupabaseConfigured(),
    urlLoaded: Boolean(supabaseUrl),
    anonKeyLoaded: Boolean(supabaseAnonKey),
    serviceRoleLoaded: Boolean(supabaseServiceRoleKey),
    urlHost: getSupabaseHost(),
  };
}

export function getSupabaseErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;

  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown Supabase error';
  }
}

export function logSupabaseDebug(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;
  console.info(`[FleetGuardAI Supabase] ${message}`, {
    runtime: getSupabaseRuntimeStatus(),
    ...(details || {}),
  });
}

export function logSupabaseFallback(operation: string, error?: unknown) {
  if (!isDevelopment()) return;
  console.warn(`[FleetGuardAI Supabase] ${operation}; using localStorage/mock fallback.`, {
    runtime: getSupabaseRuntimeStatus(),
    error: error ? getSupabaseErrorMessage(error) : undefined,
  });
}

export function getSupabaseConfig() {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  return {
    url: supabaseUrl.replace(/\/$/, ''),
    anonKey: supabaseAnonKey,
    serviceRoleKey: supabaseServiceRoleKey,
  };
}

function getStoredAccessToken() {
  if (typeof window === 'undefined') return '';

  try {
    const session = JSON.parse(window.localStorage.getItem(authSessionStorageKey) || 'null');
    return typeof session?.access_token === 'string' ? session.access_token : '';
  } catch {
    return '';
  }
}

function getRequestKey(anonKey: string, useServiceRole?: boolean) {
  if (typeof window !== 'undefined') return anonKey;
  if (useServiceRole === false) return anonKey;
  return supabaseServiceRoleKey || anonKey;
}

export async function supabaseRequest<T>(path: string, init: SupabaseQueryInit = {}): Promise<T> {
  const { url, anonKey } = getSupabaseConfig();
  const { prefer, authToken, useServiceRole, ...requestInit } = init;
  const method = String(requestInit.method || 'GET').toUpperCase();
  const requestKey = getRequestKey(anonKey, useServiceRole);
  const bearerToken =
    authToken ||
    (typeof window !== 'undefined' ? getStoredAccessToken() : '') ||
    requestKey;
  let response: Response;

  try {
    response = await fetch(`${url}/rest/v1/${path}`, {
      ...requestInit,
      headers: {
        apikey: requestKey,
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json',
        'Accept-Profile': 'public',
        ...(requestInit.body ? { 'Content-Type': 'application/json', 'Content-Profile': 'public' } : {}),
        ...(prefer ? { Prefer: prefer } : {}),
        ...(requestInit.headers || {}),
      },
      cache: 'no-store',
    });
  } catch (error) {
    const message = `Supabase network request failed for ${method} /rest/v1/${path}: ${getSupabaseErrorMessage(error)}`;
    if (isDevelopment()) {
      console.error(`[FleetGuardAI Supabase] ${message}`, {
        runtime: getSupabaseRuntimeStatus(),
      });
    }
    throw new Error(message);
  }

  if (!response.ok) {
    const message = await response.text();
    const errorMessage = `Supabase request failed for ${method} /rest/v1/${path} (${response.status} ${response.statusText}): ${message}`;
    if (isDevelopment()) {
      console.error(`[FleetGuardAI Supabase] ${errorMessage}`, {
        runtime: getSupabaseRuntimeStatus(),
      });
    }
    throw new Error(errorMessage);
  }

  if (response.status === 204) return undefined as T;

  const responseText = await response.text();
  if (!responseText) return undefined as T;
  return JSON.parse(responseText) as T;
}

export function encodeEq(value: string | number) {
  return encodeURIComponent(String(value));
}
