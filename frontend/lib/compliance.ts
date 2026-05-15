import { calculateBreakdownRisk } from './maintenanceRisk';
import { isSupabaseConfigured, supabaseRequest } from './supabaseClient';
import { withAgencyScope } from './tenant';

export type ComplianceStatus = 'safe' | 'warning' | 'critical';
export type ComplianceType = 'insurance' | 'psv' | 'ntsa';

export type ComplianceRecord = {
  id: string;
  vehicleId: string | number;
  vehiclePlate: string;
  vehicleName: string;
  agency: string;
  insuranceExpiry: string;
  psvExpiry: string;
  ntsaInspectionExpiry: string;
  reminderPhone?: string;
  reminderEnabled: boolean;
  source: 'supabase' | 'demo';
};

export type ComplianceItem = {
  type: ComplianceType;
  label: string;
  expiryDate: string;
  daysRemaining: number;
  status: ComplianceStatus;
  vehiclePlate: string;
  vehicleName: string;
  agency: string;
};

function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function toText(value: unknown, fallback = 'N/A') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function daysUntil(dateValue?: string | null) {
  if (!dateValue) return 999;
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return 999;
  return Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function getComplianceStatus(daysRemaining: number): ComplianceStatus {
  if (daysRemaining < 0 || daysRemaining <= 7) return 'critical';
  if (daysRemaining <= 30) return 'warning';
  return 'safe';
}

export function getComplianceColor(status: ComplianceStatus) {
  if (status === 'critical') return '#ef4444';
  if (status === 'warning') return '#f59e0b';
  return '#9af044';
}

export function formatComplianceCountdown(daysRemaining: number) {
  if (daysRemaining < 0) return `Expired ${Math.abs(daysRemaining)} days ago`;
  if (daysRemaining === 0) return 'Expires today';
  if (daysRemaining === 1) return 'Expires tomorrow';
  return `Expires in ${daysRemaining} days`;
}

function buildDemoComplianceRecord(vehicle: Record<string, unknown>, index: number): ComplianceRecord {
  const plate = toText(vehicle.registration ?? vehicle.plate_number ?? vehicle.reg, `DEMO-${index + 1}`);
  const model = `${toText(vehicle.make, 'Vehicle')} ${toText(vehicle.model, 'Model')}`;
  const presets = [
    { insurance: 5, psv: 42, ntsa: 90 },
    { insurance: -3, psv: 12, ntsa: 33 },
    { insurance: 75, psv: -8, ntsa: 6 },
    { insurance: 120, psv: 55, ntsa: 21 },
  ];
  const preset = presets[index % presets.length];

  return {
    id: `demo-compliance-${plate}`,
    vehicleId: String(vehicle.id ?? plate),
    vehiclePlate: plate,
    vehicleName: model,
    agency: toText(vehicle.agency ?? vehicle.agency_name, 'Demo Agency'),
    insuranceExpiry: addDays(preset.insurance),
    psvExpiry: addDays(preset.psv),
    ntsaInspectionExpiry: addDays(preset.ntsa),
    reminderEnabled: true,
    source: 'demo',
  };
}

function normalizeComplianceRow(row: Record<string, unknown>): ComplianceRecord {
  return {
    id: toText(row.id, `compliance-${row.vehicle_plate || Date.now()}`),
    vehicleId: toText(row.vehicle_id, toText(row.vehicle_plate, 'unknown')),
    vehiclePlate: toText(row.vehicle_plate, 'Unregistered'),
    vehicleName: toText(row.vehicle_name, 'Vehicle'),
    agency: toText(row.agency_name, 'Unassigned'),
    insuranceExpiry: toText(row.insurance_expiry, addDays(60)),
    psvExpiry: toText(row.psv_expiry, addDays(60)),
    ntsaInspectionExpiry: toText(row.ntsa_inspection_expiry, addDays(60)),
    reminderPhone: typeof row.reminder_phone === 'string' ? row.reminder_phone : undefined,
    reminderEnabled: row.reminder_enabled !== false,
    source: 'supabase',
  };
}

export async function getComplianceRecords(vehicles: Record<string, unknown>[]): Promise<ComplianceRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        await withAgencyScope('vehicle_compliance?select=id,agency_id,vehicle_id,vehicle_plate,vehicle_name,agency_name,insurance_expiry,psv_expiry,ntsa_inspection_expiry,reminder_phone,reminder_enabled&order=created_at.desc')
      );
      if (rows.length) return rows.map(normalizeComplianceRow);
    } catch (error) {
      console.warn('Supabase compliance records unavailable. Using demo compliance records.', error);
    }
  }

  return vehicles.map(buildDemoComplianceRecord);
}

export function flattenCompliance(records: ComplianceRecord[]): ComplianceItem[] {
  return records.flatMap((record) => {
    const items = [
      ['insurance', 'Insurance', record.insuranceExpiry],
      ['psv', 'PSV', record.psvExpiry],
      ['ntsa', 'NTSA inspection', record.ntsaInspectionExpiry],
    ] as const;

    return items.map(([type, label, expiryDate]) => {
      const daysRemaining = daysUntil(expiryDate);
      return {
        type,
        label,
        expiryDate,
        daysRemaining,
        status: getComplianceStatus(daysRemaining),
        vehiclePlate: record.vehiclePlate,
        vehicleName: record.vehicleName,
        agency: record.agency,
      };
    });
  });
}

export function getComplianceSummary(records: ComplianceRecord[]) {
  const items = flattenCompliance(records);
  return {
    total: items.length,
    safe: items.filter((item) => item.status === 'safe').length,
    warning: items.filter((item) => item.status === 'warning').length,
    critical: items.filter((item) => item.status === 'critical').length,
    next: [...items].sort((a, b) => a.daysRemaining - b.daysRemaining)[0] || null,
  };
}

export function buildComplianceReminderPreview(item: ComplianceItem) {
  return `FleetGuardAI reminder: ${item.label} for ${item.vehiclePlate} ${formatComplianceCountdown(item.daysRemaining).toLowerCase()}. Renew before dispatch.`;
}

export function buildComplianceAlerts(records: ComplianceRecord[]) {
  return flattenCompliance(records)
    .filter((item) => item.status !== 'safe')
    .map((item) => ({
      id: `compliance-${item.type}-${item.vehiclePlate}`,
      vehicle_id: item.vehiclePlate,
      type: 'warning',
      component: 'compliance',
      message: `${item.label} for ${item.vehiclePlate}: ${formatComplianceCountdown(item.daysRemaining)}`,
      severity: item.status === 'critical' ? 'high' : 'medium',
      created_at: new Date().toISOString(),
      status: 'active',
    }));
}

export function estimateVehicleComplianceRisk(vehicle: Record<string, unknown>, record?: ComplianceRecord) {
  const complianceItems = record ? flattenCompliance([record]) : [];
  const complianceComplaint = complianceItems.some((item) => item.status === 'critical')
    ? 'Compliance expiry requires immediate review'
    : 'None';

  return calculateBreakdownRisk({
    mileageSinceLastService: Number(vehicle.mileage_since_last_service ?? vehicle.mileage ?? 0),
    lastServiceDate: typeof vehicle.last_service === 'string' ? vehicle.last_service : String(vehicle.last_service_date || ''),
    brakeCondition: String(vehicle.brake_condition || 'good'),
    tireCondition: String(vehicle.tire_condition || 'good'),
    batteryAgeMonths: Number(vehicle.battery_age || 0),
    driverComplaint: complianceComplaint,
    vehicleAgeYears: Number(vehicle.vehicle_age || 0),
  });
}
