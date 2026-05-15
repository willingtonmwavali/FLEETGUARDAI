'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { Agency } from '../../../lib/agencies';
import { getAgencyNames } from '../../../lib/agencies';
import type { VehicleCondition, VehicleInput } from '../../../lib/vehicles';
import { saveVehicle } from '../../../lib/vehicles';
import { useAuthGuard } from '../../../lib/useAuthGuard';
import styles from '../onboarding.module.css';

type VehicleOnboardingForm = {
  vehicleName: string;
  plateNumber: string;
  agency: string;
  mileage: string;
  brakeCondition: VehicleCondition;
  tireCondition: VehicleCondition;
  batteryAge: string;
};

const onboardingAgencyStorageKey = 'fleetguard_onboarding_agency';

const emptyVehicleForm: VehicleOnboardingForm = {
  vehicleName: '',
  plateNumber: '',
  agency: '',
  mileage: '0',
  brakeCondition: 'good',
  tireCondition: 'good',
  batteryAge: '6',
};

function readOnboardingAgency(): Agency | null {
  if (typeof window === 'undefined') return null;

  try {
    const parsed = JSON.parse(window.localStorage.getItem(onboardingAgencyStorageKey) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function parseNonNegativeNumber(value: string, fallback = 0) {
  const trimmedValue = value.trim();
  if (!trimmedValue) return { valid: true, value: fallback };

  const parsedValue = Number(trimmedValue);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return { valid: false, value: fallback };
  }

  return { valid: true, value: parsedValue };
}

function toVehicleCondition(value: string): VehicleCondition {
  if (value === 'fair' || value === 'poor') return value;
  return 'good';
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function AddFirstVehicleOnboardingPage() {
  const [form, setForm] = useState<VehicleOnboardingForm>(emptyVehicleForm);
  const [createdAgency, setCreatedAgency] = useState<Agency | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const auth = useAuthGuard({ requireAgency: true });

  useEffect(() => {
    if (auth.loading || !auth.allowed) return undefined;

    let active = true;
    const agency = readOnboardingAgency();
    const preferredAgency = agency?.name || '';

    if (agency) {
      setCreatedAgency(agency);
      setForm((current) => ({
        ...current,
        agency: preferredAgency,
      }));
    }

    getAgencyNames()
      .then((names) => {
        if (!active) return;
        const options = Array.from(new Set([preferredAgency, ...names].filter(Boolean)));
        setForm((current) => ({
          ...current,
          agency: current.agency || options[0] || 'Demo Agency',
        }));
      })
      .catch(() => {
        if (!active) return;
        setForm((current) => ({
          ...current,
          agency: current.agency || preferredAgency || 'Demo Agency',
        }));
      });

    return () => {
      active = false;
    };
  }, [auth.loading, auth.allowed]);

  const agencyLabel = useMemo(() => {
    if (createdAgency?.name) return createdAgency.name;
    if (form.agency) return form.agency;
    return 'your agency';
  }, [createdAgency, form.agency]);

  const updateForm = (field: keyof VehicleOnboardingForm, value: string) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const validateForm = () => {
    const mileage = parseNonNegativeNumber(form.mileage);
    const batteryAge = parseNonNegativeNumber(form.batteryAge);

    if (!form.vehicleName.trim()) return 'Add the vehicle name or model.';
    if (!form.plateNumber.trim()) return 'Add the vehicle plate number.';
    if (!mileage.valid) return 'Mileage must be zero or a positive number.';
    if (!batteryAge.valid) return 'Battery age must be zero or a positive number.';

    return '';
  };

  const submitVehicle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const validationMessage = validateForm();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    const mileage = parseNonNegativeNumber(form.mileage);
    const batteryAge = parseNonNegativeNumber(form.batteryAge);

    const vehicleInput: VehicleInput = {
      vehicleName: form.vehicleName.trim(),
      plateNumber: form.plateNumber.trim(),
      agency: form.agency.trim() || createdAgency?.name || 'Demo Agency',
      mileage: mileage.value,
      lastServiceDate: getTodayDate(),
      brakeCondition: form.brakeCondition,
      tireCondition: form.tireCondition,
      batteryAge: batteryAge.value,
      vehicleAge: 0,
      driverComplaint: 'None',
    };

    setSaving(true);

    try {
      await saveVehicle(vehicleInput);
      setSuccess('First vehicle saved. Opening your dashboard...');
      window.setTimeout(() => {
        window.location.href = '/dashboard';
      }, 650);
    } catch {
      setError('We could not save this vehicle yet. Please review the details and try again.');
      setSaving(false);
    }
  };

  if (auth.loading || !auth.allowed) {
    return (
      <main className={styles.onboardingPage}>
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <p className={styles.cardKicker}>Secure setup</p>
            <h2>{auth.loading ? 'Checking session' : 'Agency access required'}</h2>
            <p>{auth.message}</p>
          </div>
        </section>
      </main>
    );
  }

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
              <p className={styles.brandMeta}>First vehicle setup</p>
            </div>
          </div>

          <p className={styles.eyebrow}>Step-based setup</p>
          <h1>Add your first vehicle.</h1>
          <p className={styles.brandText}>
            Connect a first asset to {agencyLabel} so the dashboard can begin calculating maintenance risk and local fleet totals immediately.
          </p>
        </div>

        <form className={styles.card} onSubmit={submitVehicle}>
          <div className={styles.progressHeader}>
            <div className={styles.stepMeta}>
              <span className={styles.stepPill}>Step 2 of 2</span>
              <span className={styles.stepLabel}>Add First Vehicle</span>
            </div>
            <div className={styles.progressTrack}>
              <div className={styles.progressFillFull} />
            </div>
          </div>

          <div className={styles.cardHeader}>
            <p className={styles.cardKicker}>Fleet seed</p>
            <h2>Add First Vehicle</h2>
            <p>A quick baseline is enough. FleetGuardAI will refine the risk profile as more maintenance data arrives.</p>
          </div>

          <div className={styles.formGrid}>
            {error && <div className={styles.errorBox}>{error}</div>}
            {success && <div className={styles.successBox}>{success}</div>}

            <label className={styles.field}>
              <span>Vehicle name</span>
              <input
                value={form.vehicleName}
                onChange={(event) => updateForm('vehicleName', event.target.value)}
                placeholder="Toyota Hilux"
                disabled={saving}
              />
              <small className={styles.fieldHint}>Use the name your team recognizes on inspection sheets.</small>
            </label>

            <div className={styles.formGridTwo}>
              <label className={styles.field}>
                <span>Plate number</span>
                <input
                  value={form.plateNumber}
                  onChange={(event) => updateForm('plateNumber', event.target.value)}
                  placeholder="KDA234A"
                  disabled={saving}
                />
                <small className={styles.fieldHint}>Spaces are fine. The dashboard normalizes plates when matching WhatsApp messages.</small>
              </label>

              <label className={styles.field}>
                <span>Mileage</span>
                <input
                  value={form.mileage}
                  onChange={(event) => updateForm('mileage', event.target.value)}
                  min="0"
                  type="number"
                  disabled={saving}
                />
                <small className={styles.fieldHint}>Default is 0 km for a newly onboarded vehicle.</small>
              </label>
            </div>

            <div className={styles.formGridTwo}>
              <label className={styles.field}>
                <span>Brake condition</span>
                <select
                  value={form.brakeCondition}
                  onChange={(event) => updateForm('brakeCondition', toVehicleCondition(event.target.value))}
                  disabled={saving}
                >
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="poor">Poor</option>
                </select>
                <small className={styles.fieldHint}>Pre-filled as good. Change it if inspection says otherwise.</small>
              </label>

              <label className={styles.field}>
                <span>Tire condition</span>
                <select
                  value={form.tireCondition}
                  onChange={(event) => updateForm('tireCondition', toVehicleCondition(event.target.value))}
                  disabled={saving}
                >
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="poor">Poor</option>
                </select>
                <small className={styles.fieldHint}>Tire condition feeds the first risk estimate.</small>
              </label>
            </div>

            <label className={styles.field}>
              <span>Battery age</span>
              <input
                value={form.batteryAge}
                onChange={(event) => updateForm('batteryAge', event.target.value)}
                min="0"
                type="number"
                disabled={saving}
              />
              <small className={styles.fieldHint}>Pre-filled at 6 months. Use 0 for a new battery.</small>
            </label>

            <div className={styles.summaryPanel}>
              Connected agency: <strong>{agencyLabel}</strong>. Service date, vehicle age, and driver complaint are safely defaulted for this guided setup.
            </div>
          </div>

          <div className={styles.actions}>
            <button className={styles.primaryButton} type="submit" disabled={saving}>
              {saving ? <span className={styles.loadingText}>Saving vehicle</span> : 'Finish setup'}
            </button>
            <a className={styles.ghostButton} href="/dashboard">
              Skip
            </a>
          </div>
        </form>
      </section>
    </main>
  );
}
