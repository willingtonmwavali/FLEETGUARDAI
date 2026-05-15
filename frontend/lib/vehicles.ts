import { ensureActiveSession } from './auth';
import { encodeEq, getSupabaseErrorMessage, isSupabaseConfigured, supabaseRequest } from './supabaseClient';
import { requireCurrentAgencyId, withAgencyScope } from './tenant';

export type VehicleCondition = 'good' | 'fair' | 'poor';

export type VehicleInput = {
  vehicleName: string;
  plateNumber: string;
  agency: string;
  mileage: number;
  lastServiceDate: string;
  brakeCondition: VehicleCondition;
  tireCondition: VehicleCondition;
  batteryAge: number;
  vehicleAge: number;
  driverComplaint: string;
};

export type LocalDashboardVehicle = {
  id: string;
  agency_id?: string | null;
  name: string;
  registration: string;
  plate_number: string;
  make: string;
  model: string;
  vehicle_type?: string | null;
  agency: string;
  health_score: number;
  status: 'active' | 'maintenance';
  mileage: number;
  last_service: string;
  alerts_count: number;
  brake_condition: VehicleCondition;
  tire_condition: VehicleCondition;
  battery_age: number;
  vehicle_age: number;
  mileage_since_last_service: number;
  driver_complaint: string;
  driver_phone?: string | null;
  created_at: string;
  source: 'local' | 'supabase';
};

const storageKey = 'fleetguard_local_vehicles';
const vehicleUpdatesStorageKey = 'fleetguard_vehicle_updates';

export type LocalVehicleUpdate = Record<string, unknown>;

function logVehicleDev(message: string, details?: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'production') return;
  console.info(`[FleetGuardAI Vehicles] ${message}`, {
    ...(details || {}),
  });
}

async function getRequiredVehicleSession() {
  const session = await ensureActiveSession();

  if (!session?.access_token || !session.user?.id) {
    throw new Error('Sign in before syncing vehicles with Supabase.');
  }

  return session;
}

function clampScore(value: number) {
  return Math.min(Math.max(Math.round(value), 0), 100);
}

function conditionPenalty(condition: VehicleCondition) {
  if (condition === 'poor') return 28;
  if (condition === 'fair') return 12;
  return 0;
}

function splitVehicleName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { make: 'Vehicle', model: parts[0] || 'Unknown model' };
  }

  return {
    make: parts[0],
    model: parts.slice(1).join(' '),
  };
}

function calculateHealthScore(input: VehicleInput) {
  const batteryPenalty = input.batteryAge > 24 ? 18 : input.batteryAge > 18 ? 10 : 0;
  const agePenalty = input.vehicleAge > 8 ? 12 : 0;
  const complaintPenalty = input.driverComplaint.trim().toLowerCase() === 'none' ? 0 : 10;

  return clampScore(
    100 -
      conditionPenalty(input.brakeCondition) -
      conditionPenalty(input.tireCondition) -
      batteryPenalty -
      agePenalty -
      complaintPenalty
  );
}

export function createLocalVehicle(input: VehicleInput): LocalDashboardVehicle {
  const { make, model } = splitVehicleName(input.vehicleName);
  const healthScore = calculateHealthScore(input);
  const alertsCount =
    (input.brakeCondition === 'poor' ? 1 : 0) +
    (input.tireCondition === 'poor' ? 1 : 0) +
    (input.batteryAge > 24 ? 1 : 0) +
    (input.driverComplaint.trim().toLowerCase() === 'none' ? 0 : 1);

  return {
    id: `local-${Date.now()}`,
    name: input.vehicleName.trim(),
    registration: input.plateNumber.trim().toUpperCase(),
    plate_number: input.plateNumber.trim().toUpperCase(),
    make,
    model,
    vehicle_type: null,
    agency: input.agency,
    health_score: healthScore,
    status: healthScore < 65 ? 'maintenance' : 'active',
    mileage: Math.max(Math.floor(input.mileage), 0),
    last_service: input.lastServiceDate,
    alerts_count: alertsCount,
    brake_condition: input.brakeCondition,
    tire_condition: input.tireCondition,
    battery_age: Math.max(Math.floor(input.batteryAge), 0),
    vehicle_age: Math.max(Math.floor(input.vehicleAge), 0),
    mileage_since_last_service: Math.max(Math.floor(input.mileage), 0),
    driver_complaint: input.driverComplaint.trim(),
    driver_phone: null,
    created_at: new Date().toISOString(),
    source: 'local',
  };
}

