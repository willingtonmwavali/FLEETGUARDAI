import { NextRequest } from 'next/server';
import { calculateBreakdownRisk } from '../../../../lib/maintenanceRisk';
import { getSupabaseConfig, getSupabaseErrorMessage, isSupabaseConfigured } from '../../../../lib/supabaseClient';
import {
  type FleetCsvImportRow,
  addDuplicatePlateErrors,
  validateFleetCsvRow,
} from '../../../../lib/fleetCsvImport';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ImportPayload = {
  rows?: Array<Partial<FleetCsvImportRow> & { rowNumber?: number }>;
};

type NormalizedImportRow = {
  rowNumber: number;
  data: FleetCsvImportRow;
};

type SupabaseAuthUser = {
  id?: string;
  email?: string;
  error?: string;
  msg?: string;
};

type UserProfileRow = {
  id: string;
  email?: string | null;
  agency_id?: string | null;
  role?: string | null;
};

type AgencyRow = {
  id: string;
  name?: string | null;
};

type VehicleRow = {
  id: string;
  agency_id?: string | null;
  agency_name?: string | null;
  name?: string | null;
  plate_number?: string | null;
  make?: string | null;
  model?: string | null;
  vehicle_type?: string | null;
  status?: string | null;
  health_score?: number | null;
  mileage?: number | null;
  mileage_since_last_service?: number | null;
  last_service_date?: string | null;
  brake_condition?: string | null;
  tire_condition?: string | null;
  battery_age?: number | null;
  vehicle_age?: number | null;
  driver_complaint?: string | null;
  driver_phone?: string | null;
  alerts_count?: number | null;
  created_at?: string | null;
};

const maxImportRows = 250;

function isDevelopment() {
  return process.env.NODE_ENV !== 'production';
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function logImport(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.info('[FleetGuardAI Fleet Import]', message, {
    supabaseConfigured: isSupabaseConfigured(),
    serviceRoleLoaded: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    ...(details || {}),
  });
}

function logImportError(message: string, error: unknown, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.error('[FleetGuardAI Fleet Import]', message, {
    error: getSupabaseErrorMessage(error),
    ...(details || {}),
  });
}

function getBearerToken(request: NextRequest) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

function encodeEq(value: string) {
  return encodeURIComponent(value);
}

function normalizeText(value: unknown) {
  return String(value || '').trim();
}

function normalizePlate(value: unknown) {
  return normalizeText(value).replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function toNumber(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue >= 0 ? Math.floor(numberValue) : 0;
}

function normalizeDate(value: unknown) {
  const text = normalizeText(value);
  return text || null;
}

function normalizeStatus(value: unknown, fallback: 'active' | 'maintenance' | 'inactive') {
  const status = normalizeText(value).toLowerCase();
  if (status === 'maintenance' || status === 'inactive' || status === 'active') return status;
  return fallback;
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

function normalizeImportRow(row: Partial<FleetCsvImportRow> & { rowNumber?: number }, index: number): NormalizedImportRow {
  const rowNumber = Number(row.rowNumber);

  return {
    rowNumber: Number.isFinite(rowNumber) && rowNumber >= 2 ? Math.floor(rowNumber) : index + 2,
    data: {
    vehicle_name: normalizeText(row.vehicle_name),
    plate_number: normalizeText(row.plate_number),
    vehicle_type: normalizeText(row.vehicle_type),
    mileage: normalizeText(row.mileage),
    battery_age: normalizeText(row.battery_age),
    vehicle_age: normalizeText(row.vehicle_age),
    last_service_date: normalizeText(row.last_service_date),
    insurance_expiry: normalizeText(row.insurance_expiry),
    psv_expiry: normalizeText(row.psv_expiry),
    inspection_expiry: normalizeText(row.inspection_expiry),
    driver_phone: normalizeText(row.driver_phone),
    status: normalizeText(row.status),
    },
  };
}

async function readPayload(request: NextRequest): Promise<ImportPayload> {
  try {
    return (await request.json()) as ImportPayload;
  } catch {
    return {};
  }
}

async function verifySupabaseUser(token: string) {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });
  const responseText = await response.text();
  const payload = responseText ? JSON.parse(responseText) as SupabaseAuthUser : {};

  if (!response.ok || !payload.id) {
    throw new Error(payload.msg || payload.error || 'Invalid or expired Supabase session.');
  }

  return {
    id: payload.id,
    email: payload.email || '',
  };
}

async function serviceRoleRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url } = getSupabaseConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!serviceRoleKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY. Add it to .env.local before importing fleet CSVs.');
  }

  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: 'application/json',
      'Accept-Profile': 'public',
      ...(init.body ? { 'Content-Type': 'application/json', 'Content-Profile': 'public' } : {}),
      ...(init.headers || {}),
    },
    cache: 'no-store',
  });
  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(`Supabase service role request failed for /rest/v1/${path} (${response.status} ${response.statusText}): ${responseText}`);
  }

  return responseText ? JSON.parse(responseText) as T : undefined as T;
}

