'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Agency,
  AgencyInput,
  RiskStatus,
  createAgency,
  getAgencies,
  getAgencyPersistenceStatus,
} from '../../lib/agencies';
import { applyLocalVehicleUpdates, getVehicles, normalizePlateNumber } from '../../lib/vehicles';
import { calculateBreakdownRisk } from '../../lib/maintenanceRisk';
import {
  buildComplianceReminderPreview,
  flattenCompliance,
  formatComplianceCountdown,
  getComplianceColor,
  getComplianceRecords,
  getComplianceSummary,
} from '../../lib/compliance';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { useAuthGuard } from '../../lib/useAuthGuard';
import SidebarNav from '../../components/SidebarNav';
import WhatsAppMark from '../../components/WhatsAppMark';
import styles from './agencies.module.css';

const emptyForm: AgencyInput = {
  name: '',
  email: '',
  phone: '',
  location: '',
  vehicleCount: 0,
  riskStatus: 'low',
};

const demoVehicles = [
  {
    id: 1,
    registration: 'KDA 123X',
    plate_number: 'KDA 123X',
    make: 'Toyota',
    model: 'Land Cruiser',
    agency: 'Demo Agency',
    health_score: 78,
    status: 'active',
    mileage: 45000,
    mileage_since_last_service: 45000,
    last_service: '2024-01-15',
    alerts_count: 1,
    brake_condition: 'fair',
    tire_condition: 'good',
    battery_age: 18,
    vehicle_age: 5,
    driver_complaint: 'None',
    created_at: '2026-04-12T08:30:00.000Z',
  },
  {
    id: 2,
    registration: 'KDB 456Y',
    plate_number: 'KDB 456Y',
    make: 'Toyota',
    model: 'Hilux',
    agency: 'Demo Agency',
    health_score: 92,
    status: 'active',
    mileage: 25000,
    mileage_since_last_service: 25000,
    last_service: '2024-02-10',
    alerts_count: 1,
    brake_condition: 'good',
    tire_condition: 'good',
    battery_age: 12,
    vehicle_age: 3,
    driver_complaint: 'None',
    created_at: '2026-04-18T09:15:00.000Z',
  },
  {
    id: 3,
    registration: 'KDC 789Z',
    plate_number: 'KDC 789Z',
    make: 'Nissan',
    model: 'Navara',
    agency: 'Demo Agency',
    health_score: 65,
    status: 'maintenance',
    mileage: 68000,
    mileage_since_last_service: 68000,
    last_service: '2023-12-20',
    alerts_count: 1,
    brake_condition: 'poor',
    tire_condition: 'fair',
    battery_age: 26,
    vehicle_age: 7,
    driver_complaint: 'Brake noise',
    created_at: '2026-04-22T10:45:00.000Z',
  },
];

const futureModules = [
  'Owner/Investor switcher',
  'Revenue split & payout table',
  'Fleet utilization heatmap',
  'Bulk status command center',
  'Document expiry tracker',
  'Maintenance queue',
];

