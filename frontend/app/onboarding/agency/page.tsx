'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { Agency, AgencyInput } from '../../../lib/agencies';
import { createAgency, createAgencyForAuthenticatedOnboarding } from '../../../lib/agencies';
import { ensureActiveSession, getStoredAuthSession, isAuthConfigured, signUpWithPassword } from '../../../lib/auth';
import styles from '../onboarding.module.css';

type AgencyOnboardingForm = {
  name: string;
  email: string;
  phone: string;
  location: string;
  fleetSize: string;
  password: string;
};

const emptyAgencyForm: AgencyOnboardingForm = {
  name: '',
  email: '',
  phone: '',
  location: '',
  fleetSize: '',
  password: '',
};

const onboardingAgencyStorageKey = 'fleetguard_onboarding_agency';

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function parseFleetSize(value: string) {
  const trimmedValue = value.trim();
  if (!trimmedValue) return { valid: true, value: 0 };

  const parsedValue = Number(trimmedValue);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return { valid: false, value: 0 };
  }

  return { valid: true, value: Math.floor(parsedValue) };
}

function saveOnboardingAgency(agency: Agency) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(onboardingAgencyStorageKey, JSON.stringify(agency));
}

export default function CreateAgencyOnboardingPage() {
  const [form, setForm] = useState<AgencyOnboardingForm>(emptyAgencyForm);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [authSessionResolved, setAuthSessionResolved] = useState(false);
  const [hasExistingSession, setHasExistingSession] = useState(false);

  useEffect(() => {
    setHasExistingSession(Boolean(getStoredAuthSession()));
    setAuthSessionResolved(true);
  }, []);

  const requiresSignupPassword = useMemo(
    () => isAuthConfigured() && authSessionResolved && !hasExistingSession,
    [authSessionResolved, hasExistingSession]
  );

  const updateForm = (field: keyof AgencyOnboardingForm, value: string) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const validateForm = () => {
    const name = form.name.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const location = form.location.trim();
    const fleetSize = parseFleetSize(form.fleetSize);
    const password = form.password.trim();

    if (!name) return 'Add the agency name so FleetGuardAI knows who owns the fleet.';
    if (isAuthConfigured() && !email) return 'Add an email address to create your secure FleetGuardAI account.';
    if (!email && !phone) return 'Add at least one contact method: email or phone.';
    if (email && !isValidEmail(email)) return 'Enter a valid email address or leave email blank and use phone.';
    if (!location) return 'Add the agency location so vehicles can be grouped by region.';
    if (!fleetSize.valid) return 'Fleet size can be blank, zero, or any positive whole number.';
    if (isAuthConfigured() && !authSessionResolved) return 'Preparing secure session state. Please try again.';
    if (requiresSignupPassword && password.length < 6) return 'Use a password with at least 6 characters.';
    if (isAuthConfigured() && password && password.length < 6) return 'Use a password with at least 6 characters.';

    return '';
  };

  const submitAgency = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const validationMessage = validateForm();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    const fleetSize = parseFleetSize(form.fleetSize);
    const agencyInput: AgencyInput = {
      name: form.name.trim(),
      email: form.email.trim() || 'No email provided',
      phone: form.phone.trim() || 'No phone provided',
      location: form.location.trim(),
      vehicleCount: fleetSize.value,
      riskStatus: 'low',
    };

    setSaving(true);

    try {
      let createdAgency: Agency;

      if (isAuthConfigured()) {
        const session = await ensureActiveSession();
        if (!session) {
          if (!agencyInput.email || agencyInput.email === 'No email provided') {
            setError('Add an email address to create your secure account.');
            setSaving(false);
            return;
          }

          const createdSession = await signUpWithPassword(agencyInput.email, form.password);
          if (!createdSession) {
            setSuccess('Account created. Check your email to confirm access, then return to onboarding.');
            setSaving(false);
            return;
          }

          setHasExistingSession(true);
        }

        createdAgency = await createAgencyForAuthenticatedOnboarding(agencyInput);
      } else {
        createdAgency = await createAgency(agencyInput);
      }

      saveOnboardingAgency(createdAgency);
      setSuccess('Agency saved and linked. Opening your dashboard...');
      window.setTimeout(() => {
        window.location.href = '/dashboard';
      }, 650);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'We could not save this agency yet. Please check the details and try again.');
      setSaving(false);
    }
  };

  return (
    <main className={styles.onboardingPage}>
      <div className={styles.gridLayer} />
      <div className={styles.scanLine} />

      <section className={styles.shell}>
        <div className={styles.brandPanel}>
          <div className={styles.logoRow}>
            <div className={styles.logoAura}>
              <img className={styles.logoMark} src="/fleetguard_logo.jpeg" alt="FleetGuardAI" />
            </div>
            <div>
              <p className={styles.brandName}>FleetGuardAI</p>
              <p className={styles.brandMeta}>Agency onboarding</p>
            </div>
          </div>

          <p className={styles.eyebrow}>Step-based setup</p>
          <h1>Create your command center.</h1>
          <p className={styles.brandText}>
            Start with the agency profile, then add the first vehicle so maintenance risk, fraud signals, and WhatsApp alerts have a clean fleet context.
          </p>
        </div>

        <form className={styles.card} onSubmit={submitAgency}>
          <div className={styles.progressHeader}>
            <div className={styles.stepMeta}>
              <span className={styles.stepPill}>Step 1 of 2</span>
              <span className={styles.stepLabel}>Create Agency</span>
            </div>
            <div className={styles.progressTrack}>
              <div className={styles.progressFillHalf} />
            </div>
          </div>

          <div className={styles.cardHeader}>
            <p className={styles.cardKicker}>Agency profile</p>
            <h2>Create Agency</h2>
            <p>Use the main operating name and a reachable contact for onboarding alerts.</p>
          </div>

          <div className={styles.formGrid}>
            {error && <div className={styles.errorBox}>{error}</div>}
            {success && <div className={styles.successBox}>{success}</div>}

            <label className={styles.field}>
              <span>Agency name</span>
              <input
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                placeholder="Lipri Safaris"
                autoComplete="organization"
                disabled={saving}
              />
            </label>

            <div className={styles.formGridTwo}>
              <label className={styles.field}>
                <span>Email</span>
                <input
                  value={form.email}
                  onChange={(event) => updateForm('email', event.target.value)}
                  placeholder="ops@agency.com"
                  type="email"
                  autoComplete="email"
                  disabled={saving}
                />
              </label>

              <label className={styles.field}>
                <span>Phone</span>
                <input
                  value={form.phone}
                  onChange={(event) => updateForm('phone', event.target.value)}
                  placeholder="+254 700 000 000"
                  autoComplete="tel"
                  disabled={saving}
                />
              </label>
            </div>

            {requiresSignupPassword && (
              <label className={styles.field}>
                <span>Account password</span>
                <input
                  value={form.password}
                  onChange={(event) => updateForm('password', event.target.value)}
                  placeholder="Minimum 6 characters"
                  type="password"
                  autoComplete="new-password"
                  disabled={saving}
                />
                <small className={styles.fieldHint}>This creates the secure login for this agency owner.</small>
              </label>
            )}

            <label className={styles.field}>
              <span>Location</span>
              <input
                value={form.location}
                onChange={(event) => updateForm('location', event.target.value)}
                placeholder="Nairobi"
                autoComplete="address-level2"
                disabled={saving}
              />
            </label>

            <label className={styles.field}>
              <span>Fleet size</span>
              <input
                value={form.fleetSize}
                onChange={(event) => updateForm('fleetSize', event.target.value)}
                placeholder="Optional"
                min="0"
                type="number"
                disabled={saving}
              />
              <small className={styles.fieldHint}>Optional. Leave blank if you want to count vehicles as you add them.</small>
            </label>
          </div>

          <div className={styles.actions}>
            <button className={styles.primaryButton} type="submit" disabled={saving}>
              {saving ? <span className={styles.loadingText}>Saving agency</span> : 'Continue'}
            </button>
            <a className={styles.ghostButton} href="/">
              Back
            </a>
          </div>
        </form>
      </section>
    </main>
  );
}