function normalizeVehicleRow(row: Record<string, unknown>, index = 0): LocalDashboardVehicle {
  const name = String(row.name || '').trim();
  const nameParts = name.split(/\s+/).filter(Boolean);
  const statusValue = String(row.status || 'active').toLowerCase();

  return {
    id: String(row.id || `supabase-${index}`),
    agency_id: typeof row.agency_id === 'string' ? row.agency_id : null,
    name: name || `${row.make || 'Vehicle'} ${row.model || ''}`.trim(),
    registration: String(row.plate_number || row.registration || 'Unregistered').toUpperCase(),
    plate_number: String(row.plate_number || row.registration || 'Unregistered').toUpperCase(),
    make: String(row.make || nameParts[0] || 'Vehicle'),
    model: String(row.model || nameParts.slice(1).join(' ') || 'Unknown model'),
    vehicle_type: typeof row.vehicle_type === 'string' ? row.vehicle_type : null,
    agency: String(row.agency_name || row.agency || 'Unassigned'),
    health_score: clampScore(Number(row.health_score ?? row.health ?? 80)),
    status: statusValue === 'maintenance' || statusValue === 'inactive' ? 'maintenance' : 'active',
    mileage: Math.max(Math.floor(Number(row.mileage || 0)), 0),
    last_service: String(row.last_service_date || row.last_service || ''),
    alerts_count: Math.max(Math.floor(Number(row.alerts_count || 0)), 0),
    brake_condition: row.brake_condition === 'fair' || row.brake_condition === 'poor' ? row.brake_condition : 'good',
    tire_condition: row.tire_condition === 'fair' || row.tire_condition === 'poor' ? row.tire_condition : 'good',
    battery_age: Math.max(Math.floor(Number(row.battery_age || row.battery_age_months || 0)), 0),
    vehicle_age: Math.max(Math.floor(Number(row.vehicle_age || row.vehicle_age_years || 0)), 0),
    mileage_since_last_service: Math.max(Math.floor(Number(row.mileage_since_last_service ?? row.mileage ?? 0)), 0),
    driver_complaint: String(row.driver_complaint || 'None'),
    driver_phone: typeof row.driver_phone === 'string' ? row.driver_phone : null,
    created_at: String(row.created_at || new Date().toISOString()),
    source: 'supabase',
  };
}

async function getSupabaseVehicles(): Promise<LocalDashboardVehicle[]> {
  const session = await getRequiredVehicleSession();
  const currentAgencyId = await requireCurrentAgencyId();
  const path = `vehicles?select=id,agency_id,agency_name,name,plate_number,make,model,vehicle_type,status,health_score,mileage,mileage_since_last_service,last_service_date,brake_condition,tire_condition,battery_age,vehicle_age,driver_complaint,driver_phone,alerts_count,created_at&order=created_at.desc&agency_id=eq.${encodeEq(currentAgencyId)}`;

  logVehicleDev('Fetching authenticated agency vehicles from Supabase.', {
    currentUserId: session.user.id,
    currentAgencyId,
    path,
    fallbackUsed: false,
  });

  try {
    const rows = await supabaseRequest<Record<string, unknown>[]>(path, {
      authToken: session.access_token,
      useServiceRole: false,
    });

    logVehicleDev('Supabase vehicle fetch response received.', {
      currentUserId: session.user.id,
      currentAgencyId,
      rowCount: rows.length,
      fallbackUsed: false,
    });

    return rows.map(normalizeVehicleRow);
  } catch (error) {
    logVehicleDev('Supabase vehicle fetch failed.', {
      currentUserId: session.user.id,
      currentAgencyId,
      error: getSupabaseErrorMessage(error),
      fallbackUsed: false,
    });
    throw error;
  }
}

async function createSupabaseVehicle(input: VehicleInput): Promise<LocalDashboardVehicle> {
  const session = await getRequiredVehicleSession();
  const localShape = createLocalVehicle(input);
  const currentAgencyId = await requireCurrentAgencyId();
  const payload = {
    agency_id: currentAgencyId,
    agency_name: input.agency.trim(),
    name: input.vehicleName.trim(),
    plate_number: input.plateNumber.trim().toUpperCase(),
    make: localShape.make,
    model: localShape.model,
    status: localShape.status,
    health_score: localShape.health_score,
    mileage: localShape.mileage,
    mileage_since_last_service: localShape.mileage_since_last_service,
    last_service_date: input.lastServiceDate || null,
    brake_condition: input.brakeCondition,
    tire_condition: input.tireCondition,
    battery_age: localShape.battery_age,
    vehicle_age: localShape.vehicle_age,
    driver_complaint: input.driverComplaint.trim() || 'None',
    alerts_count: localShape.alerts_count,
  };

  logVehicleDev('Inserting vehicle into Supabase.', {
    currentUserId: session.user.id,
    currentAgencyId,
    payload,
    fallbackUsed: false,
  });

  try {
    const rows = await supabaseRequest<Record<string, unknown>[]>('vehicles', {
      method: 'POST',
      prefer: 'return=representation',
      authToken: session.access_token,
      useServiceRole: false,
      body: JSON.stringify(payload),
    });

    logVehicleDev('Supabase vehicle insert response received.', {
      currentUserId: session.user.id,
      currentAgencyId,
      insertedVehicleId: rows[0]?.id || null,
      insertedPlateNumber: rows[0]?.plate_number || payload.plate_number,
      fallbackUsed: false,
    });

    return normalizeVehicleRow(rows[0] || localShape);
  } catch (error) {
    logVehicleDev('Supabase vehicle insert failed.', {
      currentUserId: session.user.id,
      currentAgencyId,
      payload,
      error: getSupabaseErrorMessage(error),
      fallbackUsed: false,
    });
    throw error;
  }
}

