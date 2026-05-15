import { normalizePlateNumber } from './vehicles';

export type PartName = 'battery' | 'tires' | 'brakes';
export type PartCondition = 'good' | 'fair' | 'poor';
export type FraudStatus = 'safe' | 'suspicious' | 'high risk';

export type PartHistoryEntry = {
  id: string;
  plateNumber: string;
  part: PartName;
  condition: PartCondition;
  timestamp: string;
  source: string;
  mileageSinceLastService: number;
  batteryAgeMonths?: number;
  serviceEvent?: boolean;
  note?: string;
};

export type PartSwapDetectionResult = {
  fraudScore: number;
  fraudStatus: FraudStatus;
  label: string;
  reasons: string[];
  flaggedParts: PartName[];
};

type SnapshotOptions = {
  timestamp?: string;
  source?: string;
  note?: string;
  serviceEvent?: boolean;
};

const historyStorageKey = 'fleetguard_part_condition_history';
const conditionRank: Record<PartCondition, number> = { poor: 1, fair: 2, good: 3 };

function toNumber(value: unknown, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function clampScore(value: number) {
  return Math.min(Math.max(Math.round(value), 0), 100);
}

function parseDate(value?: string | null) {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysBetween(newer: Date, older: Date) {
  return Math.max((newer.getTime() - older.getTime()) / (1000 * 60 * 60 * 24), 0);
}

function daysSince(value?: string | null, currentDate = new Date()) {
  const date = parseDate(value);
  return date ? daysBetween(currentDate, date) : Number.POSITIVE_INFINITY;
}

function normalizePartCondition(value: unknown): PartCondition {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'poor') return 'poor';
  if (normalized === 'fair') return 'fair';
  return 'good';
}

function getBatteryCondition(vehicle: Record<string, unknown>): PartCondition {
  const explicitCondition = vehicle.battery_condition || vehicle.batteryCondition;
  if (explicitCondition) return normalizePartCondition(explicitCondition);

  const ageMonths = toNumber(vehicle.battery_age ?? vehicle.battery_age_months ?? vehicle.batteryAgeMonths);
  if (ageMonths > 24) return 'poor';
  if (ageMonths > 18) return 'fair';
  return 'good';
}

function getVehiclePlate(vehicle: Record<string, unknown>) {
  return normalizePlateNumber(vehicle.registration || vehicle.plate_number || vehicle.reg);
}

function getVehicleLastServiceDate(vehicle: Record<string, unknown>) {
  return String(vehicle.last_service || vehicle.last_service_date || '');
}

function getVehicleMileageSinceService(vehicle: Record<string, unknown>) {
  return Math.max(
    toNumber(vehicle.mileage_since_last_service ?? vehicle.service_mileage ?? vehicle.mileage ?? vehicle.current_mileage),
    0
  );
}

export function buildPartConditionSnapshot(
  vehicle: Record<string, unknown>,
  options: SnapshotOptions = {}
): PartHistoryEntry[] {
  const plateNumber = getVehiclePlate(vehicle);
  if (!plateNumber) return [];

  const timestamp = options.timestamp || new Date().toISOString();
  const mileageSinceLastService = getVehicleMileageSinceService(vehicle);
  const batteryAgeMonths = Math.max(toNumber(vehicle.battery_age ?? vehicle.battery_age_months), 0);

  const baseEntry = {
    plateNumber,
    timestamp,
    source: options.source || 'dashboard',
    mileageSinceLastService,
    serviceEvent: Boolean(options.serviceEvent),
    note: options.note,
  };

  return [
    {
      ...baseEntry,
      id: `${plateNumber}-${timestamp}-battery`,
      part: 'battery',
      condition: getBatteryCondition(vehicle),
      batteryAgeMonths,
    },
    {
      ...baseEntry,
      id: `${plateNumber}-${timestamp}-tires`,
      part: 'tires',
      condition: normalizePartCondition(vehicle.tire_condition ?? vehicle.tireCondition),
    },
    {
      ...baseEntry,
      id: `${plateNumber}-${timestamp}-brakes`,
      part: 'brakes',
      condition: normalizePartCondition(vehicle.brake_condition ?? vehicle.brakeCondition),
    },
  ];
}

export function readPartConditionHistory(): Record<string, PartHistoryEntry[]> {
  if (typeof window === 'undefined') return {};

  try {
    const parsed = JSON.parse(window.localStorage.getItem(historyStorageKey) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function savePartConditionHistory(history: Record<string, PartHistoryEntry[]>) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(historyStorageKey, JSON.stringify(history));
}

export function ensurePartConditionHistory(vehicles: Record<string, unknown>[]) {
  const history = readPartConditionHistory();
  let changed = false;

  vehicles.forEach((vehicle) => {
    const plateNumber = getVehiclePlate(vehicle);
    if (!plateNumber || history[plateNumber]?.length) return;

    history[plateNumber] = buildPartConditionSnapshot(vehicle, {
      source: 'initial_snapshot',
      note: 'Initial part condition baseline',
    });
    changed = true;
  });

  if (changed) savePartConditionHistory(history);
  return history;
}

export function appendPartConditionSnapshot(vehicle: Record<string, unknown>, options: SnapshotOptions = {}) {
  const entries = buildPartConditionSnapshot(vehicle, options);
  if (!entries.length) return readPartConditionHistory();

  const plateNumber = entries[0].plateNumber;
  const history = readPartConditionHistory();
  history[plateNumber] = [...(history[plateNumber] || []), ...entries].slice(-150);
  savePartConditionHistory(history);
  return history;
}

function getPartEntries(history: PartHistoryEntry[], part: PartName) {
  return history
    .filter((entry) => entry.part === part)
    .sort((left, right) => new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime());
}

function addReason(
  reasons: string[],
  flaggedParts: Set<PartName>,
  part: PartName,
  reason: string,
  points: number
) {
  reasons.push(reason);
  flaggedParts.add(part);
  return points;
}

function getStatus(score: number): FraudStatus {
  if (score >= 65) return 'high risk';
  if (score >= 30) return 'suspicious';
  return 'safe';
}

export function detectPartSwap(
  vehicle: Record<string, unknown>,
  currentDate = new Date()
): PartSwapDetectionResult {
  const plateNumber = getVehiclePlate(vehicle);
  const history = plateNumber ? readPartConditionHistory()[plateNumber] || [] : [];
  const entries = history.length ? history : buildPartConditionSnapshot(vehicle);
  const reasons: string[] = [];
  const flaggedParts = new Set<PartName>();
  let fraudScore = 0;

  (['battery', 'tires', 'brakes'] as PartName[]).forEach((part) => {
    const partEntries = getPartEntries(entries, part);
    if (!partEntries.length) return;

    const latest = partEntries[partEntries.length - 1];

    for (let index = 1; index < partEntries.length; index += 1) {
      const previous = partEntries[index - 1];
      const current = partEntries[index];
      const previousDate = parseDate(previous.timestamp);
      const currentDateValue = parseDate(current.timestamp);
      if (!previousDate || !currentDateValue) continue;

      const drop = conditionRank[previous.condition] - conditionRank[current.condition];
      const windowDays = daysBetween(currentDateValue, previousDate);

      if (drop >= 2 && windowDays <= 14) {
        fraudScore += addReason(
          reasons,
          flaggedParts,
          part,
          `${part} condition dropped suddenly from ${previous.condition} to ${current.condition}`,
          30
        );
        break;
      }
    }

    const serviceEntry = [...partEntries].reverse().find((entry) => entry.serviceEvent);
    const serviceDate = serviceEntry?.timestamp || getVehicleLastServiceDate(vehicle);
    const serviceIsRecent = daysSince(serviceDate, currentDate) <= 14;
    const lowMileageSinceService = latest.mileageSinceLastService <= 1000;

    if (serviceIsRecent && lowMileageSinceService && latest.condition !== 'good') {
      fraudScore += addReason(
        reasons,
        flaggedParts,
        part,
        `${part} condition did not improve after a recent service record`,
        25
      );
    }

    const recentFailures = partEntries.filter(
      (entry) => entry.condition === 'poor' && daysSince(entry.timestamp, currentDate) <= 30
    );

    if (recentFailures.length >= 2) {
      fraudScore += addReason(
        reasons,
        flaggedParts,
        part,
        `${part} has repeated poor-condition reports within 30 days`,
        20
      );
    }

    if (part === 'battery') {
      const ageMonths = latest.batteryAgeMonths ?? toNumber(vehicle.battery_age ?? vehicle.battery_age_months);

      if (latest.condition === 'poor' && ageMonths <= 3) {
        fraudScore += addReason(
          reasons,
          flaggedParts,
          part,
          'battery is reported poor despite a very short recorded lifespan',
          20
        );
      } else if (latest.condition === 'good' && ageMonths > 60) {
        fraudScore += addReason(
          reasons,
          flaggedParts,
          part,
          'battery is recorded as good beyond the expected lifespan window',
          15
        );
      }
    } else if (latest.condition === 'poor' && lowMileageSinceService && daysSince(serviceDate, currentDate) <= 30) {
      fraudScore += addReason(
        reasons,
        flaggedParts,
        part,
        `${part} shows poor condition with unusually low mileage since service`,
        20
      );
    }
  });

  const score = clampScore(fraudScore);
  const status = getStatus(score);

  return {
    fraudScore: score,
    fraudStatus: status,
    label: status === 'safe' ? 'No part swap signal detected' : 'possible part swap detected',
    reasons: reasons.length ? reasons : ['No suspicious battery, tire, or brake history pattern found'],
    flaggedParts: Array.from(flaggedParts),
  };
}
