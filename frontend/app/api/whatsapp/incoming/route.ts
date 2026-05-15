import { NextRequest } from 'next/server';
import { calculateBreakdownRisk, type RiskLevel } from '../../../../lib/maintenanceRisk';
import { encodeEq, getSupabaseErrorMessage, isSupabaseConfigured, supabaseRequest } from '../../../../lib/supabaseClient';
import { normalizePlateNumber } from '../../../../lib/vehicles';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SupabaseVehicleRow = {
  id: string;
  agency_id?: string | null;
  name?: string | null;
  plate_number?: string | null;
  make?: string | null;
  model?: string | null;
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
  alerts_count?: number | null;
};

type ParsedIncomingMessage = {
  plateNumber: string;
  normalizedPlate: string;
  updateText: string;
};

const vehicleSelect =
  'id,agency_id,name,plate_number,make,model,status,health_score,mileage,mileage_since_last_service,last_service_date,brake_condition,tire_condition,battery_age,vehicle_age,driver_complaint,alerts_count';

function isDevelopment() {
  return process.env.NODE_ENV !== 'production';
}

function logWebhook(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.info('[FleetGuardAI WhatsApp Webhook]', message, {
    twilio: {
      accountSidLoaded: Boolean(process.env.TWILIO_ACCOUNT_SID),
      authTokenLoaded: Boolean(process.env.TWILIO_AUTH_TOKEN),
      whatsappFromLoaded: Boolean(process.env.TWILIO_WHATSAPP_FROM),
    },
    supabaseConfigured: isSupabaseConfigured(),
    ...(details || {}),
  });
}