export function readLocalVehicles(): LocalDashboardVehicle[] {
  if (typeof window === 'undefined') return [];

  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalVehicle(input: VehicleInput): LocalDashboardVehicle {
  const vehicle = createLocalVehicle(input);
  const vehicles = [vehicle, ...readLocalVehicles()];
  window.localStorage.setItem(storageKey, JSON.stringify(vehicles));
  return vehicle;
}

export async function getVehicles(): Promise<LocalDashboardVehicle[]> {
  if (isSupabaseConfigured()) {
    return getSupabaseVehicles();
  }

  logVehicleDev('Supabase is not configured; reading local vehicle fallback.', {
    fallbackUsed: true,
  });
  return readLocalVehicles();
}

export async function saveVehicle(input: VehicleInput): Promise<LocalDashboardVehicle> {
  if (isSupabaseConfigured()) {
    return createSupabaseVehicle(input);
  }

  logVehicleDev('Supabase is not configured; saving local vehicle fallback.', {
    fallbackUsed: true,
    payload: input,
  });
  return saveLocalVehicle(input);
}

export function normalizePlateNumber(value: unknown) {
  return String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function readLocalVehicleUpdates(): Record<string, LocalVehicleUpdate> {
  if (typeof window === 'undefined') return {};

  try {
    const parsed = JSON.parse(window.localStorage.getItem(vehicleUpdatesStorageKey) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toSupabaseVehicleUpdate(update: LocalVehicleUpdate) {
  const nextUpdate: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if ('status' in update) nextUpdate.status = update.status;
  if ('health_score' in update) nextUpdate.health_score = update.health_score;
  if ('last_service' in update) nextUpdate.last_service_date = update.last_service;
  if ('last_service_date' in update) nextUpdate.last_service_date = update.last_service_date;
  if ('mileage_since_last_service' in update) nextUpdate.mileage_since_last_service = update.mileage_since_last_service;
  if ('brake_condition' in update) nextUpdate.brake_condition = update.brake_condition;
  if ('tire_condition' in update) nextUpdate.tire_condition = update.tire_condition;
  if ('battery_age' in update) nextUpdate.battery_age = update.battery_age;
  if ('vehicle_age' in update) nextUpdate.vehicle_age = update.vehicle_age;
  if ('driver_complaint' in update) nextUpdate.driver_complaint = update.driver_complaint;
  if ('alerts_count' in update) nextUpdate.alerts_count = update.alerts_count;

  return nextUpdate;
}

async function saveSupabaseVehicleUpdate(plateNumber: string, update: LocalVehicleUpdate) {
  const session = await getRequiredVehicleSession();
  const updatePayload = toSupabaseVehicleUpdate(update);

  await supabaseRequest(await withAgencyScope(`vehicles?plate_number=eq.${encodeEq(plateNumber.trim().toUpperCase())}`), {
    method: 'PATCH',
    prefer: 'return=minimal',
    authToken: session.access_token,
    useServiceRole: false,
    body: JSON.stringify(updatePayload),
  });
}

export function saveLocalVehicleUpdate(plateNumber: string, update: LocalVehicleUpdate) {
  if (typeof window === 'undefined') return;

  const normalizedPlate = normalizePlateNumber(plateNumber);
  if (!normalizedPlate) return;

  const updates = readLocalVehicleUpdates();
  updates[normalizedPlate] = {
    ...(updates[normalizedPlate] || {}),
    ...update,
    updated_at: new Date().toISOString(),
  };

  window.localStorage.setItem(vehicleUpdatesStorageKey, JSON.stringify(updates));

  if (isSupabaseConfigured()) {
    void saveSupabaseVehicleUpdate(plateNumber, update).catch((error) => {
      console.warn('Supabase vehicle update failed. Local vehicle update was preserved.', error);
    });
  }
}

function getVehiclePlate(vehicle: Record<string, unknown>) {
  return normalizePlateNumber(vehicle.registration || vehicle.plate_number || vehicle.reg);
}

export function applyLocalVehicleUpdates<T extends Record<string, unknown>>(vehicles: T[]): T[] {
  const updates = readLocalVehicleUpdates();

  return vehicles.map((vehicle) => {
    const plate = getVehiclePlate(vehicle);
    return plate && updates[plate] ? { ...vehicle, ...updates[plate] } : vehicle;
  });
}
