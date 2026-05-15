import { NextRequest } from 'next/server';
import { getSupabaseConfig, getSupabaseErrorMessage, isSupabaseConfigured } from '../../../../lib/supabaseClient';
import { sendTwilioWhatsAppMessage } from '../../../../lib/twilioWhatsApp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AgencyRow = {
  id: string;
  name?: string | null;
  phone?: string | null;
};

type VehicleRow = {
  id: string;
  agency_id?: string | null;
  agency_name?: string | null;
  name?: string | null;
  plate_number?: string | null;
  health_score?: number | null;
  mileage_since_last_service?: number | null;
  driver_complaint?: string | null;
  driver_phone?: string | null;
};

type ComplianceRow = {
  id: string;
  agency_id?: string | null;
  vehicle_id?: string | null;
  vehicle_plate?: string | null;
  vehicle_name?: string | null;
  agency_name?: string | null;
  insurance_expiry?: string | null;
  psv_expiry?: string | null;
  ntsa_inspection_expiry?: string | null;
  reminder_phone?: string | null;
  reminder_enabled?: boolean | null;
};

type PredictionRow = {
  id: string;
  agency_id?: string | null;
  vehicle_id?: string | null;
  vehicle_plate?: string | null;
  score?: number | null;
  level?: string | null;
  recommended_action?: string | null;
  created_at?: string | null;
};

type WhatsAppMessageRow = {
  id: string;
  agency_id?: string | null;
  vehicle_id?: string | null;
  vehicle_plate?: string | null;
  vehicle_name?: string | null;
  message?: string | null;
  created_at?: string | null;
};

type AlertCandidate = {
  alertType: string;
  agencyId: string;
  vehicleId: string | null;
  vehiclePlate: string;
  vehicleName: string;
  component: string;
  message: string;
  severity: 'medium' | 'high' | 'critical';
  recipientPhone?: string | null;
  cooldownHours: number;
};

const expiryWindowDays = 7;
const serviceMileageThreshold = 5000;
const complaintLookbackDays = 14;
const repeatedComplaintThreshold = 2;
const defaultCooldownHours = 24;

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

function logScheduler(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.info('[FleetGuardAI Alert Scheduler]', message, {
    supabaseConfigured: isSupabaseConfigured(),
    serviceRoleLoaded: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    schedulerSecretLoaded: Boolean(process.env.ALERT_SCHEDULER_SECRET),
    ...(details || {}),
  });
}

function logSchedulerError(message: string, error: unknown, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.error('[FleetGuardAI Alert Scheduler]', message, {
    error: getSupabaseErrorMessage(error),
    ...(details || {}),
  });
}

function getSchedulerSecret(request: NextRequest) {
  const authorization = request.headers.get('authorization') || '';
  return authorization.replace(/^Bearer\s+/i, '').trim() || request.headers.get('x-scheduler-secret') || '';
}

function verifySchedulerRequest(request: NextRequest) {
  const expectedSecret = process.env.ALERT_SCHEDULER_SECRET || '';
  if (!expectedSecret) {
    return { ok: false, status: 500, error: 'Missing ALERT_SCHEDULER_SECRET. Set it before enabling scheduler runs.' };
  }

  if (getSchedulerSecret(request) !== expectedSecret) {
    return { ok: false, status: 401, error: 'Unauthorized scheduler request.' };
  }

  return { ok: true, status: 200, error: '' };
}

function encodeEq(value: string) {
  return encodeURIComponent(value);
}

