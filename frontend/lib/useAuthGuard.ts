'use client';

import { useEffect, useState } from 'react';
import type { UserProfile } from './auth';
import { ensureActiveSession, getCurrentUserProfile, isAuthConfigured } from './auth';

type AuthGuardOptions = {
  requireAgency?: boolean;
};

type AuthGuardState = {
  loading: boolean;
  allowed: boolean;
  profile: UserProfile | null;
  message: string;
};

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  const redirect = `${window.location.pathname}${window.location.search}`;
  window.location.href = `/?redirect=${encodeURIComponent(redirect)}`;
}

export function useAuthGuard(options: AuthGuardOptions = {}) {
  const [state, setState] = useState<AuthGuardState>({
    loading: true,
    allowed: false,
    profile: null,
    message: 'Checking secure FleetGuardAI session...',
  });

  useEffect(() => {
    let active = true;

    async function checkAuth() {
      if (!isAuthConfigured()) {
        if (!active) return;
        setState({
          loading: false,
          allowed: true,
          profile: null,
          message: 'Supabase Auth is not configured; local fallback mode is active.',
        });
        return;
      }

      const session = await ensureActiveSession();
      if (!session) {
        if (!active) return;
        setState({
          loading: false,
          allowed: false,
          profile: null,
          message: 'Your session expired. Redirecting to sign in...',
        });
        redirectToLogin();
        return;
      }

      try {
        let profile = await getCurrentUserProfile();
        if (!profile) {
          if (!active) return;
          setState({
            loading: false,
            allowed: !options.requireAgency,
            profile: null,
            message: 'Account exists but no agency profile is linked yet.',
          });
          if (options.requireAgency && typeof window !== 'undefined') window.location.href = '/onboarding/agency';
          return;
        }

        if (options.requireAgency && !profile.agencyId) {
          if (!active) return;
          setState({
            loading: false,
            allowed: false,
            profile,
            message: 'Finish agency onboarding before opening the dashboard.',
          });
          if (typeof window !== 'undefined') window.location.href = '/onboarding/agency';
          return;
        }

        if (!active) return;
        setState({
          loading: false,
          allowed: true,
          profile,
          message: 'Session verified.',
        });
      } catch (error) {
        console.warn('FleetGuardAI auth guard failed.', error);
        if (!active) return;
        setState({
          loading: false,
          allowed: false,
          profile: null,
          message: 'Unable to verify this session. Redirecting to sign in...',
        });
        redirectToLogin();
      }
    }

    checkAuth();

    return () => {
      active = false;
    };
  }, [options.requireAgency]);

  return state;
}
