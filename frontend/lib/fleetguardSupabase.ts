import { encodeEq, supabaseRequest } from './supabaseClient';
import { withAgencyScope } from './tenant';

export type Agency = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  location: string | null;
  risk_status: 'low' | 'medium' | 'high';
  created_at: string;
};

export type Vehicle = {
  id: string;
  agency_id: string;
  name: string;
  plate_number: string;
  status: 'active' | 'maintenance' | 'inactive';
  mileage: number;
  mileage_since_last_service: number;
  last_service_date: string | null;
  brake_condition: 'good' | 'fair' | 'poor';
  tire_condition: 'good' | 'fair' | 'poor';
  battery_age: number;
  vehicle_age: number;
  driver_complaint: string | null;
  created_at: string;
};

export type WhatsAppAlert = {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  vehicle_name: string | null;
  message: string;
  status: 'pending' | 'sent' | 'failed';
  created_at: string;
};

export type Prediction = {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  score: number;
  level: 'low' | 'medium' | 'high' | 'critical';
  reasons: string[];
  recommended_action: string | null;
  created_at: string;
};

export type FraudLog = {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  fraud_score: number;
  fraud_status: 'safe' | 'suspicious' | 'high risk';
  label: string;
  reasons: string[];
  flagged_parts: string[];
  created_at: string;
};

export type WhatsAppMessage = {
  id: string;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  vehicle_name: string | null;
  direction: 'inbound' | 'outbound';
  message: string;
  status: 'received' | 'pending' | 'sent' | 'failed';
  risk_score: number | null;
  risk_level: 'low' | 'medium' | 'high' | 'critical' | null;
  recommended_action: string | null;
  created_at: string;
};

export function getAgencies(): Promise<Agency[]> {
  return withAgencyScope('agencies?select=id,name,email,phone,location,risk_status,created_at&order=created_at.desc', 'id')
    .then((path) => supabaseRequest<Agency[]>(path));
}

export function getVehiclesByAgency(agencyId: string): Promise<Vehicle[]> {
  const id = encodeEq(agencyId);
  return withAgencyScope(`vehicles?agency_id=eq.${id}&select=id,agency_id,name,plate_number,status,mileage,mileage_since_last_service,last_service_date,brake_condition,tire_condition,battery_age,vehicle_age,driver_complaint,created_at&order=created_at.desc`)
    .then((path) => supabaseRequest<Vehicle[]>(path));
}

export function getAlertsByVehicle(vehicleId: string): Promise<WhatsAppAlert[]> {
  const id = encodeEq(vehicleId);
  return withAgencyScope(`alerts?vehicle_id=eq.${id}&component=eq.whatsapp_alert&select=id,vehicle_id,vehicle_plate,vehicle_name,message,status,created_at&order=created_at.desc`)
    .then((path) => supabaseRequest<WhatsAppAlert[]>(path));
}

export function getPredictionsByVehicle(vehicleId: string): Promise<Prediction[]> {
  const id = encodeEq(vehicleId);
  return withAgencyScope(`predictions?vehicle_id=eq.${id}&select=id,vehicle_id,vehicle_plate,score,level,reasons,recommended_action,created_at&order=created_at.desc`)
    .then((path) => supabaseRequest<Prediction[]>(path));
}

export function getFraudLogsByVehicle(vehicleId: string): Promise<FraudLog[]> {
  const id = encodeEq(vehicleId);
  return withAgencyScope(`fraud_logs?vehicle_id=eq.${id}&select=id,vehicle_id,vehicle_plate,fraud_score,fraud_status,label,reasons,flagged_parts,created_at&order=created_at.desc`)
    .then((path) => supabaseRequest<FraudLog[]>(path));
}

export function getWhatsappMessagesByVehicle(vehicleId: string): Promise<WhatsAppMessage[]> {
  const id = encodeEq(vehicleId);
  return withAgencyScope(`whatsapp_messages?vehicle_id=eq.${id}&select=id,vehicle_id,vehicle_plate,vehicle_name,direction,message,status,risk_score,risk_level,recommended_action,created_at&order=created_at.desc`)
    .then((path) => supabaseRequest<WhatsAppMessage[]>(path));
}
