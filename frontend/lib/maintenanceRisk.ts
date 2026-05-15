export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type MaintenanceRiskInput = {
  mileageSinceLastService?: number | null;
  lastServiceDate?: string | null;
  brakeCondition?: string | null;
  tireCondition?: string | null;
  batteryAgeMonths?: number | null;
  driverComplaint?: string | null;
  vehicleAgeYears?: number | null;
  currentDate?: Date;
};

export type MaintenanceRiskResult = {
  score: number;
  level: RiskLevel;
  reasons: string[];
  recommendedAction: string;
};

function toNumber(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : 0;
}

function monthsSince(dateValue?: string | null, currentDate = new Date()) {
  if (!dateValue) return 0;

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return 0;

  const milliseconds = currentDate.getTime() - date.getTime();
  if (milliseconds <= 0) return 0;

  return milliseconds / (1000 * 60 * 60 * 24 * 30.44);
}

function hasComplaint(value?: string | null) {
  if (!value) return false;

  const normalized = value.trim().toLowerCase();
  return Boolean(normalized) && !['none', 'no', 'n/a', 'na', 'no complaint'].includes(normalized);
}

function getRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

function getRecommendedAction(level: RiskLevel) {
  if (level === 'critical') {
    return 'Remove from active fleet and inspect immediately before the next rental.';
  }

  if (level === 'high') {
    return 'Schedule maintenance within 24 hours and review driver complaint notes.';
  }

  if (level === 'medium') {
    return 'Plan preventive maintenance this week and monitor the vehicle closely.';
  }

  return 'Continue normal operations and keep routine service schedule.';
}

export function calculateBreakdownRisk(input: MaintenanceRiskInput): MaintenanceRiskResult {
  const reasons: string[] = [];
  let score = 0;
  const currentDate = input.currentDate || new Date();

  const mileageSinceLastService = Math.max(toNumber(input.mileageSinceLastService), 0);
  const serviceAgeMonths = monthsSince(input.lastServiceDate, currentDate);
  const brakeCondition = String(input.brakeCondition || '').toLowerCase();
  const tireCondition = String(input.tireCondition || '').toLowerCase();
  const batteryAgeMonths = Math.max(toNumber(input.batteryAgeMonths), 0);
  const vehicleAgeYears = Math.max(toNumber(input.vehicleAgeYears), 0);

  if (mileageSinceLastService > 5000) {
    score += 15;
    reasons.push('Mileage since last service is over 5,000 km');
  }

  if (serviceAgeMonths > 3) {
    score += 15;
    reasons.push('Last service is older than 3 months');
  }

  if (brakeCondition === 'poor') {
    score += 20;
    reasons.push('Brake condition is poor');
  }

  if (tireCondition === 'poor') {
    score += 15;
    reasons.push('Tire condition is poor');
  }

  if (batteryAgeMonths > 24) {
    score += 15;
    reasons.push('Battery is older than 24 months');
  }

  if (hasComplaint(input.driverComplaint)) {
    score += 10;
    reasons.push('Driver complaint reported');
  }

  if (vehicleAgeYears > 8) {
    score += 10;
    reasons.push('Vehicle age is over 8 years');
  }

  const cappedScore = Math.min(score, 100);
  const level = getRiskLevel(cappedScore);

  return {
    score: cappedScore,
    level,
    reasons: reasons.length ? reasons : ['No major maintenance risk signals detected'],
    recommendedAction: getRecommendedAction(level),
  };
}
