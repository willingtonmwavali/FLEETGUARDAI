import { calculateBreakdownRisk } from './maintenanceRisk';
import { isSupabaseConfigured, supabaseRequest } from './supabaseClient';

const demoModeStorageKey = 'fleetguard_demo_seed_enabled';

const demoAgencies = [
  { name: 'Nairobi Executive Rentals', email: 'demo.ner@fleetguard.ai', phone: '+254 722 410 908', location: 'Nairobi', vehicle_count: 3, risk_status: 'high' },
  { name: 'Rift Valley Hire', email: 'demo.rift@fleetguard.ai', phone: '+254 733 200 144', location: 'Nakuru', vehicle_count: 2, risk_status: 'medium' },
];

const demoVehicles = [
  {
    agency_name: 'Nairobi Executive Rentals',
    name: 'Toyota Fortuner Operations Unit',
    plate_number: 'KDA234A',
    make: 'Toyota',
    model: 'Fortuner',
    status: 'maintenance',
    health_score: 34,
    mileage: 91000,
    mileage_since_last_service: 8300,
    last_service_date: '2026-01-18',
    brake_condition: 'poor',
    tire_condition: 'fair',
    battery_age: 18,
    vehicle_age: 6,
    driver_complaint: 'overheating and brake noise',
    alerts_count: 3,
  },
  {
    agency_name: 'Nairobi Executive Rentals',
    name: 'BMW X5 Executive Fleet',
    plate_number: 'KBZ221X',
    make: 'BMW',
    model: 'X5',
    status: 'active',
    health_score: 62,
    mileage: 73000,
    mileage_since_last_service: 4100,
    last_service_date: '2026-03-12',
    brake_condition: 'good',
    tire_condition: 'fair',
    battery_age: 29,
    vehicle_age: 4,
    driver_complaint: 'vibration after battery replacement',
    alerts_count: 2,
  },
  {
    agency_name: 'Rift Valley Hire',
    name: 'Nissan Navara Field Unit',
    plate_number: 'KDC546Y',
    make: 'Nissan',
    model: 'Navara',
    status: 'maintenance',
    health_score: 49,
    mileage: 115000,
    mileage_since_last_service: 9600,
    last_service_date: '2025-12-08',
    brake_condition: 'poor',
    tire_condition: 'poor',
    battery_age: 31,
    vehicle_age: 9,
    driver_complaint: 'brake noise',
    alerts_count: 4,
  },
];

function canUseWindow() {
  return typeof window !== 'undefined';
}

function isDemoModeEnabled() {
  if (!canUseWindow()) return false;
  return window.localStorage.getItem(demoModeStorageKey) === 'true';
}

export function setDemoModeEnabled(enabled: boolean) {
  if (!canUseWindow()) return;
  window.localStorage.setItem(demoModeStorageKey, String(enabled));
}

async function tableHasRows(table: string) {
  const rows = await supabaseRequest<{ id: string }[]>(`${table}?select=id&limit=1`);
  return rows.length > 0;
}