async function getTenantProfile(userId: string) {
  const profiles = await serviceRoleRequest<UserProfileRow[]>(
    `users?id=eq.${encodeEq(userId)}&select=id,email,agency_id,role&limit=1`
  );
  const profile = profiles[0];

  if (!profile?.agency_id) {
    throw new Error('Your user profile is not linked to an agency yet. Complete agency onboarding before importing vehicles.');
  }

  return profile;
}

async function getAgencyName(agencyId: string) {
  const agencies = await serviceRoleRequest<AgencyRow[]>(
    `agencies?id=eq.${encodeEq(agencyId)}&select=id,name&limit=1`
  );

  return agencies[0]?.name || 'FleetGuardAI Agency';
}

function buildVehiclePayload(row: FleetCsvImportRow, agencyId: string, agencyName: string) {
  const vehicleName = normalizeText(row.vehicle_name);
  const plateNumber = normalizePlate(row.plate_number);
  const mileage = toNumber(row.mileage);
  const batteryAge = toNumber(row.battery_age);
  const vehicleAge = toNumber(row.vehicle_age);
  const { make, model } = splitVehicleName(vehicleName);
  const risk = calculateBreakdownRisk({
    mileageSinceLastService: mileage,
    lastServiceDate: normalizeDate(row.last_service_date),
    brakeCondition: 'good',
    tireCondition: 'good',
    batteryAgeMonths: batteryAge,
    driverComplaint: 'None',
    vehicleAgeYears: vehicleAge,
  });
  const fallbackStatus = risk.level === 'high' || risk.level === 'critical' ? 'maintenance' : 'active';

  return {
    risk,
    vehicle: {
      agency_id: agencyId,
      agency_name: agencyName,
      name: vehicleName,
      plate_number: plateNumber,
      make,
      model,
      vehicle_type: normalizeText(row.vehicle_type) || null,
      status: normalizeStatus(row.status, fallbackStatus),
      health_score: Math.max(100 - risk.score, 0),
      mileage,
      mileage_since_last_service: mileage,
      last_service_date: normalizeDate(row.last_service_date),
      brake_condition: 'good',
      tire_condition: 'good',
      battery_age: batteryAge,
      vehicle_age: vehicleAge,
      driver_complaint: 'None',
      alerts_count: risk.level === 'high' || risk.level === 'critical' ? 1 : 0,
      driver_phone: normalizeText(row.driver_phone) || null,
    },
    compliance: {
      agency_id: agencyId,
      vehicle_plate: plateNumber,
      vehicle_name: vehicleName,
      agency_name: agencyName,
      insurance_expiry: normalizeDate(row.insurance_expiry),
      psv_expiry: normalizeDate(row.psv_expiry),
      ntsa_inspection_expiry: normalizeDate(row.inspection_expiry),
      reminder_phone: normalizeText(row.driver_phone) || null,
      reminder_enabled: true,
    },
  };
}

function normalizeVehicleResponse(row: VehicleRow) {
  return {
    id: row.id,
    agency_id: row.agency_id || null,
    agency: row.agency_name || 'FleetGuardAI Agency',
    name: row.name || 'Vehicle',
    registration: row.plate_number || 'Unregistered',
    plate_number: row.plate_number || 'Unregistered',
    make: row.make || 'Vehicle',
    model: row.model || 'Unknown model',
    vehicle_type: row.vehicle_type || null,
    status: row.status === 'maintenance' ? 'maintenance' : 'active',
    health_score: row.health_score ?? 80,
    mileage: row.mileage ?? 0,
    mileage_since_last_service: row.mileage_since_last_service ?? row.mileage ?? 0,
    last_service: row.last_service_date || '',
    brake_condition: row.brake_condition || 'good',
    tire_condition: row.tire_condition || 'good',
    battery_age: row.battery_age ?? 0,
    vehicle_age: row.vehicle_age ?? 0,
    driver_complaint: row.driver_complaint || 'None',
    driver_phone: row.driver_phone || null,
    alerts_count: row.alerts_count ?? 0,
    created_at: row.created_at || new Date().toISOString(),
    source: 'supabase',
  };
}