function toText(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function toNumber(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function normalizePlate(value: unknown) {
  return toText(value).replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function daysUntil(dateValue?: string | null) {
  if (!dateValue) return 9999;
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return 9999;
  return Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

function formatExpiryCountdown(days: number) {
  if (days < 0) return `expired ${Math.abs(days)} day(s) ago`;
  if (days === 0) return 'expires today';
  return `expires in ${days} day(s)`;
}

function isComplaintMessage(value?: string | null) {
  const normalized = toText(value).toLowerCase();
  return Boolean(normalized) && !['ok', 'okay', 'fine', 'clear', 'all good', 'no issue', 'no issues', 'serviced'].includes(normalized);
}

function getVehicleLabel(vehicle?: VehicleRow | null, fallbackPlate = 'Vehicle') {
  return toText(vehicle?.name, '') || toText(vehicle?.plate_number, fallbackPlate);
}

async function serviceRoleRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url } = getSupabaseConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!serviceRoleKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY. Add it before running automated alert scheduling.');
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

function getAgencyPhone(agenciesById: Map<string, AgencyRow>, agencyId: string) {
  const phone = agenciesById.get(agencyId)?.phone;
  return phone && !['no phone', 'no phone provided', 'n/a', 'none'].includes(phone.toLowerCase()) ? phone : '';
}

function buildComplianceCandidates(input: {
  complianceRows: ComplianceRow[];
  vehiclesById: Map<string, VehicleRow>;
  agenciesById: Map<string, AgencyRow>;
}): AlertCandidate[] {
  const documents = [
    ['insurance', 'Insurance', 'insurance_expiry'],
    ['psv', 'PSV', 'psv_expiry'],
    ['inspection', 'NTSA inspection', 'ntsa_inspection_expiry'],
  ] as const;

  return input.complianceRows.flatMap((record) => {
    if (record.reminder_enabled === false || !record.agency_id) return [];

    const vehicle = record.vehicle_id ? input.vehiclesById.get(record.vehicle_id) : null;
    const vehiclePlate = normalizePlate(record.vehicle_plate || vehicle?.plate_number);
    const vehicleName = toText(record.vehicle_name, getVehicleLabel(vehicle, vehiclePlate));
    const recipientPhone = toText(record.reminder_phone) || toText(vehicle?.driver_phone) || getAgencyPhone(input.agenciesById, record.agency_id);

    return documents.flatMap(([type, label, field]) => {
      const expiry = record[field];
      const days = daysUntil(expiry);
      if (days > expiryWindowDays) return [];

      return [{
        alertType: `compliance_${type}`,
        agencyId: record.agency_id as string,
        vehicleId: record.vehicle_id || vehicle?.id || null,
        vehiclePlate,
        vehicleName,
        component: 'compliance',
        severity: days <= 0 ? 'critical' : 'high',
        recipientPhone,
        cooldownHours: defaultCooldownHours,
        message: `${label} for ${vehiclePlate || vehicleName} ${formatExpiryCountdown(days)}. Renew before dispatch.`,
      }];
    });
  });
}

function buildVehicleRiskCandidates(input: {
  vehicles: VehicleRow[];
  agenciesById: Map<string, AgencyRow>;
}): AlertCandidate[] {
  return input.vehicles.flatMap((vehicle) => {
    if (!vehicle.agency_id || toNumber(vehicle.health_score) >= 40) return [];

    return [{
      alertType: 'vehicle_health_critical',
      agencyId: vehicle.agency_id,
      vehicleId: vehicle.id,
      vehiclePlate: normalizePlate(vehicle.plate_number),
      vehicleName: getVehicleLabel(vehicle),
      component: 'maintenance',
      severity: 'critical',
      recipientPhone: toText(vehicle.driver_phone) || getAgencyPhone(input.agenciesById, vehicle.agency_id),
      cooldownHours: defaultCooldownHours,
      message: `${normalizePlate(vehicle.plate_number)} health score is ${toNumber(vehicle.health_score)}/100. Remove from active fleet and inspect immediately.`,
    }];
  });
}

function buildPredictionCandidates(input: {
  predictions: PredictionRow[];
  vehiclesById: Map<string, VehicleRow>;
  agenciesById: Map<string, AgencyRow>;
}): AlertCandidate[] {
  const seenVehicles = new Set<string>();

  return input.predictions.flatMap((prediction) => {
    const level = toText(prediction.level).toLowerCase();
    const vehicleKey = prediction.vehicle_id || normalizePlate(prediction.vehicle_plate);
    if (!prediction.agency_id || !vehicleKey || seenVehicles.has(vehicleKey) || !['high', 'critical'].includes(level)) return [];
    seenVehicles.add(vehicleKey);

    const vehicle = prediction.vehicle_id ? input.vehiclesById.get(prediction.vehicle_id) : null;

    return [{
      alertType: 'prediction_high_risk',
      agencyId: prediction.agency_id,
      vehicleId: prediction.vehicle_id || vehicle?.id || null,
      vehiclePlate: normalizePlate(prediction.vehicle_plate || vehicle?.plate_number),
      vehicleName: getVehicleLabel(vehicle, normalizePlate(prediction.vehicle_plate)),
      component: 'maintenance',
      severity: level === 'critical' ? 'critical' : 'high',
      recipientPhone: toText(vehicle?.driver_phone) || getAgencyPhone(input.agenciesById, prediction.agency_id),
      cooldownHours: defaultCooldownHours,
      message: `${normalizePlate(prediction.vehicle_plate || vehicle?.plate_number)} prediction is ${prediction.score || 0}/100 (${level}). ${toText(prediction.recommended_action, 'Schedule maintenance immediately.')}`,
    }];
  });
}

function buildServiceCandidates(input: {
  vehicles: VehicleRow[];
  agenciesById: Map<string, AgencyRow>;
}): AlertCandidate[] {
  return input.vehicles.flatMap((vehicle) => {
    const mileage = toNumber(vehicle.mileage_since_last_service);
    if (!vehicle.agency_id || mileage <= serviceMileageThreshold) return [];

    return [{
      alertType: 'service_overdue',
      agencyId: vehicle.agency_id,
      vehicleId: vehicle.id,
      vehiclePlate: normalizePlate(vehicle.plate_number),
      vehicleName: getVehicleLabel(vehicle),
      component: 'maintenance',
      severity: mileage > serviceMileageThreshold * 2 ? 'critical' : 'high',
      recipientPhone: toText(vehicle.driver_phone) || getAgencyPhone(input.agenciesById, vehicle.agency_id),
      cooldownHours: defaultCooldownHours,
      message: `${normalizePlate(vehicle.plate_number)} is overdue for service at ${mileage.toLocaleString()} km since last service.`,
    }];
  });
}

function buildComplaintCandidates(input: {
  messages: WhatsAppMessageRow[];
  vehiclesById: Map<string, VehicleRow>;
  agenciesById: Map<string, AgencyRow>;
}): AlertCandidate[] {
  const grouped = input.messages.reduce((groups, message) => {
    if (!message.agency_id || !isComplaintMessage(message.message)) return groups;
    const key = message.vehicle_id || `${message.agency_id}:${normalizePlate(message.vehicle_plate)}`;
    if (!key) return groups;
    const group = groups.get(key) || [];
    group.push(message);
    groups.set(key, group);
    return groups;
  }, new Map<string, WhatsAppMessageRow[]>());

  return Array.from(grouped.values()).flatMap((messages) => {
    if (messages.length < repeatedComplaintThreshold) return [];
    const latest = messages[0];
    if (!latest.agency_id) return [];
    const vehicle = latest.vehicle_id ? input.vehiclesById.get(latest.vehicle_id) : null;
    const vehiclePlate = normalizePlate(latest.vehicle_plate || vehicle?.plate_number);

    return [{
      alertType: 'repeated_driver_complaints',
      agencyId: latest.agency_id,
      vehicleId: latest.vehicle_id || vehicle?.id || null,
      vehiclePlate,
      vehicleName: toText(latest.vehicle_name, getVehicleLabel(vehicle, vehiclePlate)),
      component: 'whatsapp',
      severity: 'high',
      recipientPhone: toText(vehicle?.driver_phone) || getAgencyPhone(input.agenciesById, latest.agency_id),
      cooldownHours: defaultCooldownHours,
      message: `${vehiclePlate || 'Vehicle'} has ${messages.length} driver complaints in the last ${complaintLookbackDays} days. Latest: ${toText(latest.message, 'No message text')}`,
    }];
  });
}

async function hasRecentSchedulerAlert(candidate: AlertCandidate, now = new Date()) {
  const cooldownMs = candidate.cooldownHours * 60 * 60 * 1000;
  const cutoff = new Date(now.getTime() - cooldownMs).toISOString();
  const vehicleFilter = candidate.vehicleId
    ? `vehicle_id=eq.${encodeEq(candidate.vehicleId)}`
    : `vehicle_plate=eq.${encodeEq(candidate.vehiclePlate)}`;
  const rows = await serviceRoleRequest<Array<{ id: string }>>(
    `alerts?agency_id=eq.${encodeEq(candidate.agencyId)}&alert_type=eq.${encodeEq(candidate.alertType)}&${vehicleFilter}&last_sent_at=gte.${encodeEq(cutoff)}&select=id&limit=1`
  );

  return rows.length > 0;
}

async function insertPendingAlert(candidate: AlertCandidate, now = new Date()) {
  const clientReference = `scheduler-${candidate.alertType}-${candidate.vehicleId || candidate.vehiclePlate}-${now.toISOString().slice(0, 10)}`;
  const rows = await serviceRoleRequest<Array<{ id: string }>>('alerts?on_conflict=client_reference', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify({
      client_reference: clientReference,
      agency_id: candidate.agencyId,
      vehicle_id: candidate.vehicleId,
      vehicle_plate: candidate.vehiclePlate,
      vehicle_name: candidate.vehicleName,
      type: 'warning',
      component: candidate.component,
      message: candidate.message,
      severity: candidate.severity,
      status: 'pending',
      recipient_phone: candidate.recipientPhone || null,
      alert_type: candidate.alertType,
      last_sent_at: now.toISOString(),
      cooldown_hours: candidate.cooldownHours,
      created_at: now.toISOString(),
    }),
  });

  if (!rows[0]?.id) throw new Error('Scheduler alert insert did not return an id.');
  return rows[0].id;
}

async function patchAlertStatus(alertId: string, input: {
  status: 'sent' | 'failed';
  providerMessageSid?: string;
  errorMessage?: string;
}) {
  await serviceRoleRequest(`alerts?id=eq.${encodeEq(alertId)}`, {
    method: 'PATCH',
    headers: {
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      status: input.status,
      provider_message_sid: input.providerMessageSid || null,
      error_message: input.errorMessage || null,
    }),
  });
}

async function insertOutboundMessage(alertId: string, candidate: AlertCandidate, input: {
  status: 'sent' | 'failed';
  providerMessageSid?: string;
  errorMessage?: string;
  createdAt: string;
}) {
  await serviceRoleRequest('whatsapp_messages?on_conflict=client_reference', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      client_reference: `scheduler-outbound-${alertId}`,
      agency_id: candidate.agencyId,
      vehicle_id: candidate.vehicleId,
      vehicle_plate: candidate.vehiclePlate,
      vehicle_name: candidate.vehicleName,
      recipient_phone: candidate.recipientPhone || null,
      direction: 'outbound',
      message: candidate.message,
      status: input.status,
      provider_message_sid: input.providerMessageSid || null,
      error_message: input.errorMessage || null,
      created_at: input.createdAt,
    }),
  });
}