export async function seedDemoFleetIfEmpty({ force = false }: { force?: boolean } = {}) {
  if (!isSupabaseConfigured()) return { seeded: false, reason: 'Supabase is not configured.' };
  if (!force && !isDemoModeEnabled()) return { seeded: false, reason: 'Demo mode is not enabled.' };

  const [hasAgencies, hasVehicles] = await Promise.all([tableHasRows('agencies'), tableHasRows('vehicles')]);
  if (!force && (hasAgencies || hasVehicles)) return { seeded: false, reason: 'Existing data detected. Demo seed skipped.' };

  const agencies = await supabaseRequest<Record<string, unknown>[]>('agencies', {
    method: 'POST',
    prefer: 'return=representation',
    body: JSON.stringify(demoAgencies),
  });

  const agencyByName = new Map(agencies.map((agency) => [String(agency.name), String(agency.id)]));
  const vehicles = await supabaseRequest<Record<string, unknown>[]>('vehicles', {
    method: 'POST',
    prefer: 'return=representation',
    body: JSON.stringify(
      demoVehicles.map((vehicle) => ({
        ...vehicle,
        agency_id: agencyByName.get(vehicle.agency_name) || null,
      }))
    ),
  });

  const alertRows = vehicles.flatMap((vehicle) => {
    const risk = calculateBreakdownRisk({
      mileageSinceLastService: Number(vehicle.mileage_since_last_service || 0),
      lastServiceDate: String(vehicle.last_service_date || ''),
      brakeCondition: String(vehicle.brake_condition || 'good'),
      tireCondition: String(vehicle.tire_condition || 'good'),
      batteryAgeMonths: Number(vehicle.battery_age || 0),
      driverComplaint: String(vehicle.driver_complaint || 'None'),
      vehicleAgeYears: Number(vehicle.vehicle_age || 0),
    });

    return [
      {
        agency_id: vehicle.agency_id,
        vehicle_id: vehicle.id,
        vehicle_plate: vehicle.plate_number,
        vehicle_name: vehicle.name,
        type: 'warning',
        component: 'maintenance',
        message: `${vehicle.plate_number}: ${risk.reasons[0]}`,
        severity: risk.level === 'critical' ? 'critical' : risk.level === 'high' ? 'high' : 'medium',
        status: 'active',
      },
      {
        agency_id: vehicle.agency_id,
        vehicle_id: vehicle.id,
        vehicle_plate: vehicle.plate_number,
        vehicle_name: vehicle.name,
        type: 'warning',
        component: 'compliance',
        message: `${vehicle.plate_number}: compliance renewal requires review`,
        severity: 'medium',
        status: 'active',
      },
    ];
  });

  await Promise.all([
    supabaseRequest('alerts', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify(alertRows) }),
    supabaseRequest('predictions', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify(
        vehicles.map((vehicle) => {
          const risk = calculateBreakdownRisk({
            mileageSinceLastService: Number(vehicle.mileage_since_last_service || 0),
            lastServiceDate: String(vehicle.last_service_date || ''),
            brakeCondition: String(vehicle.brake_condition || 'good'),
            tireCondition: String(vehicle.tire_condition || 'good'),
            batteryAgeMonths: Number(vehicle.battery_age || 0),
            driverComplaint: String(vehicle.driver_complaint || 'None'),
            vehicleAgeYears: Number(vehicle.vehicle_age || 0),
          });
          return {
            vehicle_id: vehicle.id,
            agency_id: vehicle.agency_id,
            vehicle_plate: vehicle.plate_number,
            score: risk.score,
            level: risk.level,
            reasons: risk.reasons,
            recommended_action: risk.recommendedAction,
          };
        })
      ),
    }),
    supabaseRequest('whatsapp_messages', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify([
        { agency_id: vehicles[0]?.agency_id, vehicle_id: vehicles[0]?.id, vehicle_plate: 'KDA234A', vehicle_name: vehicles[0]?.name, direction: 'inbound', message: 'KDA234A overheating', status: 'received', risk_score: 70, risk_level: 'high' },
        { agency_id: vehicles[1]?.agency_id, vehicle_id: vehicles[1]?.id, vehicle_plate: 'KBZ221X', vehicle_name: vehicles[1]?.name, direction: 'inbound', message: 'KBZ221X vibration', status: 'received', risk_score: 40, risk_level: 'medium' },
        { agency_id: vehicles[2]?.agency_id, vehicle_id: vehicles[2]?.id, vehicle_plate: 'KDC546Y', vehicle_name: vehicles[2]?.name, direction: 'inbound', message: 'KDC546Y brake noise', status: 'received', risk_score: 90, risk_level: 'critical' },
      ]),
    }),
    supabaseRequest('vehicle_compliance', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify([
        { agency_id: vehicles[0]?.agency_id, vehicle_id: vehicles[0]?.id, vehicle_plate: 'KDA234A', vehicle_name: vehicles[0]?.name, agency_name: 'Nairobi Executive Rentals', insurance_expiry: '2026-05-12', psv_expiry: '2026-06-19', ntsa_inspection_expiry: '2026-08-01', reminder_enabled: true },
        { agency_id: vehicles[1]?.agency_id, vehicle_id: vehicles[1]?.id, vehicle_plate: 'KBZ221X', vehicle_name: vehicles[1]?.name, agency_name: 'Nairobi Executive Rentals', insurance_expiry: '2026-07-02', psv_expiry: '2026-05-05', ntsa_inspection_expiry: '2026-05-24', reminder_enabled: true },
        { agency_id: vehicles[2]?.agency_id, vehicle_id: vehicles[2]?.id, vehicle_plate: 'KDC546Y', vehicle_name: vehicles[2]?.name, agency_name: 'Rift Valley Hire', insurance_expiry: '2026-04-29', psv_expiry: '2026-05-14', ntsa_inspection_expiry: '2026-05-09', reminder_enabled: true },
      ]),
    }),
    supabaseRequest('fraud_logs', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify([
        { agency_id: vehicles[1]?.agency_id, vehicle_id: vehicles[1]?.id, vehicle_plate: 'KBZ221X', fraud_score: 78, fraud_status: 'high risk', label: 'possible part swap detected', reasons: ['Suspicious battery replacement pattern'], flagged_parts: ['battery'] },
      ]),
    }),
  ]);

  return { seeded: true, reason: 'Demo fleet seeded.' };
}
