'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import SidebarNav from '../../../../components/SidebarNav';
import { getAgencies } from '../../../../lib/agencies';
import {
  applyLocalVehicleUpdates,
  getVehicles,
  normalizePlateNumber,
  saveLocalVehicleUpdate,
} from '../../../../lib/vehicles';
import { isSupabaseConfigured } from '../../../../lib/supabaseClient';
import { calculateBreakdownRisk } from '../../../../lib/maintenanceRisk';
import {
  appendPartConditionSnapshot,
  detectPartSwap,
  ensurePartConditionHistory,
} from '../../../../lib/partSwapDetection';
import { readWhatsAppActivity, saveWhatsAppActivity } from '../../../../lib/whatsappSimulator';
import {
  createWhatsAppAlert,
  getWhatsAppAlerts,
  readWhatsAppAlerts,
  sendWhatsAppAlert,
  upsertWhatsAppAlert,
} from '../../../../lib/whatsappAlerts';
import {
  buildComplianceReminderPreview,
  flattenCompliance,
  formatComplianceCountdown,
  getComplianceColor,
  getComplianceRecords,
} from '../../../../lib/compliance';
import { useSupabaseRealtime } from '../../../../lib/useSupabaseRealtime';
import { useAuthGuard } from '../../../../lib/useAuthGuard';
import WhatsAppMark from '../../../../components/WhatsAppMark';
import styles from './vehicleDetails.module.css';

const mockVehicles = [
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
  },
];

const heroVehicleShowcase = [
  { name: 'FleetGuardAI Fleet', src: '/fleetguard_vehicle_hero.png' },
  { name: 'Mercedes', src: '/fleetguard_vehicle_mercedes.png' },
  { name: 'Toyota Fortuner', src: '/fleetguard_vehicle_fortuner.png' },
  { name: 'BMW', src: '/fleetguard_vehicle_bmw.png' },
];