async function processCandidate(candidate: AlertCandidate) {
  const now = new Date();
  if (await hasRecentSchedulerAlert(candidate, now)) {
    return { action: 'skipped', reason: 'cooldown', alertType: candidate.alertType };
  }

  const alertId = await insertPendingAlert(candidate, now);
  let status: 'sent' | 'failed' = 'failed';
  let providerMessageSid: string | undefined;
  let errorMessage: string | undefined;

  try {
    if (!candidate.recipientPhone) {
      throw new Error('No recipient phone found for scheduler WhatsApp notification.');
    }

    const result = await sendTwilioWhatsAppMessage({
      recipientPhone: candidate.recipientPhone,
      message: candidate.message,
    });
    status = 'sent';
    providerMessageSid = result.messageSid;
  } catch (error) {
    errorMessage = getSupabaseErrorMessage(error);
  }

  await patchAlertStatus(alertId, {
    status,
    providerMessageSid,
    errorMessage,
  });
  await insertOutboundMessage(alertId, candidate, {
    status,
    providerMessageSid,
    errorMessage,
    createdAt: now.toISOString(),
  });

  return {
    action: 'created',
    alertId,
    alertType: candidate.alertType,
    status,
    vehiclePlate: candidate.vehiclePlate,
    error: errorMessage,
  };
}