function logWebhookError(message: string, error: unknown, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.error('[FleetGuardAI WhatsApp Webhook]', message, {
    error: getSupabaseErrorMessage(error),
    ...(details || {}),
  });
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function twimlResponse(message: string, status = 200) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(message)}</Message></Response>`, {
    status,
    headers: {
      'Content-Type': 'text/xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function normalizeTwilioPhone(value: string) {
  return value.replace(/^whatsapp:/i, '').trim();
}

function parseIncomingBody(body: string): ParsedIncomingMessage | null {
  const parts = body.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;

  const plateNumber = parts[0].trim().toUpperCase();
  const updateText = parts.slice(1).join(' ').trim();
  const normalizedPlate = normalizePlateNumber(plateNumber);

  if (!normalizedPlate || !updateText) return null;

  return {
    plateNumber,
    normalizedPlate,
    updateText,
  };
}

function toNumber(value: unknown, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function toCondition(value: unknown) {
  const condition = String(value || '').toLowerCase();
  return condition === 'fair' || condition === 'poor' ? condition : 'good';
}

function isClearMessage(message: string) {
  return ['ok', 'okay', 'fine', 'clear', 'all good', 'no issue', 'no issues'].includes(message.trim().toLowerCase());
}

function isServicedMessage(message: string) {
  const normalized = message.trim().toLowerCase();
  return normalized === 'serviced' || normalized.includes('service done') || normalized.includes('maintenance done');
}

async function findVehicleByPlate(normalizedPlate: string): Promise<SupabaseVehicleRow | null> {
  const exactRows = await supabaseRequest<SupabaseVehicleRow[]>(
    `vehicles?plate_number=eq.${encodeEq(normalizedPlate)}&select=${vehicleSelect}&limit=1`
  );

  if (exactRows[0]) return exactRows[0];

  const candidateRows = await supabaseRequest<SupabaseVehicleRow[]>(
    `vehicles?select=${vehicleSelect}&order=created_at.desc&limit=500`
  );

  return candidateRows.find((vehicle) => normalizePlateNumber(vehicle.plate_number) === normalizedPlate) || null;
}

function buildVehicleUpdate(vehicle: SupabaseVehicleRow, updateText: string, riskLevel: RiskLevel) {
  const normalizedMessage = updateText.trim().toLowerCase();
  const serviced = isServicedMessage(updateText);
  const clear = isClearMessage(updateText);
  const nextUpdate: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (serviced) {
    nextUpdate.driver_complaint = 'None';
    nextUpdate.status = 'active';
    nextUpdate.last_service_date = new Date().toISOString().slice(0, 10);
    nextUpdate.mileage_since_last_service = 0;
  } else if (clear) {
    nextUpdate.driver_complaint = 'None';
    nextUpdate.status = 'active';
  } else {
    nextUpdate.driver_complaint = updateText.trim();
  }

  if (!serviced && !clear) {
    if (normalizedMessage.includes('brake')) nextUpdate.brake_condition = 'poor';
    if (normalizedMessage.includes('tire') || normalizedMessage.includes('tyre') || normalizedMessage.includes('puncture')) {
      nextUpdate.tire_condition = 'poor';
    }
    if (normalizedMessage.includes('battery') || normalizedMessage.includes('start')) {
      nextUpdate.battery_age = Math.max(toNumber(vehicle.battery_age), 25);
    }
  }

  nextUpdate.status = riskLevel === 'high' || riskLevel === 'critical' ? 'maintenance' : nextUpdate.status || vehicle.status || 'active';

  return nextUpdate;
}

function buildRiskVehicle(vehicle: SupabaseVehicleRow, update: Record<string, unknown>) {
  return {
    mileageSinceLastService: toNumber(update.mileage_since_last_service ?? vehicle.mileage_since_last_service ?? vehicle.mileage),
    lastServiceDate: String(update.last_service_date ?? vehicle.last_service_date ?? ''),
    brakeCondition: String(update.brake_condition ?? vehicle.brake_condition ?? 'good'),
    tireCondition: String(update.tire_condition ?? vehicle.tire_condition ?? 'good'),
    batteryAgeMonths: toNumber(update.battery_age ?? vehicle.battery_age),
    driverComplaint: String(update.driver_complaint ?? vehicle.driver_complaint ?? 'None'),
    vehicleAgeYears: toNumber(vehicle.vehicle_age),
  };
}

async function saveIncomingMessage(input: {
  clientReference: string;
  vehicle: SupabaseVehicleRow | null;
  senderPhone: string;
  plateNumber: string;
  updateText: string;
  riskScore?: number;
  riskLevel?: RiskLevel;
  recommendedAction?: string;
}) {
  const body = {
    client_reference: input.clientReference,
    agency_id: input.vehicle?.agency_id || null,
    vehicle_id: input.vehicle?.id || null,
    vehicle_plate: input.vehicle?.plate_number || input.plateNumber,
    vehicle_name: input.vehicle?.name || `${input.vehicle?.make || ''} ${input.vehicle?.model || ''}`.trim() || null,
    sender_phone: input.senderPhone,
    direction: 'inbound',
    message: input.updateText,
    status: 'received',
    risk_score: input.riskScore ?? null,
    risk_level: input.riskLevel ?? null,
    recommended_action: input.recommendedAction ?? null,
    created_at: new Date().toISOString(),
  };

  try {
    await supabaseRequest('whatsapp_messages?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify(body),
    });
  } catch (error) {
    logWebhookError('Saving whatsapp_messages with tenant/Twilio columns failed. Retrying with legacy payload in case the database has not been migrated.', error);
    const { sender_phone: _senderPhone, agency_id: _agencyId, ...fallbackBody } = body;
    await supabaseRequest('whatsapp_messages?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify(fallbackBody),
    });
  }
}

async function savePrediction(vehicle: SupabaseVehicleRow, risk: ReturnType<typeof calculateBreakdownRisk>) {
  await supabaseRequest('predictions', {
    method: 'POST',
    prefer: 'return=minimal',
    body: JSON.stringify({
      vehicle_id: vehicle.id,
      agency_id: vehicle.agency_id || null,
      vehicle_plate: vehicle.plate_number,
      score: risk.score,
      level: risk.level,
      reasons: risk.reasons,
      recommended_action: risk.recommendedAction,
    }),
  });
}

async function createHighRiskAlert(vehicle: SupabaseVehicleRow, risk: ReturnType<typeof calculateBreakdownRisk>, updateText: string) {
  await supabaseRequest('alerts', {
    method: 'POST',
    prefer: 'return=minimal',
    body: JSON.stringify({
      vehicle_id: vehicle.id,
      agency_id: vehicle.agency_id || null,
      vehicle_plate: vehicle.plate_number,
      vehicle_name: vehicle.name || `${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'Vehicle',
      type: 'warning',
      component: 'whatsapp',
      message: `WhatsApp update raised ${risk.level} risk for ${vehicle.plate_number}: ${updateText}. ${risk.recommendedAction}`,
      severity: risk.level,
      status: 'active',
    }),
  });
}