function toNumber(value: unknown, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function clampNumber(value: unknown, min = 0, max = 100) {
  return Math.min(Math.max(toNumber(value), min), max);
}

function toText(value: unknown, fallback = 'N/A') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function normalizeVehicle(vehicle: Record<string, unknown>, index = 0) {
  const vehicleName = toText(vehicle?.name, '');
  const nameParts = vehicleName.split(' ').filter(Boolean);
  const healthScore = clampNumber(vehicle?.health_score ?? vehicle?.health ?? 80);

  return {
    id: typeof vehicle?.id === 'string' || typeof vehicle?.id === 'number' ? vehicle.id : `vehicle-${index}`,
    registration: toText(vehicle?.registration ?? vehicle?.plate_number ?? vehicle?.reg, 'Unregistered'),
    plate_number: toText(vehicle?.plate_number ?? vehicle?.registration ?? vehicle?.reg, 'Unregistered'),
    make: toText(vehicle?.make, nameParts[0] || 'Vehicle'),
    model: toText(vehicle?.model, nameParts.slice(1).join(' ') || 'Unknown model'),
    agency: toText(vehicle?.agency ?? vehicle?.agency_name, 'Unassigned'),
    health_score: healthScore,
    status: toText(vehicle?.status, 'active').toLowerCase(),
    mileage: Math.max(toNumber(vehicle?.mileage ?? vehicle?.current_mileage), 0),
    mileage_since_last_service: Math.max(
      toNumber(vehicle?.mileage_since_last_service ?? vehicle?.service_mileage ?? vehicle?.mileage ?? vehicle?.current_mileage),
      0
    ),
    last_service: (vehicle?.last_service ?? vehicle?.last_service_date ?? null) as string | null,
    alerts_count: Math.max(toNumber(vehicle?.alerts_count), 0),
    brake_condition: toText(vehicle?.brake_condition, 'good').toLowerCase(),
    tire_condition: toText(vehicle?.tire_condition, 'good').toLowerCase(),
    battery_age: Math.max(toNumber(vehicle?.battery_age ?? vehicle?.battery_age_months), 0),
    vehicle_age: Math.max(toNumber(vehicle?.vehicle_age ?? vehicle?.vehicle_age_years), 0),
    driver_complaint: toText(vehicle?.driver_complaint, 'None'),
    recipient_phone: toText(vehicle?.recipient_phone ?? vehicle?.recipientPhone, ''),
    driver_phone: toText(vehicle?.driver_phone ?? vehicle?.driverPhone, ''),
    agency_phone: toText(vehicle?.agency_phone ?? vehicle?.agencyPhone, ''),
    phone: toText(vehicle?.phone, ''),
    created_at: toText(vehicle?.created_at, new Date().toISOString()),
  };
}

function normalizeVehicles(value: unknown) {
  return Array.isArray(value) ? value.map((vehicle, index) => normalizeVehicle(vehicle, index)) : [];
}

function mergeVehicles(baseVehicles: unknown[], localVehicles: unknown[]) {
  const seen = new Set<string>();
  const mergedVehicles = [...normalizeVehicles(localVehicles), ...normalizeVehicles(baseVehicles)].filter((vehicle) => {
    const key = normalizePlateNumber(vehicle.registration) || String(vehicle.id).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return applyLocalVehicleUpdates(mergedVehicles);
}

function dedupeVehicles(vehicles: unknown[]) {
  const seen = new Set<string>();

  return normalizeVehicles(vehicles).filter((vehicle) => {
    const key = normalizePlateNumber(vehicle.registration) || String(vehicle.id).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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

function formatDate(value?: string | null) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString();
}

function formatTimestamp(value?: string | null) {
  if (!value) return 'Just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just now';

  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isUsablePhone(value: unknown) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return Boolean(normalized) && !['n/a', 'na', 'none', 'no phone', 'no phone provided'].includes(normalized);
}

function normalizePhoneCandidate(value: unknown) {
  return isUsablePhone(value) ? String(value).trim() : '';
}

function monthsSince(dateValue?: string | null) {
  if (!dateValue) return 0;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return 0;
  const milliseconds = Date.now() - date.getTime();
  if (milliseconds <= 0) return 0;
  return milliseconds / (1000 * 60 * 60 * 24 * 30.44);
}

function hasComplaint(value?: string | null) {
  const normalized = String(value || '').trim().toLowerCase();
  return Boolean(normalized) && !['none', 'no', 'n/a', 'na', 'no complaint'].includes(normalized);
}

function getRiskColor(level: string) {
  if (level === 'critical') return '#ef4444';
  if (level === 'high') return '#ef4444';
  if (level === 'medium') return '#f59e0b';
  return '#72c527';
}

function getStatusColor(status: string) {
  if (status === 'maintenance') return '#f59e0b';
  if (status === 'inactive') return '#ef4444';
  return '#9af044';
}

function getRiskBreakdown(vehicle: ReturnType<typeof normalizeVehicle>) {
  return [
    {
      label: 'Mileage',
      value: vehicle.mileage_since_last_service > 5000 ? 15 : 0,
      detail: vehicle.mileage_since_last_service > 5000 ? 'Over 5,000 km since service' : 'Mileage is within service window',
    },
    {
      label: 'Service age',
      value: monthsSince(vehicle.last_service) > 3 ? 15 : 0,
      detail: monthsSince(vehicle.last_service) > 3 ? 'Last service is older than 3 months' : 'Recent service date is acceptable',
    },
    {
      label: 'Brakes',
      value: vehicle.brake_condition === 'poor' ? 20 : vehicle.brake_condition === 'fair' ? 8 : 0,
      detail: `Brake condition is ${vehicle.brake_condition}`,
    },
    {
      label: 'Tires',
      value: vehicle.tire_condition === 'poor' ? 15 : vehicle.tire_condition === 'fair' ? 6 : 0,
      detail: `Tire condition is ${vehicle.tire_condition}`,
    },
    {
      label: 'Battery',
      value: vehicle.battery_age > 24 ? 15 : vehicle.battery_age > 18 ? 6 : 0,
      detail: `${vehicle.battery_age} months recorded battery age`,
    },
    {
      label: 'Complaint',
      value: hasComplaint(vehicle.driver_complaint) ? 10 : 0,
      detail: hasComplaint(vehicle.driver_complaint) ? vehicle.driver_complaint : 'No driver complaint recorded',
    },
    {
      label: 'Vehicle age',
      value: vehicle.vehicle_age > 8 ? 10 : 0,
      detail: `${vehicle.vehicle_age} years in fleet`,
    },
  ];
}

function getRiskTrend(score: number) {
  const labels = ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Now'];
  const offsets = [-8, -5, -3, 2, -1, 4, 0];
  return labels.map((label, index) => ({
    label,
    value: clampNumber(score + offsets[index], 0, 100),
  }));
}

function getLineChartPoints(points: { label: string; value: number }[]) {
  const width = 360;
  const left = 24;
  const top = 24;
  const height = 150;

  return points.map((point, index) => {
    const x = points.length > 1 ? left + (index * width) / (points.length - 1) : left;
    const y = top + height - (clampNumber(point.value) / 100) * height;
    return { ...point, x, y };
  });
}

function buildAlertMessage(vehicle: ReturnType<typeof normalizeVehicle>, risk: ReturnType<typeof getVehicleRisk>, partSwap: ReturnType<typeof detectPartSwap>) {
  const fraudText = partSwap.fraudStatus === 'high risk' ? ` Possible part swap detected: ${partSwap.fraudScore}/100.` : '';
  return `FleetGuardAI alert for ${vehicle.registration}: Breakdown risk ${risk.score}/100 (${risk.level}).${fraudText} ${risk.recommendedAction}`;
}

function getActivityItems(vehicle: ReturnType<typeof normalizeVehicle>, activities: ReturnType<typeof readWhatsAppActivity>, alerts: ReturnType<typeof readWhatsAppAlerts>, riskScore: number) {
  const plate = normalizePlateNumber(vehicle.registration);
  const filteredActivities = activities
    .filter((activity) => normalizePlateNumber(activity.plateNumber) === plate)
    .map((activity) => ({
      id: `activity-${activity.id}`,
      title: 'WhatsApp update',
      text: `${activity.message} • Risk ${activity.riskScore}/100 (${activity.riskLevel})`,
      timestamp: activity.createdAt,
    }));

  const filteredAlerts = alerts
    .filter((alert) => normalizePlateNumber(alert.vehiclePlate) === plate)
    .map((alert) => ({
      id: `alert-${alert.id}`,
      title: `WhatsApp alert ${alert.status}`,
      text: alert.message,
      timestamp: alert.timestamp,
    }));

  const fallback = [
    {
      id: 'fallback-risk',
      title: 'Risk scan completed',
      text: `Current vehicle risk score is ${riskScore}/100.`,
      timestamp: new Date().toISOString(),
    },
    {
      id: 'fallback-service',
      title: 'Service profile loaded',
      text: `Last service date: ${formatDate(vehicle.last_service)}.`,
      timestamp: vehicle.last_service || vehicle.created_at,
    },
  ];

  return [...filteredActivities, ...filteredAlerts, ...fallback]
    .sort((left, right) => new Date(right.timestamp || 0).getTime() - new Date(left.timestamp || 0).getTime())
    .slice(0, 8);
}

function ReasonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2 5 5v6c0 4.4 2.8 8.5 7 10 4.2-1.5 7-5.6 7-10V5l-7-3Zm0 4.2 3.2 1.4v3.3c0 2.6-1.2 5-3.2 6.4-2-1.4-3.2-3.8-3.2-6.4V7.6L12 6.2Z" />
    </svg>
  );
}

async function fetchJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}

export default function VehicleDetailsClient({ vehicleId }: { vehicleId: string }) {
  const [vehicle, setVehicle] = useState<ReturnType<typeof normalizeVehicle> | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const [activities, setActivities] = useState<ReturnType<typeof readWhatsAppActivity>>([]);
  const [alerts, setAlerts] = useState<ReturnType<typeof readWhatsAppAlerts>>([]);
  const [heroVehicleIndex, setHeroVehicleIndex] = useState(0);
  const [complianceRecords, setComplianceRecords] = useState<Awaited<ReturnType<typeof getComplianceRecords>>>([]);
  const [reloadTick, setReloadTick] = useState(0);

  const vehicleKey = decodeURIComponent(vehicleId || '');
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001';
  const auth = useAuthGuard({ requireAgency: true });

  const realtimeState = useSupabaseRealtime({
    tables: ['vehicles', 'alerts', 'predictions', 'whatsapp_messages', 'vehicle_compliance'],
    onChange: () => setReloadTick((current) => current + 1),
  });

  useEffect(() => {
    if (auth.loading || !auth.allowed) return undefined;

    let active = true;

    async function loadVehicle() {
      setLoading(true);

      try {
        const supabaseMode = isSupabaseConfigured();
        let apiVehicles = [];

        if (!supabaseMode) {
          try {
            apiVehicles = await fetchJson(`${API_URL}/api/v1/dashboard/vehicles`);
          } catch {
            apiVehicles = [];
          }
        }

        const persistedVehicles = await getVehicles();
        const mergedVehicles = supabaseMode
          ? dedupeVehicles(persistedVehicles)
          : mergeVehicles(apiVehicles.length ? apiVehicles : mockVehicles, persistedVehicles);
        ensurePartConditionHistory(mergedVehicles);
        const nextCompliance = await getComplianceRecords(mergedVehicles);
        const normalizedKey = normalizePlateNumber(vehicleKey);
        const matchedVehicle =
          mergedVehicles.find((item) => normalizePlateNumber(item.registration) === normalizedKey) ||
          mergedVehicles.find((item) => String(item.id) === vehicleKey);
        const nextAlerts = await getWhatsAppAlerts();

        if (!active) return;
        setVehicle(matchedVehicle || null);
        setActivities(readWhatsAppActivity());
        setAlerts(nextAlerts);
        setComplianceRecords(nextCompliance);
      } catch (error) {
        console.warn('Unable to load vehicle details from the active fleet source.', error);
        if (!active) return;
        setVehicle(null);
        setActivities(readWhatsAppActivity());
        setAlerts(readWhatsAppAlerts());
        setComplianceRecords([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadVehicle();

    return () => {
      active = false;
    };
  }, [API_URL, vehicleKey, reloadTick, auth.loading, auth.allowed]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setHeroVehicleIndex((current) => (current + 1) % heroVehicleShowcase.length);
    }, 3000);

    return () => window.clearInterval(interval);
  }, []);

  const risk = useMemo(() => (vehicle ? getVehicleRisk(vehicle) : null), [vehicle]);
  const partSwap = useMemo(() => (vehicle ? detectPartSwap(vehicle) : null), [vehicle]);
  const riskBreakdown = useMemo(() => (vehicle ? getRiskBreakdown(vehicle) : []), [vehicle]);
  const trend = useMemo(() => getRiskTrend(risk?.score || 0), [risk?.score]);
  const chartPoints = useMemo(() => getLineChartPoints(trend), [trend]);
  const activityItems = useMemo(
    () => (vehicle && risk ? getActivityItems(vehicle, activities, alerts, risk.score) : []),
    [vehicle, activities, alerts, risk]
  );
  const vehicleCompliance = useMemo(() => {
    if (!vehicle) return null;
    const plate = normalizePlateNumber(vehicle.registration);
    return complianceRecords.find((record) => normalizePlateNumber(record.vehiclePlate) === plate) || null;
  }, [vehicle, complianceRecords]);
  const vehicleComplianceItems = useMemo(
    () => (vehicleCompliance ? flattenCompliance([vehicleCompliance]) : []),
    [vehicleCompliance]
  );
  const riskColor = getRiskColor(risk?.level || 'low');
  const statusColor = getStatusColor(vehicle?.status || 'active');
  const activeHeroVehicle = heroVehicleShowcase[heroVehicleIndex];
  const lastUpdateTimestamp = activityItems[0]?.timestamp || vehicle?.created_at || new Date().toISOString();
  const chartPolyline = chartPoints.map((point) => `${point.x},${point.y}`).join(' ');
  const chartArea = `24,190 ${chartPolyline} 384,190`;

  const pageStyle = {
    '--risk-color': riskColor,
    '--score': String(risk?.score || 0),
  } as CSSProperties;

  const resolveAlertRecipientPhone = async () => {
    if (!vehicle) return '';

    const directPhone = [
      vehicle.recipient_phone,
      vehicle.driver_phone,
      vehicle.agency_phone,
      vehicle.phone,
    ].map(normalizePhoneCandidate).find(Boolean);

    if (directPhone) return directPhone;

    try {
      const agencies = await getAgencies();
      const agency = agencies.find((item) => item.name.trim().toLowerCase() === vehicle.agency.trim().toLowerCase());
      const agencyPhone = normalizePhoneCandidate(agency?.phone);
      if (agencyPhone) return agencyPhone;
    } catch (error) {
      console.warn('Unable to resolve agency phone for WhatsApp alert.', error);
    }

    if (typeof window === 'undefined') return '';

    return normalizePhoneCandidate(
      window.prompt(`Enter WhatsApp recipient phone for ${vehicle.registration} (example: +254712345678).`) || ''
    );
  };

  const sendAlert = async () => {
    if (!vehicle || !risk || !partSwap) return;
    setSending(true);
    setFeedback('');
    const recipientPhone = await resolveAlertRecipientPhone();

    if (!recipientPhone) {
      setFeedback(`Enter a WhatsApp recipient phone before sending an alert for ${vehicle.registration}.`);
      setSending(false);
      return;
    }

    const pendingAlert = createWhatsAppAlert({
      vehiclePlate: vehicle.registration,
      vehicleId: vehicle.id,
      vehicleName: `${vehicle.make} ${vehicle.model}`,
      message: buildAlertMessage(vehicle, risk, partSwap),
      recipientPhone,
    });

    upsertWhatsAppAlert(pendingAlert);

    try {
      const deliveredAlert = await sendWhatsAppAlert(pendingAlert);
      upsertWhatsAppAlert(deliveredAlert);
      setAlerts(readWhatsAppAlerts());
      setFeedback(`WhatsApp alert sent to ${recipientPhone}.`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Twilio WhatsApp send failed.';
      upsertWhatsAppAlert({
        ...pendingAlert,
        status: 'failed',
        errorMessage,
        timestamp: new Date().toISOString(),
      });
      setAlerts(readWhatsAppAlerts());
      setFeedback(`WhatsApp alert failed: ${errorMessage}`);
    } finally {
      setSending(false);
    }
  };

  const scheduleService = () => {
    if (!vehicle || !risk) return;
    const updatedVehicle = normalizeVehicle({ ...vehicle, status: 'maintenance' });
    saveLocalVehicleUpdate(vehicle.registration, { status: 'maintenance' });
    setVehicle(updatedVehicle);
    setFeedback('Service scheduled and vehicle moved to maintenance watch.');
    setActivities(
      saveWhatsAppActivity({
        id: `service-${Date.now()}`,
        plateNumber: updatedVehicle.registration,
        vehicleId: updatedVehicle.id,
        vehicleName: `${updatedVehicle.make} ${updatedVehicle.model}`,
        message: 'Service scheduled from vehicle details.',
        status: updatedVehicle.status,
        riskScore: risk.score,
        riskLevel: risk.level,
        recommendedAction: risk.recommendedAction,
        createdAt: new Date().toISOString(),
      })
    );
  };

  const markAsFixed = () => {
    if (!vehicle) return;

    const updatePayload = {
      status: 'active',
      health_score: 96,
      last_service: new Date().toISOString().slice(0, 10),
      mileage_since_last_service: 0,
      brake_condition: 'good',
      tire_condition: 'good',
      driver_complaint: 'None',
      alerts_count: 0,
    };
    const updatedVehicle = normalizeVehicle({ ...vehicle, ...updatePayload });
    const updatedRisk = getVehicleRisk(updatedVehicle);

    saveLocalVehicleUpdate(vehicle.registration, updatePayload);
    appendPartConditionSnapshot(updatedVehicle, {
      source: 'vehicle_details',
      note: 'Marked as fixed',
      serviceEvent: true,
    });

    setVehicle(updatedVehicle);
    setFeedback('Vehicle marked as fixed and maintenance baseline refreshed.');
    setActivities(
      saveWhatsAppActivity({
        id: `fixed-${Date.now()}`,
        plateNumber: updatedVehicle.registration,
        vehicleId: updatedVehicle.id,
        vehicleName: `${updatedVehicle.make} ${updatedVehicle.model}`,
        message: 'Vehicle marked as fixed.',
        status: updatedVehicle.status,
        riskScore: updatedRisk.score,
        riskLevel: updatedRisk.level,
        recommendedAction: updatedRisk.recommendedAction,
        createdAt: new Date().toISOString(),
      })
    );
  };

  if (auth.loading || !auth.allowed || loading) {
    return (
      <div className={styles.loadingState}>
        <div className={styles.stateCard}>
          <div className={styles.loader} />
          <h1 className={styles.title}>{auth.loading || !auth.allowed ? 'Checking Secure Session' : 'Loading vehicle intelligence'}</h1>
          <p>{auth.loading || !auth.allowed ? auth.message : 'Preparing risk, fraud, and activity context.'}</p>
          <div className={styles.skeletonStack} aria-hidden="true">
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLineShort} />
          </div>
        </div>
      </div>
    );
  }

  if (!vehicle || !risk || !partSwap) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.stateCard}>
          <h1 className={styles.title}>Vehicle not found</h1>
          <p>The selected vehicle is not available in the current dashboard data.</p>
          <a className={styles.backLink} href="/dashboard?tab=vehicles">Back to vehicles</a>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.detailsPage} style={pageStyle}>
      <SidebarNav activeItem="vehicles" />

      <div className={styles.content}>
        <header className={styles.topBar}>
          <div className={styles.topBarInner}>
            <div>
              <p className={styles.kicker}>Vehicle Intelligence</p>
              <h1 className={styles.title}>Vehicle Details</h1>
            </div>
            <div className={styles.topActions}>
              <span className={styles.livePill}>{realtimeState === 'live' ? 'LIVE' : realtimeState === 'connecting' ? 'Connecting' : realtimeState === 'disabled' ? 'Offline mode' : 'Retrying live sync'}</span>
              <a className={styles.backLink} href="/dashboard?tab=vehicles">Back to fleet</a>
            </div>
          </div>
        </header>

        <main className={styles.main}>
          <section className={styles.hero}>
            <div className={styles.vehicleStage}>
              <div className={styles.particleLayer} />
              <div className={styles.vehicleGlow} />
              <div className={styles.platform} />
              {heroVehicleShowcase.map((heroVehicle, index) => (
                <div
                  key={heroVehicle.src}
                  className={`${styles.vehicleFrame} ${index === heroVehicleIndex ? styles.vehicleFrameActive : styles.vehicleFrameInactive}`}
                  aria-hidden={index !== heroVehicleIndex}
                >
                  <img
                    className={styles.vehicleImage}
                    src={heroVehicle.src}
                    alt={`${heroVehicle.name} vehicle showcase`}
                  />
                </div>
              ))}
              <div className={styles.showcaseBadge}>{activeHeroVehicle.name}</div>
            </div>

            <div className={styles.heroCopy}>
              <div className={styles.heroMetaRow}>
                <span className={styles.plate}>{vehicle.registration}</span>
                <span className={styles.statusBadge} style={{ color: statusColor, background: `${statusColor}22` }}>
                  {vehicle.status}
                </span>
              </div>
              <h2 className={styles.vehicleName}>{vehicle.make} {vehicle.model}</h2>
              <p className={styles.heroText}>
                Premium maintenance intelligence for {vehicle.agency}. Risk, fraud signals, alerts, and live activity are computed from the same dashboard data model.
              </p>
              <div className={styles.riskHero}>
                <div className={styles.riskOrb}>{risk.score}</div>
                <div className={styles.riskMeta}>
                  <span className={styles.riskLevel}>{risk.level} risk</span>
                  {risk.recommendedAction}
                </div>
              </div>
              <div className={styles.heroInfoGrid}>
                <div>
                  <span>Last update</span>
                  <strong>{formatTimestamp(lastUpdateTimestamp)}</strong>
                </div>
                <div>
                  <span>Fleet status</span>
                  <strong>{vehicle.status}</strong>
                </div>
              </div>
            </div>
          </section>

          <section className={styles.statsGrid}>
            {[
              ['Mileage', `${Math.round(vehicle.mileage).toLocaleString()} km`, `${Math.round(vehicle.mileage_since_last_service).toLocaleString()} km since service`],
              ['Last service', formatDate(vehicle.last_service), monthsSince(vehicle.last_service) > 3 ? 'Service window exceeded' : 'Within service window'],
              ['Battery age', `${vehicle.battery_age} months`, vehicle.battery_age > 24 ? 'Replacement review advised' : 'Battery age acceptable'],
              ['Alerts count', String(vehicle.alerts_count), vehicle.alerts_count ? 'Active alert history present' : 'No active alerts recorded'],
            ].map(([label, value, hint]) => (
              <div className={styles.statCard} key={label}>
                <p className={styles.statLabel}>{label}</p>
                <p className={styles.statValue}>{value}</p>
                <p className={styles.statHint}>{hint}</p>
              </div>
            ))}
          </section>

          <section className={styles.card}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Kenyan Compliance</h2>
                <p>Insurance, PSV, and NTSA inspection status for this vehicle.</p>
              </div>
            </div>
            {vehicleComplianceItems.length === 0 ? (
              <div className={styles.inlineEmpty}>No compliance records are attached to this vehicle yet.</div>
            ) : (
              <div className={styles.complianceList}>
                {vehicleComplianceItems.map((item) => (
                  <div className={styles.complianceItem} key={`${item.vehiclePlate}-${item.type}`}>
                    <div>
                      <span>{item.label}</span>
                      <strong>{formatComplianceCountdown(item.daysRemaining)}</strong>
                    </div>
                    <span className={styles.complianceBadge} style={{ color: getComplianceColor(item.status), background: `${getComplianceColor(item.status)}22` }}>
                      {item.status}
                    </span>
                    <p><WhatsAppMark label={buildComplianceReminderPreview(item)} /></p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.analyticsGrid}>
            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Risk Breakdown</h2>
                  <p>Signals contributing to the current breakdown risk score.</p>
                </div>
              </div>
              <div className={styles.bars}>
                {riskBreakdown.map((item) => (
                  <div className={styles.barRow} key={item.label}>
                    <span>{item.label}</span>
                    <div className={styles.barTrack}>
                      <div className={styles.barFill} style={{ width: `${Math.max(item.value, item.value > 0 ? 6 : 0) * 4}%` }} />
                    </div>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Risk Trend</h2>
                  <p>Recent risk trajectory estimate using current vehicle signals.</p>
                </div>
              </div>
              <svg className={styles.lineChart} viewBox="0 0 410 220" role="img" aria-label="Vehicle risk trend line chart">
                {[44, 84, 124, 164].map((y) => (
                  <line key={y} className={styles.chartGridLine} x1="24" y1={y} x2="384" y2={y} />
                ))}
                <path className={styles.chartArea} d={`M ${chartArea} Z`} />
                <polyline className={styles.chartLine} points={chartPolyline} />
                {chartPoints.map((point) => (
                  <circle key={point.label} className={styles.chartPoint} cx={point.x} cy={point.y} r="5">
                    <title>{`${point.label}: ${point.value}`}</title>
                  </circle>
                ))}
              </svg>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>GPS & Map Readiness</h2>
                <p>Prepared integration space for future geofencing, live map tracking, and idle vehicle detection.</p>
              </div>
            </div>
            <div className={styles.gpsGrid}>
              {['GPS tracking', 'Geofence status', 'Live map panel', 'Idle detection'].map((module) => (
                <div className={styles.gpsModule} key={module}>
                  <span>{module}</span>
                  <strong>Ready for Integration</strong>
                </div>
              ))}
            </div>
          </section>

          <section className={styles.lowerGrid}>
            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Prediction Explanation</h2>
                  <p>Why FleetGuardAI produced this maintenance prediction.</p>
                </div>
              </div>
              <div className={styles.reasonList}>
                {risk.reasons.map((reason, index) => (
                  <div className={styles.reasonItem} key={`${reason}-${index}`}>
                    <span className={styles.reasonIcon}><ReasonIcon /></span>
                    <div>
                      <p className={styles.reasonTitle}>Signal {index + 1}</p>
                      <p className={styles.reasonText}>{reason}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Action Panel</h2>
                  <p>Simulated operations controls for the current vehicle.</p>
                </div>
              </div>
              <div className={styles.actionPanel}>
                {feedback && <div className={styles.feedback}>{feedback}</div>}
                <button className={styles.primaryButton} type="button" onClick={sendAlert} disabled={sending}>
                  {sending ? 'Sending WhatsApp Alert...' : 'Send WhatsApp Alert'}
                </button>
                <button className={styles.secondaryButton} type="button" onClick={scheduleService}>
                  Schedule Service
                </button>
                <button className={styles.dangerButton} type="button" onClick={markAsFixed}>
                  Mark as Fixed
                </button>
              </div>
            </div>
          </section>

          <section className={styles.lowerGrid}>
            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Fraud & Part Swap Detection</h2>
                  <p>Possible suspicious patterns only. FleetGuardAI does not claim certainty.</p>
                </div>
              </div>
              <span className={styles.fraudStatus}>{partSwap.label} • {partSwap.fraudStatus} {partSwap.fraudScore}</span>
              <div className={styles.fraudList}>
                {partSwap.reasons.map((reason, index) => (
                  <div className={styles.fraudItem} key={`${reason}-${index}`}>
                    <p className={styles.reasonTitle}>{partSwap.flaggedParts[index] || 'Part history'} signal</p>
                    <p className={styles.reasonText}>{reason}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Activity Feed</h2>
                  <p>Recent updates styled like an operations chat stream.</p>
                </div>
              </div>
              <div className={styles.feedList}>
                {activityItems.map((item) => (
                  <div className={styles.feedBubble} key={item.id}>
                    <div className={styles.feedTitle}>
                      <span>{item.title.toLowerCase().includes('whatsapp') ? <WhatsAppMark label={item.title} /> : item.title}</span>
                      <span className={styles.timestamp}>{formatTimestamp(item.timestamp)}</span>
                    </div>
                    <p className={styles.feedText}>{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