async function runScheduler() {
  const now = new Date();
  const complaintCutoff = new Date(now.getTime() - complaintLookbackDays * 24 * 60 * 60 * 1000).toISOString();
  const [agencies, vehicles, complianceRows, predictions, messages] = await Promise.all([
    serviceRoleRequest<AgencyRow[]>('agencies?select=id,name,phone'),
    serviceRoleRequest<VehicleRow[]>('vehicles?select=id,agency_id,agency_name,name,plate_number,health_score,mileage_since_last_service,driver_complaint,driver_phone'),
    serviceRoleRequest<ComplianceRow[]>('vehicle_compliance?select=id,agency_id,vehicle_id,vehicle_plate,vehicle_name,agency_name,insurance_expiry,psv_expiry,ntsa_inspection_expiry,reminder_phone,reminder_enabled'),
    serviceRoleRequest<PredictionRow[]>('predictions?select=id,agency_id,vehicle_id,vehicle_plate,score,level,recommended_action,created_at&order=created_at.desc&limit=1000'),
    serviceRoleRequest<WhatsAppMessageRow[]>(`whatsapp_messages?direction=eq.inbound&created_at=gte.${encodeEq(complaintCutoff)}&select=id,agency_id,vehicle_id,vehicle_plate,vehicle_name,message,created_at&order=created_at.desc`),
  ]);
  const agenciesById = new Map(agencies.map((agency) => [agency.id, agency]));
  const vehiclesById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const candidates = [
    ...buildComplianceCandidates({ complianceRows, vehiclesById, agenciesById }),
    ...buildVehicleRiskCandidates({ vehicles, agenciesById }),
    ...buildPredictionCandidates({ predictions, vehiclesById, agenciesById }),
    ...buildServiceCandidates({ vehicles, agenciesById }),
    ...buildComplaintCandidates({ messages, vehiclesById, agenciesById }),
  ].filter((candidate) => candidate.agencyId);

  logScheduler('Scheduler checks completed; processing candidates.', {
    vehicles: vehicles.length,
    complianceRows: complianceRows.length,
    predictions: predictions.length,
    whatsappMessages: messages.length,
    candidates: candidates.length,
  });

  const results = [];
  for (const candidate of candidates) {
    try {
      results.push(await processCandidate(candidate));
    } catch (error) {
      logSchedulerError('Candidate processing failed.', error, {
        alertType: candidate.alertType,
        vehicleId: candidate.vehicleId,
        vehiclePlate: candidate.vehiclePlate,
        agencyId: candidate.agencyId,
      });
      results.push({
        action: 'failed',
        alertType: candidate.alertType,
        vehiclePlate: candidate.vehiclePlate,
        error: getSupabaseErrorMessage(error),
      });
    }
  }

  return {
    checkedAt: now.toISOString(),
    candidates: candidates.length,
    created: results.filter((result) => result.action === 'created').length,
    skipped: results.filter((result) => result.action === 'skipped').length,
    failed: results.filter((result) => result.action === 'failed').length,
    sent: results.filter((result) => result.status === 'sent').length,
    sendFailed: results.filter((result) => result.status === 'failed').length,
    results,
  };
}

async function handleSchedulerRequest(request: NextRequest) {
  const auth = verifySchedulerRequest(request);
  if (!auth.ok) {
    return jsonResponse({ success: false, error: auth.error }, auth.status);
  }

  if (!isSupabaseConfigured()) {
    return jsonResponse({ success: false, error: 'Supabase is not configured.' }, 500);
  }

  try {
    logScheduler('Scheduler run started.');
    const result = await runScheduler();
    logScheduler('Scheduler run completed.', result);
    return jsonResponse({ success: true, ...result });
  } catch (error) {
    logSchedulerError('Scheduler run failed.', error);
    return jsonResponse({ success: false, error: getSupabaseErrorMessage(error) }, 500);
  }
}

export async function POST(request: NextRequest) {
  return handleSchedulerRequest(request);
}

export async function GET(request: NextRequest) {
  return handleSchedulerRequest(request);
}