function toText(value: unknown, fallback = 'N/A') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function toNumber(value: unknown, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function normalizeVehicle(vehicle: Record<string, unknown>, index = 0) {
  const name = toText(vehicle.name, '');
  const parts = name.split(/\s+/).filter(Boolean);

  return {
    id: vehicle.id ?? `vehicle-${index}`,
    registration: toText(vehicle.registration ?? vehicle.plate_number ?? vehicle.reg, 'Unregistered'),
    make: toText(vehicle.make, parts[0] || 'Vehicle'),
    model: toText(vehicle.model, parts.slice(1).join(' ') || 'Unknown model'),
    agency: toText(vehicle.agency ?? vehicle.agency_name, 'Unassigned'),
    status: toText(vehicle.status, 'active').toLowerCase(),
    health_score: Math.min(Math.max(toNumber(vehicle.health_score ?? vehicle.health, 80), 0), 100),
    mileage: Math.max(toNumber(vehicle.mileage ?? vehicle.current_mileage), 0),
    mileage_since_last_service: Math.max(toNumber(vehicle.mileage_since_last_service ?? vehicle.service_mileage ?? vehicle.mileage), 0),
    last_service: (vehicle.last_service ?? vehicle.last_service_date ?? null) as string | null,
    alerts_count: Math.max(toNumber(vehicle.alerts_count), 0),
    brake_condition: toText(vehicle.brake_condition, 'good'),
    tire_condition: toText(vehicle.tire_condition, 'good'),
    battery_age: Math.max(toNumber(vehicle.battery_age ?? vehicle.battery_age_months), 0),
    vehicle_age: Math.max(toNumber(vehicle.vehicle_age ?? vehicle.vehicle_age_years), 0),
    driver_complaint: toText(vehicle.driver_complaint, 'None'),
    created_at: toText(vehicle.created_at, new Date().toISOString()),
  };
}

function mergeVehicles(localVehicles: unknown[]) {
  const seen = new Set<string>();
  const vehicles = [...(Array.isArray(localVehicles) ? localVehicles : []), ...demoVehicles]
    .map((vehicle, index) => normalizeVehicle(vehicle as Record<string, unknown>, index))
    .filter((vehicle) => {
      const key = normalizePlateNumber(vehicle.registration) || String(vehicle.id).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  return applyLocalVehicleUpdates(vehicles);
}

function getVehicleRisk(vehicle: ReturnType<typeof normalizeVehicle>) {
  return calculateBreakdownRisk({
    mileageSinceLastService: vehicle.mileage_since_last_service,
    lastServiceDate: vehicle.last_service,
    brakeCondition: vehicle.brake_condition,
    tireCondition: vehicle.tire_condition,
    batteryAgeMonths: vehicle.battery_age,
    driverComplaint: vehicle.driver_complaint,
    vehicleAgeYears: vehicle.vehicle_age,
  });
}

function normalizeVehicleCount(value: string) {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
}

function formatDate(value?: string | null) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString();
}

function getRiskColor(risk: RiskStatus | 'critical') {
  if (risk === 'critical' || risk === 'high') return '#ef4444';
  if (risk === 'medium') return '#f59e0b';
  return '#9af044';
}

function getVehicleDetailsHref(vehicle: ReturnType<typeof normalizeVehicle>) {
  const key = normalizePlateNumber(vehicle.registration) || encodeURIComponent(String(vehicle.id));
  return `/dashboard/vehicles/${key}`;
}

function getAgencyVehicles(agency: Agency, vehicles: ReturnType<typeof normalizeVehicle>[]) {
  const agencyName = agency.name.trim().toLowerCase();
  return vehicles.filter((vehicle) => vehicle.agency.trim().toLowerCase() === agencyName);
}

function getAgencyStats(agency: Agency, vehicles: ReturnType<typeof normalizeVehicle>[]) {
  const agencyVehicles = getAgencyVehicles(agency, vehicles);
  const highRiskVehicles = agencyVehicles.filter((vehicle) => {
    const risk = getVehicleRisk(vehicle);
    return risk.level === 'high' || risk.level === 'critical' || vehicle.status === 'maintenance' || vehicle.alerts_count > 0;
  });

  const hasHighRisk = highRiskVehicles.some((vehicle) => {
    const risk = getVehicleRisk(vehicle);
    return risk.level === 'high' || risk.level === 'critical';
  });
  const hasMediumRisk = highRiskVehicles.length > 0 || agency.riskStatus === 'medium';

  return {
    vehicles: agencyVehicles,
    vehicleCount: agencyVehicles.length || agency.vehicleCount,
    activeAlerts: highRiskVehicles.length,
    riskStatus: (agency.riskStatus === 'high' || hasHighRisk ? 'high' : hasMediumRisk ? 'medium' : 'low') as RiskStatus,
  };
}

export default function AgenciesPage() {
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [vehicles, setVehicles] = useState<ReturnType<typeof normalizeVehicle>[]>([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState('');
  const [form, setForm] = useState<AgencyInput>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [persistenceStatus, setPersistenceStatus] = useState(() => getAgencyPersistenceStatus());
  const [complianceRecords, setComplianceRecords] = useState<Awaited<ReturnType<typeof getComplianceRecords>>>([]);
  const auth = useAuthGuard({ requireAgency: true });

  const loadData = async () => {
    setLoading(true);
    try {
      const agencyData = await getAgencies();
      setPersistenceStatus(getAgencyPersistenceStatus());
      const safeAgencies = Array.isArray(agencyData) ? agencyData : [];
      const vehicleData = await getVehicles();
      const nextVehicles = isSupabaseConfigured()
        ? (Array.isArray(vehicleData) ? vehicleData : []).map((vehicle, index) => normalizeVehicle(vehicle as Record<string, unknown>, index))
        : mergeVehicles(vehicleData);
      const nextCompliance = await getComplianceRecords(nextVehicles);
      setAgencies(safeAgencies);
      setVehicles(nextVehicles);
      setComplianceRecords(nextCompliance);
      setSelectedAgencyId((current) => current || safeAgencies[0]?.id || '');
      setError('');
    } catch (loadError) {
      setPersistenceStatus(getAgencyPersistenceStatus());
      const message = loadError instanceof Error ? loadError.message : 'Unable to load agencies.';

      if (isSupabaseConfigured()) {
        setAgencies([]);
        setVehicles([]);
        setComplianceRecords([]);
        setError(message);
      } else {
        const fallbackVehicles = mergeVehicles(await getVehicles());
        setAgencies([]);
        setVehicles(fallbackVehicles);
        setComplianceRecords(await getComplianceRecords(fallbackVehicles));
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (auth.loading || !auth.allowed) return undefined;

    loadData();

    const refreshOnFocus = () => loadData();
    const refreshOnStorage = (event: StorageEvent) => {
      if (!event.key || ['fleetguard_local_agencies', 'fleetguard_local_vehicles', 'fleetguard_vehicle_updates'].includes(event.key)) {
        loadData();
      }
    };

    window.addEventListener('focus', refreshOnFocus);
    window.addEventListener('storage', refreshOnStorage);

    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      window.removeEventListener('storage', refreshOnStorage);
    };
  }, [auth.loading, auth.allowed]);

  const agencyRows = useMemo(
    () => agencies.map((agency) => ({ agency, stats: getAgencyStats(agency, vehicles) })),
    [agencies, vehicles]
  );
  const selectedAgency = agencies.find((agency) => agency.id === selectedAgencyId) || agencies[0] || null;
  const selectedStats = selectedAgency ? getAgencyStats(selectedAgency, vehicles) : null;
  const complianceItems = useMemo(() => flattenCompliance(complianceRecords), [complianceRecords]);
  const complianceSummary = useMemo(() => getComplianceSummary(complianceRecords), [complianceRecords]);
  const selectedComplianceItems = useMemo(() => {
    if (!selectedAgency) return [];
    const agencyName = selectedAgency.name.trim().toLowerCase();
    return complianceItems.filter((item) => item.agency.trim().toLowerCase() === agencyName);
  }, [complianceItems, selectedAgency]);
  const totals = useMemo(
    () =>
      agencyRows.reduce(
        (acc, row) => {
          acc.vehicles += row.stats.vehicleCount;
          acc.alerts += row.stats.activeAlerts;
          acc.highRisk += row.stats.riskStatus === 'high' ? 1 : 0;
          return acc;
        },
        { vehicles: 0, alerts: 0, highRisk: 0 }
      ),
    [agencyRows]
  );
  const storageNotice = persistenceStatus.fallbackUsed
    ? `${persistenceStatus.message} URL loaded: ${persistenceStatus.urlLoaded ? 'yes' : 'no'}, anon key loaded: ${persistenceStatus.anonKeyLoaded ? 'yes' : 'no'}. Check the browser console for the full Supabase error.`
    : '';

  const updateForm = (field: keyof AgencyInput, value: string) => {
    setForm((current) => ({
      ...current,
      [field]: field === 'vehicleCount' ? normalizeVehicleCount(value) : value,
    }));
  };

  const submitAgency = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (!form.name.trim() || !form.email.trim() || !form.phone.trim() || !form.location.trim()) {
      setError('Fill in agency name, email, phone, and location.');
      return;
    }

    setSaving(true);
    try {
      const created = await createAgency(form);
      setPersistenceStatus(getAgencyPersistenceStatus());
      setAgencies((current) => [created, ...current]);
      setSelectedAgencyId(created.id);
      setForm(emptyForm);
      await loadData();
    } catch (submitError) {
      setPersistenceStatus(getAgencyPersistenceStatus());
      setError(submitError instanceof Error ? submitError.message : 'Agency could not be created.');
    } finally {
      setSaving(false);
    }
  };

  if (auth.loading || !auth.allowed) {
    return (
      <div className={styles.page}>
        <main className={styles.authState}>
          <div className={styles.stateCard}>
            <div className={styles.loaderRing} />
            <h1>{auth.loading ? 'Checking Secure Session' : 'Agency access required'}</h1>
            <p>{auth.message}</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <SidebarNav activeItem="agencies" />

      <div className={styles.content}>
        <header className={styles.topBar}>
          <div className={styles.topBarInner}>
            <div>
              <p className={styles.kicker}>Fleet Operations</p>
              <h1 className={styles.title}>Agencies</h1>
            </div>
          </div>
        </header>

        <main className={styles.main}>
          <section className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>Agencies</p>
              <p className={styles.summaryValue}>{agencies.length}</p>
              <p className={styles.summaryHint}>
                {persistenceStatus.source === 'supabase' ? 'Storage: Supabase public.agencies' : 'Storage: localStorage fallback'}
              </p>
            </div>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>Vehicles Managed</p>
              <p className={styles.summaryValue}>{totals.vehicles}</p>
              <p className={styles.summaryHint}>From agency records and local vehicles</p>
            </div>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>Active Alerts</p>
              <p className={styles.summaryValue}>{totals.alerts}</p>
              <p className={styles.summaryHint}>{totals.highRisk} high-risk agencies</p>
            </div>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>Compliance Watch</p>
              <p className={styles.summaryValue}>{complianceSummary.warning + complianceSummary.critical}</p>
              <p className={styles.summaryHint}>{complianceSummary.critical} critical Kenyan compliance renewals</p>
            </div>
          </section>

          <section className={styles.grid}>
            <form className={styles.formCard} onSubmit={submitAgency}>
              <div className={styles.cardHeader}>
                <h2>Create Agency</h2>
                <p>New agencies persist through the same mock/Supabase-ready storage used by vehicle forms.</p>
              </div>

              {error && <div className={styles.error}>{error}</div>}
              {storageNotice && <div className={styles.error}>{storageNotice}</div>}

              <label className={styles.field}>
                <span>Name</span>
                <input value={form.name} onChange={(event) => updateForm('name', event.target.value)} placeholder="Agency name" />
              </label>
              <label className={styles.field}>
                <span>Email</span>
                <input value={form.email} onChange={(event) => updateForm('email', event.target.value)} placeholder="fleet@example.com" type="email" />
              </label>
              <label className={styles.field}>
                <span>Phone</span>
                <input value={form.phone} onChange={(event) => updateForm('phone', event.target.value)} placeholder="+254 700 000 000" />
              </label>
              <label className={styles.field}>
                <span>Location</span>
                <input value={form.location} onChange={(event) => updateForm('location', event.target.value)} placeholder="City or region" />
              </label>

              <div className={styles.formTwo}>
                <label className={styles.field}>
                  <span>Vehicles</span>
                  <input value={String(form.vehicleCount ?? 0)} onChange={(event) => updateForm('vehicleCount', event.target.value)} min="0" type="number" />
                </label>
                <label className={styles.field}>
                  <span>Risk</span>
                  <select value={form.riskStatus} onChange={(event) => updateForm('riskStatus', event.target.value)}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
              </div>

              <button className={styles.primaryButton} type="submit" disabled={saving}>
                {saving ? 'Creating...' : 'Create Agency'}
              </button>
            </form>

            <section className={styles.tableShell}>
              <div className={styles.cardHeader}>
                <h2>Agency Management</h2>
                <p>Click a row to inspect agency details, vehicles, alerts, and future integration modules.</p>
              </div>

              {loading ? (
                <div className={styles.emptyState}>
                  <p>Loading agency operations...</p>
                  <div className={styles.skeletonStack} aria-hidden="true">
                    <span className={styles.skeletonLine} />
                    <span className={styles.skeletonLine} />
                    <span className={styles.skeletonLineShort} />
                  </div>
                </div>
              ) : agencyRows.length === 0 ? (
                <div className={styles.emptyState}>No agencies yet. Create the first one from the form.</div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Agency Name</th>
                        <th>Contact</th>
                        <th>Location</th>
                        <th>Vehicles</th>
                        <th>Active Alerts</th>
                        <th>Overall Risk</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {agencyRows.map(({ agency, stats }) => {
                        const selected = selectedAgency?.id === agency.id;

                        return (
                          <tr
                            key={agency.id}
                            className={`${styles.clickableRow} ${selected ? styles.rowActive : ''}`}
                            onClick={() => setSelectedAgencyId(agency.id)}
                          >
                            <td>
                              <span className={styles.entityName}>{agency.name}</span>
                              <span className={styles.muted}>{agency.id}</span>
                            </td>
                            <td>
                              <span>{agency.email}</span>
                              <span className={styles.muted}>{agency.phone}</span>
                            </td>
                            <td>{agency.location}</td>
                            <td>{stats.vehicleCount}</td>
                            <td>{stats.activeAlerts}</td>
                            <td>
                              <span className={styles.riskBadge} style={{ color: getRiskColor(stats.riskStatus), background: `${getRiskColor(stats.riskStatus)}22` }}>
                                {stats.riskStatus}
                              </span>
                            </td>
                            <td>
                              <button className={styles.secondaryButton} type="button" onClick={(event) => {
                                event.stopPropagation();
                                setSelectedAgencyId(agency.id);
                              }}>
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>

          {selectedAgency && selectedStats && (
            <section className={styles.detailsGrid}>
              <div className={styles.tableShell}>
                <div className={styles.cardHeader}>
                  <h2>{selectedAgency.name} Vehicles</h2>
                  <p>Vehicles under this agency use the same local vehicle source as the dashboard and Add Vehicle form.</p>
                </div>

                {selectedStats.vehicles.length === 0 ? (
                  <div className={styles.emptyState}>No vehicles have been assigned to this agency yet.</div>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Vehicle Name</th>
                          <th>Plate Number</th>
                          <th>Type / Model</th>
                          <th>Risk Score</th>
                          <th>Status</th>
                          <th>Last Update</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedStats.vehicles.map((vehicle) => {
                          const risk = getVehicleRisk(vehicle);
                          const href = getVehicleDetailsHref(vehicle);

                          return (
                            <tr key={String(vehicle.id)} className={styles.clickableRow} onClick={() => {
                              window.location.href = href;
                            }}>
                              <td><span className={styles.entityName}>{vehicle.make} {vehicle.model}</span></td>
                              <td>{vehicle.registration}</td>
                              <td>{vehicle.model}</td>
                              <td>
                                <span className={styles.riskBadge} style={{ color: getRiskColor(risk.level), background: `${getRiskColor(risk.level)}22` }}>
                                  {risk.score}
                                </span>
                              </td>
                              <td>
                                <span className={styles.statusBadge}>{vehicle.status}</span>
                              </td>
                              <td>{formatDate(vehicle.last_service || vehicle.created_at)}</td>
                              <td>
                                <a className={styles.secondaryButton} href={href} onClick={(event) => event.stopPropagation()}>
                                  Details
                                </a>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <aside className={styles.detailsPanel}>
                <h2>{selectedAgency.name}</h2>
                <p>{selectedAgency.location}</p>
                <div className={styles.insightGrid}>
                  <div>
                    <span>Contact</span>
                    <strong>{selectedAgency.email}</strong>
                    <span className={styles.muted}>{selectedAgency.phone}</span>
                  </div>
                  <div>
                    <span>Total vehicles</span>
                    <strong>{selectedStats.vehicleCount}</strong>
                  </div>
                  <div>
                    <span>Active alerts</span>
                    <strong>{selectedStats.activeAlerts}</strong>
                  </div>
                  <div>
                    <span>Overall risk</span>
                    <strong style={{ color: getRiskColor(selectedStats.riskStatus), textTransform: 'capitalize' }}>{selectedStats.riskStatus}</strong>
                  </div>
                </div>

                <div className={styles.futureGrid}>
                  {futureModules.map((module) => (
                    <div className={styles.futureModule} key={module}>
                      <h3>{module}</h3>
                      <p>Coming Soon / Ready for Integration</p>
                    </div>
                  ))}
                </div>
              </aside>
            </section>
          )}

          {selectedAgency && selectedStats && (
            <section className={styles.tableShell}>
              <div className={styles.cardHeader}>
                <h2>{selectedAgency.name} Compliance</h2>
                <p>Insurance, PSV, and NTSA inspection readiness for vehicles under this agency.</p>
              </div>

              {selectedComplianceItems.length === 0 ? (
                <div className={styles.emptyState}>No compliance records available for this agency yet.</div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Vehicle</th>
                        <th>Requirement</th>
                        <th>Countdown</th>
                        <th>Status</th>
                        <th>Reminder Preview</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedComplianceItems.map((item) => (
                        <tr key={`${item.vehiclePlate}-${item.type}`}>
                          <td>
                            <span className={styles.entityName}>{item.vehicleName}</span>
                            <span className={styles.muted}>{item.vehiclePlate}</span>
                          </td>
                          <td>{item.label}</td>
                          <td>{formatComplianceCountdown(item.daysRemaining)}</td>
                          <td>
                            <span className={styles.riskBadge} style={{ color: getComplianceColor(item.status), background: `${getComplianceColor(item.status)}22` }}>
                              {item.status}
                            </span>
                          </td>
                          <td>
                            <span className={styles.reminderPreview}>
                              <WhatsAppMark label={buildComplianceReminderPreview(item)} />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
