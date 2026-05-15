import type { RiskLevel } from './maintenanceRisk';
import { isSupabaseConfigured, supabaseRequest } from './supabaseClient';

export type WhatsAppActivity = {
  id: string;
  plateNumber: string;
  vehicleId: string | number;
  vehicleName: string;
  message: string;
  status: string;
  riskScore: number;
  riskLevel: RiskLevel;
  recommendedAction: string;
  createdAt: string;
};

const activityStorageKey = 'fleetguard_whatsapp_activity';

function isUuid(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function saveSupabaseWhatsAppActivity(activity: WhatsAppActivity) {
  await supabaseRequest('whatsapp_messages?on_conflict=client_reference', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: JSON.stringify({
      client_reference: activity.id,
      vehicle_id: isUuid(activity.vehicleId) ? activity.vehicleId : null,
      vehicle_plate: activity.plateNumber,
      vehicle_name: activity.vehicleName,
      direction: 'inbound',
      message: activity.message,
      status: 'received',
      risk_score: activity.riskScore,
      risk_level: activity.riskLevel,
      recommended_action: activity.recommendedAction,
      created_at: activity.createdAt,
    }),
  });
}

export function readWhatsAppActivity(): WhatsAppActivity[] {
  if (typeof window === 'undefined') return [];

  try {
    const parsed = JSON.parse(window.localStorage.getItem(activityStorageKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWhatsAppActivity(activity: WhatsAppActivity) {
  if (typeof window === 'undefined') return [activity];

  const activities = [activity, ...readWhatsAppActivity()].slice(0, 25);
  window.localStorage.setItem(activityStorageKey, JSON.stringify(activities));

  if (isSupabaseConfigured()) {
    void saveSupabaseWhatsAppActivity(activity).catch((error) => {
      console.warn('Supabase WhatsApp activity sync failed. Local activity was preserved.', error);
    });
  }

  return activities;
}