export async function POST(request: NextRequest) {
  logWebhook('Incoming Twilio webhook received.');

  if (!isSupabaseConfigured()) {
    logWebhook('Supabase is not configured for webhook processing.');
    return twimlResponse('FleetGuardAI is not connected to Supabase yet. Please contact fleet support.');
  }

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch (error) {
    logWebhookError('Unable to parse Twilio form data.', error);
    return twimlResponse('FleetGuardAI could not read that update. Use: KDA234A brake noise');
  }

  const from = String(formData.get('From') || '');
  const body = String(formData.get('Body') || '');
  const messageSid = String(formData.get('MessageSid') || `twilio-${Date.now()}`);
  const senderPhone = normalizeTwilioPhone(from);
  const parsed = parseIncomingBody(body);

  logWebhook('Parsed incoming webhook form data.', {
    from: senderPhone || 'missing',
    messageSid,
    bodyLength: body.length,
    parsed: Boolean(parsed),
  });

  if (!parsed) {
    return twimlResponse('Format not recognized. Send updates like: KDA234A brake noise');
  }

  try {
    const vehicle = await findVehicleByPlate(parsed.normalizedPlate);

    if (!vehicle) {
      await saveIncomingMessage({
        clientReference: messageSid,
        vehicle: null,
        senderPhone,
        plateNumber: parsed.plateNumber,
        updateText: parsed.updateText,
      }).catch((error) => logWebhookError('Failed to save unmatched incoming WhatsApp message.', error));

      logWebhook('Vehicle plate was not found in Supabase.', {
        plateNumber: parsed.plateNumber,
        normalizedPlate: parsed.normalizedPlate,
        messageSid,
      });

      return twimlResponse(`FleetGuardAI could not find vehicle ${parsed.plateNumber}. Check the plate number and try again.`);
    }

    const preliminaryUpdate = buildVehicleUpdate(vehicle, parsed.updateText, 'low');
    const risk = calculateBreakdownRisk(buildRiskVehicle(vehicle, preliminaryUpdate));
    const updatePayload = {
      ...buildVehicleUpdate(vehicle, parsed.updateText, risk.level),
      health_score: Math.max(100 - risk.score, 0),
      alerts_count:
        risk.level === 'high' || risk.level === 'critical'
          ? Math.max(toNumber(vehicle.alerts_count), 0) + 1
          : Math.max(toNumber(vehicle.alerts_count), 0),
    };

    await supabaseRequest(`vehicles?id=eq.${encodeEq(vehicle.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: JSON.stringify(updatePayload),
    });

    await saveIncomingMessage({
      clientReference: messageSid,
      vehicle,
      senderPhone,
      plateNumber: parsed.plateNumber,
      updateText: parsed.updateText,
      riskScore: risk.score,
      riskLevel: risk.level,
      recommendedAction: risk.recommendedAction,
    });

    await savePrediction(vehicle, risk).catch((error) => logWebhookError('Failed to save webhook prediction.', error));

    if (risk.level === 'high' || risk.level === 'critical') {
      await createHighRiskAlert(vehicle, risk, parsed.updateText).catch((error) =>
        logWebhookError('Failed to create high-risk WhatsApp alert.', error)
      );
    }

    logWebhook('Vehicle update processed successfully.', {
      vehicleId: vehicle.id,
      plateNumber: vehicle.plate_number,
      riskScore: risk.score,
      riskLevel: risk.level,
      messageSid,
    });

    return twimlResponse(
      `FleetGuardAI received ${vehicle.plate_number || parsed.plateNumber}: ${parsed.updateText}. Risk is ${risk.score}/100 (${risk.level}).`
    );
  } catch (error) {
    logWebhookError('Webhook processing failed.', error, {
      plateNumber: parsed.plateNumber,
      messageSid,
    });

    return twimlResponse('FleetGuardAI could not process that update right now. Please try again shortly.');
  }
}

export function GET() {
  return twimlResponse('FleetGuardAI WhatsApp webhook is online. Send: KDA234A brake noise');
}