function getFriendlyImportError(error: unknown, row: FleetCsvImportRow) {
  const message = getSupabaseErrorMessage(error);
  const plate = normalizePlate(row.plate_number);
  const lowerMessage = message.toLowerCase();

  if (lowerMessage.includes('duplicate key') || lowerMessage.includes('23505') || lowerMessage.includes('vehicles_plate_number')) {
    return `Duplicate plate_number "${plate}". A vehicle with this plate already exists in Supabase.`;
  }

  if (lowerMessage.includes('invalid input syntax') && lowerMessage.includes('date')) {
    return 'Invalid date format reached Supabase. Use YYYY-MM-DD for all date columns.';
  }

  if (lowerMessage.includes('invalid input syntax') && (lowerMessage.includes('integer') || lowerMessage.includes('numeric'))) {
    return 'Invalid number reached Supabase. mileage, battery_age, and vehicle_age must be 0 or higher.';
  }

  if (lowerMessage.includes('could not find') && lowerMessage.includes('column')) {
    return `${message} Run the latest Supabase migration before importing.`;
  }

  return message;
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonResponse({ success: false, error: 'Supabase is not configured.' }, 500);
  }

  const token = getBearerToken(request);
  if (!token) {
    return jsonResponse({ success: false, error: 'Authentication required before importing fleet CSVs.' }, 401);
  }

  let user: { id: string; email: string };

  try {
    user = await verifySupabaseUser(token);
  } catch (error) {
    logImportError('Supabase Auth verification failed.', error);
    return jsonResponse({ success: false, error: getSupabaseErrorMessage(error) }, 401);
  }

  const payload = await readPayload(request);
  const rows = Array.isArray(payload.rows)
    ? payload.rows.slice(0, maxImportRows).map((row, index) => normalizeImportRow(row, index))
    : [];

  if (!rows.length) {
    return jsonResponse({ success: false, error: 'No valid CSV rows were provided.' }, 400);
  }

  const invalidRows = addDuplicatePlateErrors(rows.map((row) => ({
    rowNumber: row.rowNumber,
    data: row.data,
    errors: validateFleetCsvRow(row.data),
  })))
    .map((row) => ({
      rowNumber: row.rowNumber,
      plateNumber: normalizePlate(row.data.plate_number),
      errors: row.errors,
    }))
    .filter((row) => row.errors.length > 0);

  if (invalidRows.length) {
    return jsonResponse({ success: false, error: 'CSV rows still contain validation errors.', invalidRows }, 400);
  }

  try {
    const profile = await getTenantProfile(user.id);
    const agencyName = await getAgencyName(profile.agency_id as string);
    const importedVehicles: ReturnType<typeof normalizeVehicleResponse>[] = [];
    const failedRows: Array<{ rowNumber: number; plateNumber: string; error: string }> = [];

    logImport('Starting tenant-scoped fleet CSV import.', {
      userId: user.id,
      agencyId: profile.agency_id,
      rowCount: rows.length,
    });

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index].data;
      const rowNumber = rows[index].rowNumber;
      const payloads = buildVehiclePayload(row, profile.agency_id as string, agencyName);

      try {
        const vehicleRows = await serviceRoleRequest<VehicleRow[]>('vehicles', {
          method: 'POST',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify(payloads.vehicle),
        });
        const vehicle = vehicleRows[0];

        if (!vehicle?.id) {
          throw new Error('Vehicle insert did not return an id.');
        }

        await serviceRoleRequest('predictions', {
          method: 'POST',
          headers: {
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            agency_id: profile.agency_id,
            vehicle_id: vehicle.id,
            vehicle_plate: vehicle.plate_number,
            score: payloads.risk.score,
            level: payloads.risk.level,
            reasons: payloads.risk.reasons,
            recommended_action: payloads.risk.recommendedAction,
          }),
        });

        await serviceRoleRequest('vehicle_compliance', {
          method: 'POST',
          headers: {
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            ...payloads.compliance,
            vehicle_id: vehicle.id,
          }),
        });

        importedVehicles.push(normalizeVehicleResponse(vehicle));
      } catch (error) {
        logImportError('Failed to import CSV row.', error, {
          rowNumber,
          plateNumber: normalizePlate(row.plate_number),
        });
        failedRows.push({
          rowNumber,
          plateNumber: normalizePlate(row.plate_number),
          error: getFriendlyImportError(error, row),
        });
      }
    }

    logImport('Fleet CSV import completed.', {
      agencyId: profile.agency_id,
      importedCount: importedVehicles.length,
      failedCount: failedRows.length,
    });

    return jsonResponse({
      success: importedVehicles.length > 0,
      importedCount: importedVehicles.length,
      failedRows,
      vehicles: importedVehicles,
      message: failedRows.length
        ? `Imported ${importedVehicles.length} vehicle(s). ${failedRows.length} row(s) could not be saved.`
        : `Imported ${importedVehicles.length} vehicle(s).`,
    }, importedVehicles.length ? 200 : 400);
  } catch (error) {
    logImportError('Fleet CSV import failed.', error, {
      userId: user.id,
      rowCount: rows.length,
    });

    return jsonResponse({
      success: false,
      error: getSupabaseErrorMessage(error),
    }, 500);
  }
}

export function GET() {
  return jsonResponse({ success: true, message: 'FleetGuardAI CSV import API is online.' });
}
