import { isSupabaseConfigured, supabaseRequest } from './supabaseClient';
import { getCurrentAgencyId, withAgencyScope } from './tenant';
import { getStoredAuthSession } from './auth';

export type WhatsAppAlertStatus = 'pending' | 'sent' | 'failed';

export type WhatsAppAlertRequest = {
  vehiclePlate: string;
  vehicleId: string | number;
  vehicleName: string;
  message: string;
  recipientPhone?: string;
};

export type WhatsAppAlertRecord = WhatsAppAlertRequest & {
  id: string;
  status: WhatsAppAlertStatus;
  timestamp: string;
  providerMessageSid?: string;
  errorMessage?: string;
};

const alertsStorageKey = 'fleetguard_whatsapp_alerts_sent';

function isUuid(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizeStatus(value: unknown): WhatsAppAlertStatus {
  return value === 'sent' || value === 'failed' || value === 'pending' ? value : 'pending';
}

function normalizeSupabaseAlert(row: Record<string, unknown>, index = 0): WhatsAppAlertRecord {
  const plate = String(row.vehicle_plate || row.plate_number || 'N/A').toUpperCase();

  return {
    id: String(row.client_reference || row.id || `supabase-alert-${index}`),
    vehiclePlate: plate,
    vehicleId: String(row.vehicle_id || plate || 'unknown'),
    vehicleName: String(row.vehicle_name || 'Vehicle'),
    message: String(row.message || 'No WhatsApp alert message available.'),
    recipientPhone: typeof row.recipient_phone === 'string' ? row.recipient_phone : undefined,
    status: normalizeStatus(row.status),
    timestamp: String(row.created_at || row.sent_at || new Date().toISOString()),
    providerMessageSid: typeof row.provider_message_sid === 'string' ? row.provider_message_sid : undefined,
    errorMessage: typeof row.error_message === 'string' ? row.error_message : undefined,
  };
}

function dedupeAlerts(alerts: WhatsAppAlertRecord[]) {
  const seen = new Set<string>();

  return alerts.filter((alert) => {
    const key = alert.id || `${alert.vehiclePlate}-${alert.message}-${alert.timestamp}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getSupabaseWhatsAppAlerts(): Promise<WhatsAppAlertRecord[]> {
  let rows: Record<string, unknown>[];

  try {
    rows = await supabaseRequest<Record<string, unknown>[]>(
      await withAgencyScope('alerts?component=eq.whatsapp_alert&select=id,client_reference,agency_id,vehicle_id,vehicle_plate,vehicle_name,message,status,recipient_phone,provider_message_sid,error_message,created_at&order=created_at.desc')
    );
  } catch (error) {
    console.warn('Supabase alerts table is missing outbound Twilio columns. Reading legacy WhatsApp alerts.', error);
    rows = await supabaseRequest<Record<string, unknown>[]>(
      await withAgencyScope('alerts?component=eq.whatsapp_alert&select=id,client_reference,agency_id,vehicle_id,vehicle_plate,vehicle_name,message,status,created_at&order=created_at.desc')
    );
  }

  return rows.map(normalizeSupabaseAlert);
}

async function saveSupabaseWhatsAppAlert(alert: WhatsAppAlertRecord) {
  const vehicleId = isUuid(alert.vehicleId) ? alert.vehicleId : null;
  const agencyId = await getCurrentAgencyId();
  const severity = alert.status === 'failed' ? 'medium' : 'low';
  const createdAt = alert.timestamp || new Date().toISOString();
  const alertBody = {
    client_reference: alert.id,
    agency_id: agencyId,
    vehicle_id: vehicleId,
    vehicle_plate: alert.vehiclePlate,
    vehicle_name: alert.vehicleName,
    type: alert.status === 'failed' ? 'warning' : 'info',
    component: 'whatsapp_alert',
    message: alert.message,
    severity,
    status: alert.status,
    recipient_phone: alert.recipientPhone || null,
    provider_message_sid: alert.providerMessageSid || null,
    error_message: alert.errorMessage || null,
    created_at: createdAt,
  };
  const messageBody = {
    client_reference: `outbound-${alert.id}`,
    agency_id: agencyId,
    vehicle_id: vehicleId,
    vehicle_plate: alert.vehiclePlate,
    vehicle_name: alert.vehicleName,
    direction: 'outbound',
    message: alert.message,
    status: alert.status,
    recipient_phone: alert.recipientPhone || null,
    provider_message_sid: alert.providerMessageSid || null,
    error_message: alert.errorMessage || null,
    created_at: createdAt,
  };

  try {
    await supabaseRequest('alerts?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: JSON.stringify(alertBody),
    });
  } catch (error) {
    console.warn('Supabase alerts table is missing outbound Twilio columns. Retrying with legacy alert payload.', error);
    const { recipient_phone: _recipientPhone, provider_message_sid: _providerMessageSid, error_message: _errorMessage, ...legacyAlertBody } = alertBody;
    await supabaseRequest('alerts?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: JSON.stringify(legacyAlertBody),
    });
  }

  try {
    await supabaseRequest('whatsapp_messages?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: JSON.stringify(messageBody),
    });
  } catch (error) {
    console.warn('Supabase whatsapp_messages table is missing outbound Twilio columns. Retrying with legacy message payload.', error);
    const { recipient_phone: _recipientPhone, provider_message_sid: _providerMessageSid, error_message: _errorMessage, ...legacyMessageBody } = messageBody;
    await supabaseRequest('whatsapp_messages?on_conflict=client_reference', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: JSON.stringify(legacyMessageBody),
    });
  }
}

export function readWhatsAppAlerts(): WhatsAppAlertRecord[] {
  if (typeof window === 'undefined') return [];

  try {
    const parsed = JSON.parse(window.localStorage.getItem(alertsStorageKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWhatsAppAlerts(alerts: WhatsAppAlertRecord[]) {
  if (typeof window === 'undefined') return alerts;

  const trimmedAlerts = alerts.slice(0, 50);
  window.localStorage.setItem(alertsStorageKey, JSON.stringify(trimmedAlerts));
  return trimmedAlerts;
}

export function upsertWhatsAppAlert(alert: WhatsAppAlertRecord) {
  const existingAlerts = readWhatsAppAlerts();
  const nextAlerts = existingAlerts.some((item) => item.id === alert.id)
    ? existingAlerts.map((item) => (item.id === alert.id ? alert : item))
    : [alert, ...existingAlerts];

  if (isSupabaseConfigured()) {
    void saveSupabaseWhatsAppAlert(alert).catch((error) => {
      console.warn('Supabase WhatsApp alert sync failed. Local alert was preserved.', error);
    });
  }

  return saveWhatsAppAlerts(nextAlerts);
}

export async function getWhatsAppAlerts(): Promise<WhatsAppAlertRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const alerts = await getSupabaseWhatsAppAlerts();
      return dedupeAlerts([...alerts, ...readWhatsAppAlerts()]);
    } catch (error) {
      console.warn('Supabase WhatsApp alerts unavailable. Falling back to local alerts.', error);
    }
  }

  return readWhatsAppAlerts();
}

export function createWhatsAppAlert(request: WhatsAppAlertRequest): WhatsAppAlertRecord {
  return {
    ...request,
    id: `whatsapp-alert-${Date.now()}`,
    status: 'pending',
    timestamp: new Date().toISOString(),
  };
}

export async function sendWhatsAppAlert(alert: WhatsAppAlertRecord): Promise<WhatsAppAlertRecord> {
  const recipientPhone = alert.recipientPhone?.trim();

  if (!recipientPhone) {
    throw new Error('Recipient phone is required before sending a WhatsApp alert.');
  }

  console.info('[FleetGuardAI WhatsApp Alert] Sending outbound Twilio alert.', {
    vehicleId: alert.vehicleId,
    vehiclePlate: alert.vehiclePlate,
    recipientPhone,
  });

  const session = getStoredAuthSession();
  const response = await fetch('/api/whatsapp/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify({
      vehicleId: alert.vehicleId,
      recipientPhone,
      message: alert.message,
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result?.success !== true) {
    const errorMessage = typeof result?.error === 'string' ? result.error : 'Twilio WhatsApp send failed.';
    console.error('[FleetGuardAI WhatsApp Alert] Twilio outbound alert failed.', {
      vehicleId: alert.vehicleId,
      vehiclePlate: alert.vehiclePlate,
      recipientPhone,
      error: errorMessage,
    });
    throw new Error(errorMessage);
  }

  console.info('[FleetGuardAI WhatsApp Alert] Twilio outbound alert sent.', {
    vehicleId: alert.vehicleId,
    vehiclePlate: alert.vehiclePlate,
    recipientPhone,
    messageSid: result.messageSid,
  });

  return {
    ...alert,
    recipientPhone,
    status: 'sent',
    providerMessageSid: typeof result.messageSid === 'string' ? result.messageSid : undefined,
    timestamp: new Date().toISOString(),
  };
}

export async function sendWhatsAppAlertWithProvider(
  request: WhatsAppAlertRequest,
  provider = sendWhatsAppAlert
) {
  const pendingAlert = createWhatsAppAlert(request);
  upsertWhatsAppAlert(pendingAlert);
  const deliveredAlert = await provider(pendingAlert);
  upsertWhatsAppAlert(deliveredAlert);
  return deliveredAlert;
}
