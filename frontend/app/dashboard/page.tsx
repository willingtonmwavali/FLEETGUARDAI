'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import {
  applyLocalVehicleUpdates,
  getVehicles,
  normalizePlateNumber,
  readLocalVehicles,
  saveVehicle,
  saveLocalVehicleUpdate,
} from '../../lib/vehicles';
import type { VehicleCondition } from '../../lib/vehicles';
import { calculateBreakdownRisk } from '../../lib/maintenanceRisk';
import { getAgencies } from '../../lib/agencies';
import { readWhatsAppActivity, saveWhatsAppActivity } from '../../lib/whatsappSimulator';
import {
  appendPartConditionSnapshot,
  detectPartSwap,
  ensurePartConditionHistory,
} from '../../lib/partSwapDetection';
import {
  createWhatsAppAlert,
  getWhatsAppAlerts,
  readWhatsAppAlerts,
  sendWhatsAppAlert,
  upsertWhatsAppAlert,
} from '../../lib/whatsappAlerts';
import {
  buildComplianceAlerts,
  buildComplianceReminderPreview,
  flattenCompliance,
  formatComplianceCountdown,
  getComplianceColor,
  getComplianceRecords,
  getComplianceSummary,
} from '../../lib/compliance';
import { seedDemoFleetIfEmpty, setDemoModeEnabled } from '../../lib/demoSeed';
import { isSupabaseConfigured, supabaseRequest } from '../../lib/supabaseClient';
import { useSupabaseRealtime } from '../../lib/useSupabaseRealtime';
import { useAuthGuard } from '../../lib/useAuthGuard';
import { ensureActiveSession } from '../../lib/auth';
import { withAgencyScope } from '../../lib/tenant';
import {
  buildFleetCsvTemplate,
  fleetCsvColumns,
  getValidFleetCsvRows,
  parseFleetCsv,
} from '../../lib/fleetCsvImport';
import SidebarNav from '../../components/SidebarNav';
import WhatsAppMark from '../../components/WhatsAppMark';
import styles from './dashboard.module.css';

const emptyHealthBreakdown = { excellent: 0, good: 0, fair: 0, poor: 0 };
const emptyVehicleForm = {
  vehicleName: '',
  plateNumber: '',
  agency: 'Demo Agency',
  mileage: '',
  lastServiceDate: '',
  brakeCondition: 'good',
  tireCondition: 'good',
  batteryAge: '',
  vehicleAge: '',
  driverComplaint: '',
};

const dashboardCardStyle: CSSProperties = {
  background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.035)), rgba(8, 15, 12, 0.72)',
  border: '1px solid rgba(222, 232, 225, 0.14)',
  borderRadius: '18px',
  boxShadow: '0 24px 58px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.11)',
  backdropFilter: 'blur(18px)',
};

const dashboardSectionCardStyle: CSSProperties = {
  ...dashboardCardStyle,
  padding: '20px',
};

const dashboardInnerCardStyle: CSSProperties = {
  background: 'rgba(3, 6, 4, 0.66)',
  border: '1px solid rgba(222, 232, 225, 0.11)',
  borderRadius: '14px',
  boxShadow: '0 12px 28px rgba(0, 0, 0, 0.18)',
  backdropFilter: 'blur(12px)',
};

const dashboardEmptyStateStyle: CSSProperties = {
  ...dashboardInnerCardStyle,
  padding: '24px',
  textAlign: 'center',
  color: '#aab6b0',
};

const mockVehicles = [
  {
    id: 1,
    registration: 'KDA 123X',
    make: 'Toyota',
    model: 'Land Cruiser',
    health_score: 78,
    status: 'active',
    mileage: 45000,
    last_service: '2024-01-15',
    alerts_count: 1,
  },
  {
    id: 2,
    registration: 'KDB 456Y',
    make: 'Toyota',
    model: 'Hilux',
    health_score: 92,
    status: 'active',
    mileage: 25000,
    last_service: '2024-02-10',
    alerts_count: 1,
  },
  {
    id: 3,
    registration: 'KDC 789Z',
    make: 'Nissan',
    model: 'Navara',
    health_score: 65,
    status: 'maintenance',
    mileage: 68000,
    last_service: '2023-12-20',
    alerts_count: 1,
  },
];

const mockAlerts = [
  {
    id: 1,
    vehicle_id: 1,
    type: 'warning',
    component: 'brake_pads',
    message: 'Brake pads need replacement in 15 days',
    severity: 'high',
    created_at: '2024-02-28',
  },
  {
    id: 2,
    vehicle_id: 3,
    type: 'alert',
    component: 'engine_oil',
    message: 'Engine oil change recommended',
    severity: 'medium',
    created_at: '2024-02-27',
  },
  {
    id: 3,
    vehicle_id: 2,
    type: 'info',
    component: 'maintenance',
    message: 'Scheduled maintenance completed',
    severity: 'low',
    created_at: '2024-02-26',
  },
];

function toNumber(value, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function parseNonNegativeFormNumber(value, fallback = 0) {
  if (value === null || value === undefined) {
    return { value: fallback, valid: true };
  }

  if (typeof value === 'string' && value.trim() === '') {
    return { value: fallback, valid: true };
  }

  const numberValue = Number(value);

  if (!Number.isFinite(numberValue) || numberValue < 0) {
    return { value: fallback, valid: false };
  }

  return { value: numberValue, valid: true };
}

function clampNumber(value, min = 0, max = 100) {
  return Math.min(Math.max(toNumber(value), min), max);
}

function toText(value, fallback = 'N/A') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function toVehicleCondition(value): VehicleCondition {
  if (value === 'fair' || value === 'poor') return value;
  return 'good';
}

function formatDate(value) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString();
}

function formatTimestamp(value) {
  if (!value) return 'Just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just now';

  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isUsablePhone(value) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return Boolean(normalized) && !['n/a', 'na', 'none', 'no phone', 'no phone provided'].includes(normalized);
}

function normalizePhoneCandidate(value) {
  return isUsablePhone(value) ? value.trim() : '';
}

function normalizeHealthBreakdown(value) {
  return {
    excellent: toNumber(value?.excellent),
    good: toNumber(value?.good),
    fair: toNumber(value?.fair),
    poor: toNumber(value?.poor),
  };
}

function normalizeSummary(summaryData, fallbackVehicleCount = 0) {
  const rawSummary = summaryData?.summary || {};
  const healthBreakdown = normalizeHealthBreakdown(
    summaryData?.health_breakdown || rawSummary?.health_breakdown || emptyHealthBreakdown
  );

  return {
    total_vehicles: toNumber(rawSummary?.total_vehicles, fallbackVehicleCount),
    active_vehicles: toNumber(rawSummary?.active_vehicles, fallbackVehicleCount),
    maintenance_vehicles: toNumber(rawSummary?.maintenance_vehicles),
    average_health_score: toNumber(rawSummary?.average_health_score),
    critical_alerts: toNumber(rawSummary?.critical_alerts),
    total_alerts: toNumber(rawSummary?.total_alerts),
    health_breakdown: healthBreakdown,
  };
}

function normalizeVehicle(vehicle, index = 0) {
  const vehicleName = toText(vehicle?.name, '');
  const nameParts = vehicleName.split(' ').filter(Boolean);
  const healthScore = clampNumber(vehicle?.health_score ?? vehicle?.health ?? 80);
  const status = toText(vehicle?.status, 'active').toLowerCase();

  return {
    id: vehicle?.id ?? `vehicle-${index}`,
    registration: toText(vehicle?.registration ?? vehicle?.plate_number ?? vehicle?.reg, 'Unregistered'),
    make: toText(vehicle?.make, nameParts[0] || 'Vehicle'),
    model: toText(vehicle?.model, nameParts.slice(1).join(' ') || 'Unknown model'),
    vehicle_type: toText(vehicle?.vehicle_type ?? vehicle?.vehicleType, ''),
    health_score: healthScore,
    status,
    mileage: Math.max(toNumber(vehicle?.mileage ?? vehicle?.current_mileage), 0),
    last_service: vehicle?.last_service ?? vehicle?.last_service_date ?? null,
    alerts_count: Math.max(toNumber(vehicle?.alerts_count), 0),
    agency: toText(vehicle?.agency ?? vehicle?.agency_name, 'Unassigned'),
    brake_condition: toText(vehicle?.brake_condition, 'N/A'),
    tire_condition: toText(vehicle?.tire_condition, 'N/A'),
    battery_age: vehicle?.battery_age ?? vehicle?.battery_age_months ?? null,
    vehicle_age: vehicle?.vehicle_age ?? vehicle?.vehicle_age_years ?? (vehicle?.year ? new Date().getFullYear() - toNumber(vehicle.year) : null),
    mileage_since_last_service: Math.max(toNumber(vehicle?.mileage_since_last_service ?? vehicle?.service_mileage ?? vehicle?.mileage ?? vehicle?.current_mileage), 0),
    driver_complaint: toText(vehicle?.driver_complaint, 'N/A'),
    recipient_phone: toText(vehicle?.recipient_phone ?? vehicle?.recipientPhone, ''),
    driver_phone: toText(vehicle?.driver_phone ?? vehicle?.driverPhone, ''),
    agency_phone: toText(vehicle?.agency_phone ?? vehicle?.agencyPhone, ''),
    phone: toText(vehicle?.phone, ''),
  };
}

function normalizeVehicles(value) {
  return Array.isArray(value) ? value.map(normalizeVehicle) : [];
}

function getVehicleRisk(vehicle) {
  return calculateBreakdownRisk({
    mileageSinceLastService: vehicle.mileage_since_last_service,
    lastServiceDate: vehicle.last_service,
    brakeCondition: vehicle.brake_condition,
    tireCondition: vehicle.tire_condition,
    batteryAgeMonths: vehicle.battery_age,
    driverComplaint: vehicle.driver_complaint,
    vehicleAgeYears: vehicle.vehicle_age,
  });
}

function buildVehiclePrediction(vehicle) {
  try {
    const normalizedVehicle = normalizeVehicle(vehicle || {});
    const risk = getVehicleRisk(normalizedVehicle);

    return {
      vehicleId: normalizedVehicle.id,
      plate: normalizedVehicle.registration,
      vehicleName: `${normalizedVehicle.make} ${normalizedVehicle.model}`,
      score: clampNumber(risk?.score),
      level: toText(risk?.level, 'low').toLowerCase(),
      reasons: Array.isArray(risk?.reasons) && risk.reasons.length
        ? risk.reasons
        : ['Not enough vehicle data was available, so safe fallback values were used.'],
      recommendedAction: toText(
        risk?.recommendedAction,
        'Continue monitoring and complete the vehicle maintenance profile.'
      ),
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      vehicleId: vehicle?.id ?? 'unknown',
      plate: toText(vehicle?.registration ?? vehicle?.plate_number, 'Unregistered'),
      vehicleName: toText(vehicle?.name, 'Vehicle'),
      score: 0,
      level: 'low',
      reasons: ['Prediction data was incomplete, so safe fallback values were used.'],
      recommendedAction: 'Complete the vehicle maintenance profile and continue routine monitoring.',
      generatedAt: new Date().toISOString(),
    };
  }
}

function getRiskColor(level) {
  if (level === 'critical') return '#dc2626';
  if (level === 'high') return '#ef4444';
  if (level === 'medium') return '#f59e0b';
  return '#10b981';
}

function getRiskBackground(level) {
  if (level === 'critical') return '#7f1d1d';
  if (level === 'high') return '#ef444422';
  if (level === 'medium') return '#f59e0b22';
  return '#10b98122';
}

function getFraudColor(status) {
  if (status === 'high risk') return '#dc2626';
  if (status === 'suspicious') return '#f59e0b';
  return '#10b981';
}

function getFraudBackground(status) {
  if (status === 'high risk') return '#7f1d1d';
  if (status === 'suspicious') return '#f59e0b22';
  return '#10b98122';
}

function getWhatsAppAlertStatusColor(status) {
  if (status === 'sent') return '#10b981';
  if (status === 'failed') return '#ef4444';
  return '#f59e0b';
}

function DashboardIcon({ type }) {
  const icons = {
    vehicles: (
      <path d="M4 13h2l1.5-4.2A3 3 0 0 1 10.3 7h3.4a3 3 0 0 1 2.8 1.8L18 13h2v5h-2a2 2 0 1 1-4 0H10a2 2 0 1 1-4 0H4v-5Zm4.2 0h7.6l-1-2.8a1.2 1.2 0 0 0-1.1-.8h-3.4a1.2 1.2 0 0 0-1.1.8L8.2 13Z" />
    ),
    alerts: (
      <path d="M12 3 2.7 19h18.6L12 3Zm0 5.2c.6 0 1 .4 1 1v4.3a1 1 0 0 1-2 0V9.2c0-.6.4-1 1-1Zm0 8.8a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Z" />
    ),
    risk: (
      <path d="M12 2 5 5v6c0 4.4 2.8 8.5 7 10 4.2-1.5 7-5.6 7-10V5l-7-3Zm0 4.2 3.2 1.4v3.3c0 2.6-1.2 5-3.2 6.4-2-1.4-3.2-3.8-3.2-6.4V7.6L12 6.2Z" />
    ),
    health: (
      <path d="M12 20s-7-4.5-9.2-9A5.2 5.2 0 0 1 12 5.6 5.2 5.2 0 0 1 21.2 11C19 15.5 12 20 12 20Zm-2.1-8h1.5l.9-2.4 1.6 4.8.9-2.4h1.7" />
    ),
  };

  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      {icons[type] || icons.vehicles}
    </svg>
  );
}

function getVehicleTypeBreakdown(vehicles) {
  return vehicles.reduce(
    (types, vehicle) => {
      const label = `${vehicle.vehicle_type || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.toLowerCase();

      if (label.includes('truck') || label.includes('lorry') || label.includes('canter')) {
        types.trucks += 1;
      } else if (label.includes('van') || label.includes('hiace') || label.includes('sprinter')) {
        types.vans += 1;
      } else {
        types.cars += 1;
      }

      return types;
    },
    { cars: 0, vans: 0, trucks: 0 }
  );
}

function getFleetHealthTrend(vehicles, averageHealth) {
  const base = clampNumber(averageHealth || 76, 45, 98);
  const labels = ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Now'];
  const variance = Math.min(vehicles.length, 8);
  const offsets = [-5, -3, -1, 2, 0, 3, 1];

  return labels.map((label, index) => ({
    label,
    value: clampNumber(Math.round(base + offsets[index] + (index % 2 === 0 ? variance / 3 : -variance / 4)), 35, 100),
  }));
}

function getLineChartPoints(points) {
  const minY = 35;
  const maxY = 100;
  const width = 320;
  const left = 22;
  const top = 22;
  const height = 126;

  return points.map((point, index) => {
    const x = points.length > 1 ? left + (index * width) / (points.length - 1) : left;
    const ratio = (clampNumber(point.value, minY, maxY) - minY) / (maxY - minY);
    const y = top + height - ratio * height;
    return { ...point, x, y };
  });
}

function getActivityFeedItems(activities, alerts, vehicles, whatsappMessages = [], complianceItems = []) {
  const activityItems = activities.map((activity) => ({
    id: `activity-${activity.id}`,
    title: `${activity.plateNumber} status updated`,
    detail: `${activity.message} • Risk ${activity.riskScore}/100 (${activity.riskLevel})`,
    timestamp: activity.createdAt,
    source: 'local',
  }));

  const whatsappItems = whatsappMessages.map((message) => ({
    id: `whatsapp-message-${message.id}`,
    title: `WhatsApp ${message.vehiclePlate}`,
    detail: `${message.message}${message.riskScore !== null ? ` • Risk ${message.riskScore}/100 (${message.riskLevel || 'pending'})` : ''}`,
    timestamp: message.createdAt,
    source: 'whatsapp',
  }));

  const complianceFeedItems = complianceItems
    .filter((item) => item.status !== 'safe')
    .slice(0, 5)
    .map((item) => ({
      id: `compliance-feed-${item.type}-${item.vehiclePlate}`,
      title: `${item.label} warning`,
      detail: `${item.vehiclePlate}: ${formatComplianceCountdown(item.daysRemaining)}`,
      timestamp: new Date().toISOString(),
      source: 'compliance',
    }));

  const alertItems = alerts.slice(0, 6).map((alert) => ({
    id: `alert-feed-${alert.id}`,
    title: `${toText(alert.component, 'maintenance')} alert`,
    detail: alert.message,
    timestamp: alert.created_at,
    source: String(alert.component || '').toLowerCase().includes('whatsapp') ? 'whatsapp' : 'alert',
  }));

  const vehicleItems = vehicles.slice(0, 3).map((vehicle) => ({
    id: `vehicle-feed-${vehicle.id}`,
    title: `${vehicle.registration} checked in`,
    detail: `${vehicle.make} ${vehicle.model} is currently ${vehicle.status}.`,
    timestamp: vehicle.last_service || new Date().toISOString(),
    source: 'vehicle',
  }));

  return [...whatsappItems, ...activityItems, ...complianceFeedItems, ...alertItems, ...vehicleItems]
    .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
    .slice(0, 7);
}

function shouldShowWhatsAppAlertButton(risk, partSwap) {
  return risk.level === 'high' || risk.level === 'critical' || partSwap.fraudStatus === 'high risk';
}

function buildWhatsAppAlertMessage(vehicle, risk, partSwap) {
  const riskText = `Breakdown risk ${risk.score}/100 (${risk.level}).`;
  const fraudText =
    partSwap.fraudStatus === 'high risk'
      ? ` Possible part swap detected: fraud score ${partSwap.fraudScore}/100.`
      : '';

  return `FleetGuardAI alert for ${vehicle.registration}: ${riskText}${fraudText} ${risk.recommendedAction}`;
}

function getVehicleDetailsHref(vehicle) {
  const vehicleKey =
    normalizePlateNumber(vehicle?.registration ?? vehicle?.plate_number ?? vehicle?.reg) ||
    encodeURIComponent(String(vehicle?.id || 'unknown'));

  return `/dashboard/vehicles/${vehicleKey}`;
}

function mergeVehicles(baseVehicles, localVehicles) {
  const seen = new Set();

  const mergedVehicles = [...normalizeVehicles(localVehicles), ...normalizeVehicles(baseVehicles)].filter((vehicle) => {
    const key = String(vehicle.registration || vehicle.id).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return applyLocalVehicleUpdates(mergedVehicles);
}

function dedupeVehicles(vehicles) {
  const seen = new Set();

  return normalizeVehicles(vehicles).filter((vehicle) => {
    const key = normalizePlateNumber(vehicle.registration) || String(vehicle.id).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getHealthBreakdownFromVehicles(vehicles) {
  return vehicles.reduce(
    (breakdown, vehicle) => {
      if (vehicle.health_score >= 90) breakdown.excellent += 1;
      else if (vehicle.health_score >= 80) breakdown.good += 1;
      else if (vehicle.health_score >= 60) breakdown.fair += 1;
      else breakdown.poor += 1;
      return breakdown;
    },
    { excellent: 0, good: 0, fair: 0, poor: 0 }
  );
}

function getDisplaySummary(summary, vehicles, alerts) {
  const baseSummary = normalizeSummary({ summary }, vehicles.length);
  const averageHealth = vehicles.length
    ? Math.round((vehicles.reduce((total, vehicle) => total + vehicle.health_score, 0) / vehicles.length) * 10) / 10
    : baseSummary.average_health_score;

  return {
    ...baseSummary,
    total_vehicles: vehicles.length,
    active_vehicles: vehicles.filter((vehicle) => vehicle.status === 'active').length,
    maintenance_vehicles: vehicles.filter((vehicle) => vehicle.status === 'maintenance').length,
    average_health_score: averageHealth,
    total_alerts: alerts.length || baseSummary.total_alerts,
    critical_alerts: alerts.filter((alert) => alert.severity === 'high' || alert.severity === 'critical').length || baseSummary.critical_alerts,
    health_breakdown: vehicles.length ? getHealthBreakdownFromVehicles(vehicles) : baseSummary.health_breakdown,
  };
}

function normalizeAlert(alert, index = 0) {
  return {
    id: alert?.id ?? `alert-${index}`,
    vehicle_id: alert?.vehicle_id ?? 'N/A',
    type: toText(alert?.type, 'info').toLowerCase(),
    component: toText(alert?.component, 'maintenance'),
    message: toText(alert?.message, 'No alert details available'),
    severity: toText(alert?.severity, 'low').toLowerCase(),
    status: toText(alert?.status, ''),
    alert_type: toText(alert?.alert_type, ''),
    recipient_phone: toText(alert?.recipient_phone, ''),
    provider_message_sid: toText(alert?.provider_message_sid, ''),
    error_message: toText(alert?.error_message, ''),
    last_sent_at: alert?.last_sent_at ?? null,
    cooldown_hours: toNumber(alert?.cooldown_hours, 24),
    created_at: alert?.created_at ?? alert?.sent_at ?? null,
  };
}

function normalizeAlerts(value) {
  const rawAlerts = Array.isArray(value?.alerts) ? value.alerts : (Array.isArray(value) ? value : []);
  return rawAlerts.map(normalizeAlert);
}

function getActivityAlerts(activities) {
  return activities.map((activity) => ({
    id: `whatsapp-alert-${activity.id}`,
    vehicle_id: activity.vehicleId,
    type: activity.riskLevel === 'high' || activity.riskLevel === 'critical' ? 'warning' : 'info',
    component: 'whatsapp',
    message: `WhatsApp ${activity.plateNumber}: ${activity.message}`,
    severity: activity.riskLevel,
    created_at: activity.createdAt,
  }));
}

function getOutboundWhatsAppAlerts(alerts) {
  return alerts.map((alert) => ({
    id: `outbound-${alert.id}`,
    vehicle_id: alert.vehicleId,
    type: alert.status === 'failed' ? 'warning' : 'info',
    component: 'whatsapp_alert',
    message: `WhatsApp alert ${alert.status} for ${alert.vehiclePlate}: ${alert.message}`,
    severity: alert.status === 'failed' ? 'medium' : 'low',
    created_at: alert.timestamp,
  }));
}

function getPartSwapAlerts(findings) {
  return findings.map(({ vehicle, detection }) => ({
    id: `part-swap-${vehicle.id}`,
    vehicle_id: vehicle.id,
    type: 'warning',
    component: 'part_swap_detection',
    message: `possible part swap detected for ${vehicle.registration}: ${detection.reasons[0]}`,
    severity: detection.fraudStatus === 'high risk' ? 'high' : 'medium',
    created_at: new Date().toISOString(),
  }));
}

function findWhatsAppVehicle(input, vehicles) {
  const parts = input.trim().split(/\s+/).filter(Boolean);

  if (parts.length < 2) {
    return { error: 'Use format: KDA123X brake noise.' };
  }

  for (let index = parts.length - 1; index >= 1; index -= 1) {
    const candidatePlate = parts.slice(0, index).join('');
    const vehicle = vehicles.find(
      (item) => normalizePlateNumber(item.registration) === normalizePlateNumber(candidatePlate)
    );

    if (vehicle) {
      const message = parts.slice(index).join(' ').trim();
      if (!message) return { error: 'Add a message after the plate number.' };
      return { vehicle, plateNumber: vehicle.registration, message };
    }
  }

  return { error: `No vehicle found for ${parts[0].toUpperCase()}.` };
}

function isClearWhatsAppMessage(message) {
  return ['ok', 'okay', 'fine', 'clear', 'all good', 'no issue', 'no issues'].includes(message.trim().toLowerCase());
}

function isServicedWhatsAppMessage(message) {
  const normalized = message.trim().toLowerCase();
  return normalized === 'serviced' || normalized.includes('service done') || normalized.includes('maintenance done');
}

function buildWhatsAppVehicleUpdate(vehicle, message) {
  const normalizedMessage = message.trim().toLowerCase();
  const serviced = isServicedWhatsAppMessage(message);
  const clear = isClearWhatsAppMessage(message);
  const updatedVehicle = {
    ...vehicle,
  };

  if (serviced) {
    updatedVehicle.last_service = new Date().toISOString().slice(0, 10);
    updatedVehicle.mileage_since_last_service = 0;
    updatedVehicle.brake_condition = 'good';
    updatedVehicle.tire_condition = 'good';
    updatedVehicle.driver_complaint = 'None';
    updatedVehicle.alerts_count = 0;
  } else if (clear) {
    updatedVehicle.driver_complaint = 'None';
  } else {
    updatedVehicle.driver_complaint = message.trim();
    updatedVehicle.alerts_count = Math.max(toNumber(vehicle.alerts_count), 0) + 1;

    if (normalizedMessage.includes('brake')) {
      updatedVehicle.brake_condition = 'poor';
    }

    if (normalizedMessage.includes('tire') || normalizedMessage.includes('tyre') || normalizedMessage.includes('puncture')) {
      updatedVehicle.tire_condition = 'poor';
    }

    if (normalizedMessage.includes('battery') || normalizedMessage.includes('start')) {
      updatedVehicle.battery_age = Math.max(toNumber(vehicle.battery_age), 25);
    }
  }

  const risk = getVehicleRisk(normalizeVehicle(updatedVehicle));
  updatedVehicle.health_score = clampNumber(100 - risk.score);
  updatedVehicle.status = risk.level === 'high' || risk.level === 'critical' ? 'maintenance' : 'active';

  return { updatedVehicle, risk };
}

function getMockDashboardData() {
  const vehicles = mergeVehicles(mockVehicles, readLocalVehicles());
  const alerts = normalizeAlerts(mockAlerts);

  return {
    vehicles,
    alerts,
    summary: getDisplaySummary(normalizeSummary({
      summary: {
        total_vehicles: 3,
        active_vehicles: 2,
        maintenance_vehicles: 1,
        average_health_score: 78.3,
        critical_alerts: 1,
        total_alerts: 3,
      },
      health_breakdown: { excellent: 1, good: 0, fair: 2, poor: 0 },
    }, vehicles.length), vehicles, alerts),
  };
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

function getCsvIssueMessage(issueRow) {
  const rowNumber = issueRow?.rowNumber ?? 'unknown';
  const plateNumber = issueRow?.plateNumber || issueRow?.data?.plate_number || '';
  const issueList = Array.isArray(issueRow?.errors)
    ? issueRow.errors
    : [issueRow?.error].filter(Boolean);
  const plateLabel = plateNumber ? ` (${plateNumber})` : '';

  return `Row ${rowNumber}${plateLabel}: ${issueList.join('; ') || 'Unknown import error'}`;
}

function formatCsvIssueRows(issueRows) {
  if (!Array.isArray(issueRows) || issueRows.length === 0) return '';
  return issueRows.map(getCsvIssueMessage).join('\n');
}

function applyCsvIssueRowsToPreview(previewRows, issueRows) {
  if (!Array.isArray(issueRows) || issueRows.length === 0) return previewRows;

  const issuesByRow = issueRows.reduce((lookup, issueRow) => {
    if (issueRow?.rowNumber === undefined || issueRow?.rowNumber === null) return lookup;
    const rowKey = String(issueRow.rowNumber);
    const issueList = Array.isArray(issueRow.errors)
      ? issueRow.errors
      : [issueRow.error].filter(Boolean);

    lookup.set(rowKey, issueList);
    return lookup;
  }, new Map());

  return previewRows.map((row) => {
    const serverErrors = issuesByRow.get(String(row.rowNumber));
    if (!serverErrors?.length) return row;

    return {
      ...row,
      errors: Array.from(new Set([...row.errors, ...serverErrors])),
    };
  });
}

async function getRecentWhatsAppMessages() {
  if (!isSupabaseConfigured()) return [];

  try {
    const rows = await supabaseRequest(
      await withAgencyScope('whatsapp_messages?select=id,agency_id,vehicle_plate,vehicle_name,message,status,risk_score,risk_level,created_at&order=created_at.desc&limit=15')
    );

    return Array.isArray(rows)
      ? rows.map((row, index) => ({
          id: row.id || `message-${index}`,
          vehiclePlate: toText(row.vehicle_plate, 'N/A'),
          vehicleName: toText(row.vehicle_name, 'Vehicle'),
          message: toText(row.message, 'No message content'),
          status: toText(row.status, 'received'),
          riskScore: row.risk_score === null || row.risk_score === undefined ? null : toNumber(row.risk_score),
          riskLevel: toText(row.risk_level, ''),
          createdAt: row.created_at || new Date().toISOString(),
        }))
      : [];
  } catch (error) {
    console.warn('Unable to load Supabase WhatsApp messages.', error);
    return [];
  }
}

async function getDashboardAlerts() {
  if (!isSupabaseConfigured()) return [];

  try {
    const rows = await supabaseRequest(
      await withAgencyScope('alerts?select=id,agency_id,vehicle_id,vehicle_plate,vehicle_name,type,component,message,severity,status,alert_type,recipient_phone,provider_message_sid,error_message,last_sent_at,cooldown_hours,created_at&order=created_at.desc&limit=100')
    );

    return normalizeAlerts(rows);
  } catch (error) {
    console.warn('Unable to load Supabase dashboard alerts.', error);
    return [];
  }
}

function getDashboardTabFromUrl() {
  if (typeof window === 'undefined') return 'overview';

  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab === 'vehicles' || tab === 'alerts' || tab === 'overview' ? tab : 'overview';
}

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usingMockData, setUsingMockData] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [showAddVehicleForm, setShowAddVehicleForm] = useState(false);
  const [vehicleForm, setVehicleForm] = useState(emptyVehicleForm);
  const [vehicleFormError, setVehicleFormError] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreviewRows, setCsvPreviewRows] = useState([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvImportFeedback, setCsvImportFeedback] = useState('');
  const [csvImportError, setCsvImportError] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [whatsappFeedback, setWhatsappFeedback] = useState(null);
  const [activityLog, setActivityLog] = useState([]);
  const [whatsappAlertsSent, setWhatsappAlertsSent] = useState([]);
  const [sendingAlertIds, setSendingAlertIds] = useState({});
  const [alertTriggerFeedback, setAlertTriggerFeedback] = useState('');
  const [vehiclePredictions, setVehiclePredictions] = useState({});
  const [agencyOptions, setAgencyOptions] = useState([emptyVehicleForm.agency]);
  const [agencyContacts, setAgencyContacts] = useState({});
  const [alertFilter, setAlertFilter] = useState('all');
  const [selectedAlertId, setSelectedAlertId] = useState(null);
  const [dashboardError, setDashboardError] = useState('');
  const [complianceRecords, setComplianceRecords] = useState<Awaited<ReturnType<typeof getComplianceRecords>>>([]);
  const [realtimeMessages, setRealtimeMessages] = useState<Awaited<ReturnType<typeof getRecentWhatsAppMessages>>>([]);
  const [lastLiveEventAt, setLastLiveEventAt] = useState<string | null>(null);
  const [seedStatus, setSeedStatus] = useState('');

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001';
  const auth = useAuthGuard({ requireAgency: true });

  const refreshAgencyOptions = async () => {
    try {
      const agencies = await getAgencies();
      const names = agencies.map((agency) => agency.name).filter(Boolean);
      const nextOptions = names.length ? names : [emptyVehicleForm.agency];
      const nextContacts = agencies.reduce((contacts, agency) => {
        if (agency.name && isUsablePhone(agency.phone)) {
          contacts[agency.name.trim().toLowerCase()] = agency.phone.trim();
        }
        return contacts;
      }, {});

      setAgencyOptions(nextOptions);
      setAgencyContacts(nextContacts);
      setVehicleForm((current) => ({
        ...current,
        agency: current.agency && nextOptions.includes(current.agency) ? current.agency : nextOptions[0],
      }));
    } catch (error) {
      console.warn('Unable to load agency options.', error);
      setAgencyOptions([emptyVehicleForm.agency]);
      setAgencyContacts({});
    }
  };

  const fetchDashboardData = async (initialLoad = false) => {
    if (!initialLoad) setRefreshing(true);

    try {
      const supabaseMode = isSupabaseConfigured();
      const [summaryRes, vehiclesRes, alertsRes] = supabaseMode
        ? [{ summary: {}, health_breakdown: emptyHealthBreakdown }, await getVehicles(), await getDashboardAlerts()]
        : await Promise.all([
            fetchJson(`${API_URL}/api/v1/dashboard/summary`),
            fetchJson(`${API_URL}/api/v1/dashboard/vehicles`),
            fetchJson(`${API_URL}/api/v1/dashboard/alerts`)
          ]);

      const normalizedVehicles = supabaseMode
        ? dedupeVehicles(vehiclesRes)
        : mergeVehicles(vehiclesRes, await getVehicles());
      const normalizedAlerts = normalizeAlerts(alertsRes);
      const [nextCompliance, nextMessages] = await Promise.all([
        getComplianceRecords(normalizedVehicles),
        getRecentWhatsAppMessages(),
      ]);

      ensurePartConditionHistory(normalizedVehicles);
      setSummary(getDisplaySummary(normalizeSummary(summaryRes, normalizedVehicles.length), normalizedVehicles, normalizedAlerts));
      setVehicles(normalizedVehicles);
      setAlerts(normalizedAlerts);
      setComplianceRecords(nextCompliance);
      setRealtimeMessages(nextMessages);
      setUsingMockData(false);
      setDashboardError('');
      setLoading(false);
      setRefreshing(false);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);

      if (isSupabaseConfigured()) {
        const fallbackSummary = getDisplaySummary(normalizeSummary({
          summary: {
            total_vehicles: 0,
            active_vehicles: 0,
            maintenance_vehicles: 0,
            average_health_score: 0,
            critical_alerts: 0,
            total_alerts: 0,
          },
          health_breakdown: emptyHealthBreakdown,
        }, 0), [], []);

        setSummary(fallbackSummary);
        setVehicles([]);
        setAlerts([]);
        setComplianceRecords([]);
        setRealtimeMessages([]);
        setUsingMockData(false);
        setDashboardError('Unable to load authenticated agency vehicles from Supabase. Check your session and agency profile.');
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let mockData = getMockDashboardData();

      try {
        const persistedVehicles = await getVehicles();
        const fallbackVehicles = mergeVehicles(mockVehicles, persistedVehicles);
        const fallbackAlerts = normalizeAlerts(mockAlerts);
        mockData = {
          vehicles: fallbackVehicles,
          alerts: fallbackAlerts,
          summary: getDisplaySummary(normalizeSummary({
            summary: {
              total_vehicles: fallbackVehicles.length,
              active_vehicles: fallbackVehicles.filter((vehicle) => vehicle.status === 'active').length,
              maintenance_vehicles: fallbackVehicles.filter((vehicle) => vehicle.status === 'maintenance').length,
              average_health_score: 78.3,
              critical_alerts: 1,
              total_alerts: fallbackAlerts.length,
            },
            health_breakdown: getHealthBreakdownFromVehicles(fallbackVehicles),
          }, fallbackVehicles.length), fallbackVehicles, fallbackAlerts),
        };
      } catch (fallbackError) {
        console.warn('Unable to read persisted vehicles during dashboard fallback.', fallbackError);
      }

      ensurePartConditionHistory(mockData.vehicles);
      const [nextCompliance, nextMessages] = await Promise.all([
        getComplianceRecords(mockData.vehicles),
        getRecentWhatsAppMessages(),
      ]);
      setSummary(mockData.summary);
      setVehicles(mockData.vehicles);
      setAlerts(mockData.alerts);
      setComplianceRecords(nextCompliance);
      setRealtimeMessages(nextMessages);
      setUsingMockData(true);
      setDashboardError('Unable to load live dashboard data. Showing the safest available fallback.');
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (auth.loading || !auth.allowed) return undefined;

    setActiveTab(getDashboardTabFromUrl());
    setActivityLog(readWhatsAppActivity());
    getWhatsAppAlerts()
      .then(setWhatsappAlertsSent)
      .catch(() => setWhatsappAlertsSent(readWhatsAppAlerts()));
    refreshAgencyOptions();
    fetchDashboardData(true);
    const interval = setInterval(() => fetchDashboardData(false), 30000); // Refresh every 30s
    const refreshAgenciesOnFocus = () => refreshAgencyOptions();
    const refreshAgenciesOnStorage = (event) => {
      if (!event.key || event.key === 'fleetguard_local_agencies') refreshAgencyOptions();
    };

    window.addEventListener('focus', refreshAgenciesOnFocus);
    window.addEventListener('storage', refreshAgenciesOnStorage);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refreshAgenciesOnFocus);
      window.removeEventListener('storage', refreshAgenciesOnStorage);
    };
  }, [auth.loading, auth.allowed]);

  const realtimeState = useSupabaseRealtime({
    tables: ['vehicles', 'alerts', 'predictions', 'whatsapp_messages', 'vehicle_compliance'],
    onChange: () => {
      setLastLiveEventAt(new Date().toISOString());
      fetchDashboardData(false);
      getWhatsAppAlerts()
        .then(setWhatsappAlertsSent)
        .catch(() => setWhatsappAlertsSent(readWhatsAppAlerts()));
      setActivityLog(readWhatsAppActivity());
    },
  });

  const runDemoSeed = async () => {
    setSeedStatus('Preparing demo fleet...');
    setDemoModeEnabled(true);

    try {
      const result = await seedDemoFleetIfEmpty();
      setSeedStatus(result.reason);
      await fetchDashboardData(false);
    } catch (error) {
      console.warn('Demo seed failed.', error);
      setSeedStatus('Demo seed could not complete. Existing data was not overwritten.');
    }
  };

  const changeDashboardSection = (section) => {
    setActiveTab(section);

    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/dashboard?tab=${section}`);
    }
  };

  const getHealthColor = (score) => {
    if (score >= 90) return '#9af044';
    if (score >= 80) return '#72c527';
    if (score >= 60) return '#f59e0b';
    return '#ef4444';
  };

  const getHealthLabel = (score) => {
    if (score >= 90) return 'Excellent';
    if (score >= 80) return 'Good';
    if (score >= 60) return 'Fair';
    return 'Poor';
  };

  const getSeverityColor = (severity) => {
    if (severity === 'critical') return '#dc2626';
    if (severity === 'high') return '#ef4444';
    if (severity === 'medium') return '#f59e0b';
    return '#72c527';
  };

  const updateVehicleForm = (field, value) => {
    setVehicleForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const addVehicle = async (event) => {
    event.preventDefault();
    setVehicleFormError('');

    const mileageInput = parseNonNegativeFormNumber(vehicleForm.mileage);
    const batteryAgeInput = parseNonNegativeFormNumber(vehicleForm.batteryAge);
    const vehicleAgeInput = parseNonNegativeFormNumber(vehicleForm.vehicleAge);
    const mileage = mileageInput.value;
    const batteryAge = batteryAgeInput.value;
    const vehicleAge = vehicleAgeInput.value;
    const plateNumber = vehicleForm.plateNumber.trim().toUpperCase();
    const driverComplaint = vehicleForm.driverComplaint.trim() || 'None';

    if (
      !vehicleForm.vehicleName.trim() ||
      !plateNumber ||
      !vehicleForm.agency.trim() ||
      !vehicleForm.lastServiceDate ||
      !vehicleForm.brakeCondition ||
      !vehicleForm.tireCondition
    ) {
      setVehicleFormError('Fill in vehicle name, plate number, agency, last service date, brake condition, and tire condition.');
      return;
    }

    if (!mileageInput.valid || !batteryAgeInput.valid || !vehicleAgeInput.valid) {
      setVehicleFormError('Mileage, battery age, and vehicle age must be valid numbers greater than or equal to zero.');
      return;
    }

    if (normalizeVehicles(vehicles).some((vehicle) => vehicle.registration.toUpperCase() === plateNumber)) {
      setVehicleFormError('A vehicle with that plate number already exists.');
      return;
    }

    try {
      const createdVehicle = await saveVehicle({
        vehicleName: vehicleForm.vehicleName,
        plateNumber,
        agency: vehicleForm.agency,
        mileage,
        lastServiceDate: vehicleForm.lastServiceDate,
        brakeCondition: toVehicleCondition(vehicleForm.brakeCondition),
        tireCondition: toVehicleCondition(vehicleForm.tireCondition),
        batteryAge,
        vehicleAge,
        driverComplaint,
      });

      appendPartConditionSnapshot(createdVehicle, {
        source: 'manual_vehicle_entry',
        note: 'Vehicle added to fleet',
      });
      setVehicles((currentVehicles) =>
        isSupabaseConfigured()
          ? dedupeVehicles([createdVehicle, ...currentVehicles])
          : mergeVehicles(currentVehicles, [createdVehicle])
      );
      setVehicleForm(emptyVehicleForm);
      setShowAddVehicleForm(false);
      setSelectedVehicle(createdVehicle);
      await fetchDashboardData(false);
    } catch (error) {
      console.warn('Vehicle save failed.', error);
      setVehicleFormError(error instanceof Error ? error.message : 'Vehicle could not be saved. Check the details and try again.');
    }
  };

  const downloadFleetCsvTemplate = () => {
    const blob = new Blob([buildFleetCsvTemplate()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fleetguardai-fleet-import-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFleetCsvFile = async (event) => {
    const file = event.target.files?.[0];
    setCsvImportFeedback('');
    setCsvImportError('');

    if (!file) return;

    try {
      const text = await file.text();
      const result = parseFleetCsv(text);
      setCsvFileName(file.name);
      setCsvPreviewRows(result.rows);

      if (result.missingColumns.length) {
        setCsvImportError(`Missing CSV column(s): ${result.missingColumns.join(', ')}.`);
        return;
      }

      if (!result.rows.length) {
        setCsvImportError('No vehicle rows were found in the selected CSV.');
        return;
      }

      const validCount = getValidFleetCsvRows(result.rows).length;
      const invalidCount = result.rows.length - validCount;
      setCsvImportFeedback(
        invalidCount
          ? `Parsed ${result.rows.length} row(s). ${validCount} row(s) are ready to import; ${invalidCount} row(s) need fixes.`
          : `Parsed ${result.rows.length} row(s). ${validCount} row(s) are ready to import.`
      );
    } catch (error) {
      console.warn('CSV parsing failed.', error);
      setCsvFileName(file.name);
      setCsvPreviewRows([]);
      setCsvImportError('FleetGuardAI could not read this CSV. Check the template format and try again.');
    } finally {
      event.target.value = '';
    }
  };

  const importFleetCsvRows = async () => {
    setCsvImportFeedback('');
    setCsvImportError('');

    const validRows = getValidFleetCsvRows(csvPreviewRows);
    if (!validRows.length) {
      setCsvImportError('No valid rows are ready to import. Fix the CSV errors first.');
      return;
    }

    setCsvImporting(true);

    try {
      const session = await ensureActiveSession();
      if (!session?.access_token) {
        throw new Error('Sign in again before importing vehicles.');
      }

      const response = await fetch('/api/fleet/import-csv', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rows: validRows }),
      });
      const result = await response.json().catch(() => ({}));
      const invalidRowMessage = formatCsvIssueRows(result.invalidRows);
      const failedRowMessage = formatCsvIssueRows(result.failedRows);

      if (!response.ok || !result.success) {
        if (Array.isArray(result.invalidRows) && result.invalidRows.length) {
          setCsvPreviewRows((currentRows) => applyCsvIssueRowsToPreview(currentRows, result.invalidRows));
        }
        if (Array.isArray(result.failedRows) && result.failedRows.length) {
          setCsvPreviewRows((currentRows) => applyCsvIssueRowsToPreview(currentRows, result.failedRows));
        }
        throw new Error(
          invalidRowMessage ||
          failedRowMessage ||
          result.error ||
          `Fleet CSV import failed with ${response.status} ${response.statusText}.`
        );
      }

      if (Array.isArray(result.vehicles) && result.vehicles.length) {
        setVehicles((currentVehicles) =>
          isSupabaseConfigured()
            ? dedupeVehicles([...result.vehicles, ...currentVehicles])
            : mergeVehicles(currentVehicles, result.vehicles)
        );
      }

      setCsvImportFeedback(result.message || `Imported ${result.importedCount || validRows.length} vehicle(s).`);
      if (Array.isArray(result.failedRows) && result.failedRows.length) {
        setCsvPreviewRows((currentRows) => applyCsvIssueRowsToPreview(currentRows, result.failedRows));
        setCsvImportError(formatCsvIssueRows(result.failedRows));
      } else {
        setCsvPreviewRows([]);
        setCsvFileName('');
      }

      await fetchDashboardData(false);
    } catch (error) {
      console.warn('Fleet CSV import failed.', error);
      setCsvImportError(error instanceof Error ? error.message : 'Fleet CSV import failed. Check the file and try again.');
    } finally {
      setCsvImporting(false);
    }
  };

  const processWhatsAppMessage = (event) => {
    event.preventDefault();

    ensurePartConditionHistory(normalizeVehicles(vehicles));
    const parsed = findWhatsAppVehicle(whatsappMessage, normalizeVehicles(vehicles));
    if (parsed.error) {
      setWhatsappFeedback({ type: 'error', message: parsed.error });
      return;
    }

    const { updatedVehicle, risk } = buildWhatsAppVehicleUpdate(parsed.vehicle, parsed.message);
    const updatePayload = {
      status: updatedVehicle.status,
      health_score: updatedVehicle.health_score,
      last_service: updatedVehicle.last_service,
      mileage_since_last_service: updatedVehicle.mileage_since_last_service,
      brake_condition: updatedVehicle.brake_condition,
      tire_condition: updatedVehicle.tire_condition,
      battery_age: updatedVehicle.battery_age,
      driver_complaint: updatedVehicle.driver_complaint,
      alerts_count: updatedVehicle.alerts_count,
    };

    saveLocalVehicleUpdate(parsed.plateNumber, updatePayload);
    appendPartConditionSnapshot(updatedVehicle, {
      source: 'whatsapp_simulator',
      note: parsed.message,
      serviceEvent: isServicedWhatsAppMessage(parsed.message),
    });

    setVehicles((currentVehicles) =>
      normalizeVehicles(currentVehicles).map((vehicle) =>
        normalizePlateNumber(vehicle.registration) === normalizePlateNumber(parsed.plateNumber)
          ? { ...vehicle, ...updatePayload }
          : vehicle
      )
    );

    setSelectedVehicle((currentVehicle) =>
      currentVehicle && normalizePlateNumber(currentVehicle.registration) === normalizePlateNumber(parsed.plateNumber)
        ? { ...currentVehicle, ...updatePayload }
        : currentVehicle
    );

    const activity = {
      id: `wa-${Date.now()}`,
      plateNumber: updatedVehicle.registration,
      vehicleId: updatedVehicle.id,
      vehicleName: `${updatedVehicle.make} ${updatedVehicle.model}`,
      message: parsed.message,
      status: updatedVehicle.status,
      riskScore: risk.score,
      riskLevel: risk.level,
      recommendedAction: risk.recommendedAction,
      createdAt: new Date().toISOString(),
    };

    setActivityLog(saveWhatsAppActivity(activity));
    setWhatsappFeedback({
      type: 'success',
      message: `${updatedVehicle.registration} logged. Risk ${risk.score}/100 (${risk.level}); status set to ${updatedVehicle.status}.`,
    });
    setWhatsappMessage('');
  };

  const resolveAlertRecipientPhone = (vehicle) => {
    const directPhone = [
      vehicle.recipient_phone,
      vehicle.recipientPhone,
      vehicle.driver_phone,
      vehicle.driverPhone,
      vehicle.agency_phone,
      vehicle.agencyPhone,
      vehicle.phone,
    ].map(normalizePhoneCandidate).find(Boolean);

    if (directPhone) return directPhone;

    const agencyPhone = normalizePhoneCandidate(agencyContacts[String(vehicle.agency || '').trim().toLowerCase()]);
    if (agencyPhone) return agencyPhone;

    if (typeof window === 'undefined') return '';

    return normalizePhoneCandidate(
      window.prompt(`Enter WhatsApp recipient phone for ${vehicle.registration} (example: +254712345678).`) || ''
    );
  };

  const triggerWhatsAppAlert = async (event, vehicle, risk, partSwap) => {
    event.stopPropagation();
    setAlertTriggerFeedback('');
    const recipientPhone = resolveAlertRecipientPhone(vehicle);

    if (!recipientPhone) {
      setAlertTriggerFeedback(`Enter a WhatsApp recipient phone before sending an alert for ${vehicle.registration}.`);
      return;
    }

    const pendingAlert = createWhatsAppAlert({
      vehiclePlate: vehicle.registration,
      vehicleId: vehicle.id,
      vehicleName: `${vehicle.make} ${vehicle.model}`,
      message: buildWhatsAppAlertMessage(vehicle, risk, partSwap),
      recipientPhone,
    });

    const pendingAlerts = upsertWhatsAppAlert(pendingAlert);
    setWhatsappAlertsSent(pendingAlerts);
    setSendingAlertIds((current) => ({ ...current, [vehicle.id]: true }));

    try {
      const deliveredAlert = await sendWhatsAppAlert(pendingAlert);
      const deliveredAlerts = upsertWhatsAppAlert(deliveredAlert);
      setWhatsappAlertsSent(deliveredAlerts);
      setAlertTriggerFeedback(`WhatsApp alert sent for ${vehicle.registration} to ${recipientPhone}.`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Twilio WhatsApp send failed.';
      const failedAlert = {
        ...pendingAlert,
        status: 'failed' as const,
        errorMessage,
        timestamp: new Date().toISOString(),
      };
      const failedAlerts = upsertWhatsAppAlert(failedAlert);
      setWhatsappAlertsSent(failedAlerts);
      setAlertTriggerFeedback(`WhatsApp alert failed for ${vehicle.registration}: ${errorMessage}`);
    } finally {
      setSendingAlertIds((current) => ({ ...current, [vehicle.id]: false }));
    }
  };

  const showVehiclePrediction = (event, vehicle) => {
    event.stopPropagation();
    const prediction = buildVehiclePrediction(vehicle);

    setSelectedVehicle(vehicle);
    setVehiclePredictions((current) => ({
      ...current,
      [vehicle.id]: prediction,
    }));
  };

  if (auth.loading || !auth.allowed || loading) {
    return (
      <div className={styles.loadingPage}>
        <div className={styles.loadingCard}>
          <div className={styles.loaderRing} />
          <p className={styles.loadingTitle}>{auth.loading || !auth.allowed ? 'Checking Secure Session' : 'Loading FleetGuardAI'}</p>
          <p className={styles.loadingText}>{auth.loading || !auth.allowed ? auth.message : 'Syncing vehicles, alerts, and risk signals.'}</p>
          <div className={styles.skeletonStack} aria-hidden="true">
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonLineShort} />
          </div>
        </div>
      </div>
    );
  }

  // Safe defaults to avoid rendering crashes if some fields are missing
  const safeVehicles = normalizeVehicles(vehicles);
  const safeActivities = Array.isArray(activityLog) ? activityLog : [];
  const safeWhatsAppAlertsSent = Array.isArray(whatsappAlertsSent) ? whatsappAlertsSent : [];
  const csvValidRowCount = getValidFleetCsvRows(csvPreviewRows).length;
  const csvInvalidRowCount = csvPreviewRows.length - csvValidRowCount;
  const partSwapFindings = safeVehicles
    .map((vehicle) => ({ vehicle, detection: detectPartSwap(vehicle) }))
    .filter(({ detection }) => detection.fraudStatus !== 'safe');
  const complianceItems = flattenCompliance(complianceRecords);
  const complianceSummary = getComplianceSummary(complianceRecords);
  const complianceAlerts = buildComplianceAlerts(complianceRecords);
  const safeAlerts = normalizeAlerts([
    ...complianceAlerts,
    ...getPartSwapAlerts(partSwapFindings),
    ...getOutboundWhatsAppAlerts(safeWhatsAppAlertsSent),
    ...getActivityAlerts(safeActivities),
    ...normalizeAlerts(alerts),
  ]);
  const safeSummary = getDisplaySummary(summary, safeVehicles, safeAlerts);
  const hb = safeSummary.health_breakdown;
  const totalVehicles = safeSummary.total_vehicles || safeVehicles.length || 0;
  const percent = (n) => (totalVehicles > 0 ? ((n / totalVehicles) * 100) : 0);
  const vehicleAgencyOptions = Array.from(new Set([vehicleForm.agency, ...agencyOptions].filter(Boolean)));
  const vehicleRiskProfiles = safeVehicles.map((vehicle) => ({
    vehicle,
    risk: getVehicleRisk(vehicle),
    partSwap: detectPartSwap(vehicle),
  }));
  const highRiskVehicles = vehicleRiskProfiles.filter(
    ({ risk }) => risk.level === 'high' || risk.level === 'critical'
  );
  const overviewVehicles = [...vehicleRiskProfiles].sort((a, b) => b.risk.score - a.risk.score).slice(0, 6);
  const vehicleTypeBreakdown = getVehicleTypeBreakdown(safeVehicles);
  const vehicleTypeTotal = Math.max(
    vehicleTypeBreakdown.cars + vehicleTypeBreakdown.vans + vehicleTypeBreakdown.trucks,
    1
  );
  const carSlice = (vehicleTypeBreakdown.cars / vehicleTypeTotal) * 100;
  const vanSlice = carSlice + (vehicleTypeBreakdown.vans / vehicleTypeTotal) * 100;
  const pieBackground = `conic-gradient(#9af044 0 ${carSlice}%, #eef4f0 ${carSlice}% ${vanSlice}%, #f59e0b ${vanSlice}% 100%)`;
  const healthTrend = getFleetHealthTrend(safeVehicles, safeSummary.average_health_score);
  const chartPoints = getLineChartPoints(healthTrend);
  const trendPolyline = chartPoints.map((point) => `${point.x},${point.y}`).join(' ');
  const trendArea = `22,166 ${trendPolyline} 342,166`;
  const liveFeedItems = getActivityFeedItems(safeActivities, safeAlerts, safeVehicles, realtimeMessages, complianceItems);
  const activeAlertsCount = safeSummary.total_alerts || safeAlerts.length || 0;
  const fleetHealth = clampNumber(safeSummary.average_health_score);
  const getAlertVehicle = (alert) => {
    const alertVehicleId = String(alert.vehicle_id || '');
    const normalizedMessage = normalizePlateNumber(alert.message);

    return safeVehicles.find((vehicle) => String(vehicle.id) === alertVehicleId) ||
      safeVehicles.find((vehicle) => normalizePlateNumber(vehicle.registration) && normalizedMessage.includes(normalizePlateNumber(vehicle.registration))) ||
      null;
  };
  const getAlertCategory = (alert) => {
    const component = String(alert.component || '').toLowerCase();
    const message = String(alert.message || '').toLowerCase();
    const severity = String(alert.severity || '').toLowerCase();

    if (component.includes('part_swap') || message.includes('part swap')) return 'fraud';
    if (component.includes('whatsapp') || message.includes('whatsapp')) return 'whatsapp';
    if (component.includes('compliance') || message.includes('ntsa') || message.includes('psv') || message.includes('insurance')) return 'maintenance';
    if (component.includes('maintenance') || severity === 'high' || severity === 'critical') return 'maintenance';
    if (severity === 'high' || severity === 'critical') return 'high';
    return 'general';
  };
  const enrichedAlerts = safeAlerts.map((alert) => {
    const vehicle = getAlertVehicle(alert);
    const risk = vehicle ? getVehicleRisk(vehicle) : null;
    const category = getAlertCategory(alert);
    const severity = toText(alert.severity, 'low').toLowerCase();
    const status = alert.status || (severity === 'low' ? 'resolved' : category === 'whatsapp' ? 'sent' : 'active');

    return {
      ...alert,
      category,
      vehicle,
      risk,
      status,
      vehicleLabel: vehicle ? `${vehicle.make} ${vehicle.model}` : `Vehicle #${alert.vehicle_id}`,
      vehiclePlate: vehicle?.registration || 'N/A',
      recommendedAction: risk?.recommendedAction || 'Review this alert and inspect the related vehicle data.',
    };
  });
  const filteredAlerts = enrichedAlerts.filter((alert) => {
    if (alertFilter === 'all') return true;
    if (alertFilter === 'high') return alert.severity === 'high' || alert.severity === 'critical' || alert.risk?.level === 'high' || alert.risk?.level === 'critical';
    if (alertFilter === 'maintenance') return alert.category === 'maintenance' || alert.component === 'maintenance';
    if (alertFilter === 'fraud') return alert.category === 'fraud';
    if (alertFilter === 'whatsapp') return alert.category === 'whatsapp';
    return true;
  });
  const selectedAlert = enrichedAlerts.find((alert) => String(alert.id) === String(selectedAlertId)) || filteredAlerts[0] || null;

  return (
    <div className={styles.dashboardPage}>
      <SidebarNav activeItem={activeTab === 'vehicles' || activeTab === 'alerts' ? activeTab : 'overview'} onSectionChange={changeDashboardSection} />

      <div className={styles.dashboardContent}>
        <header className={styles.topBar}>
          <div className={styles.topBarInner}>
            <div>
              <p className={styles.kicker}>Fleet Operations</p>
              <h1 className={styles.title}>Command Dashboard</h1>
            </div>
            <div className={styles.refreshPill}>
              <span className={styles.pulseDot} />
              {refreshing
                ? 'Refreshing...'
                : realtimeState === 'live'
                  ? `LIVE${lastLiveEventAt ? ` • ${formatTimestamp(lastLiveEventAt)}` : ''}`
                  : realtimeState === 'connecting'
                    ? 'Connecting live sync...'
                    : realtimeState === 'disabled'
                      ? 'Live sync disabled'
                      : 'Live sync retrying'}
            </div>
          </div>
        </header>

        <main className={styles.main}>
        {usingMockData && (
          <div className={styles.mockNotice}>
            {dashboardError || 'Backend unavailable. Showing demo fleet data so the dashboard stays usable.'}
            <button className={styles.noticeButton} type="button" onClick={() => fetchDashboardData(false)}>
              Retry live data
            </button>
          </div>
        )}

        {safeVehicles.length === 0 && (
          <div className={styles.mockNotice}>
            No vehicles added yet. Create a vehicle, connect Supabase data, or seed an optional demo fleet.
            <button className={styles.noticeButton} type="button" onClick={runDemoSeed}>
              Seed demo fleet
            </button>
            {seedStatus && <span className={styles.noticeMeta}>{seedStatus}</span>}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className={styles.overview}>
            <section className={styles.summaryGrid} aria-label="Fleet summary">
              <div className={styles.summaryCard}>
                <div className={styles.metricHeader}>
                  <span className={styles.metricLabel}>Total Vehicles</span>
                  <span className={styles.metricIcon}><DashboardIcon type="vehicles" /></span>
                </div>
                <div className={styles.metricValue} key={`vehicles-${safeSummary.total_vehicles}`}>{safeSummary.total_vehicles}</div>
                <div className={styles.metricDetail}>{safeSummary.active_vehicles} active, {safeSummary.maintenance_vehicles} in maintenance</div>
              </div>

              <div className={styles.summaryCard}>
                <div className={styles.metricHeader}>
                  <span className={styles.metricLabel}>Active Alerts</span>
                  <span className={styles.metricIcon}><DashboardIcon type="alerts" /></span>
                </div>
                <div className={styles.metricValue} key={`alerts-${activeAlertsCount}`}>{activeAlertsCount}</div>
                <div className={styles.metricDetail}>{safeSummary.critical_alerts} high priority signals</div>
              </div>

              <div className={styles.summaryCard}>
                <div className={styles.metricHeader}>
                  <span className={styles.metricLabel}>High Risk Vehicles</span>
                  <span className={styles.metricIcon}><DashboardIcon type="risk" /></span>
                </div>
                <div className={styles.metricValue} key={`risk-${highRiskVehicles.length}`}>{highRiskVehicles.length}</div>
                <div className={styles.metricDetail}>Risk engine flags high or critical breakdown probability</div>
              </div>

              <div className={styles.summaryCard}>
                <div className={styles.metricHeader}>
                  <span className={styles.metricLabel}>Fleet Health</span>
                  <span className={styles.metricIcon}><DashboardIcon type="health" /></span>
                </div>
                <div className={styles.metricValue} key={`health-${fleetHealth}`}>{fleetHealth}%</div>
                <div className={styles.metricDetail}>{getHealthLabel(fleetHealth)} operating condition</div>
              </div>
            </section>

            <section className={styles.compliancePanel}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Kenyan Fleet Compliance</h2>
                  <p>Insurance, PSV, and NTSA inspection windows with WhatsApp reminder preview support.</p>
                </div>
                <div className={styles.refreshPill}>
                  <span className={styles.pulseDot} />
                  {complianceSummary.critical} critical
                </div>
              </div>

              <div className={styles.complianceGrid}>
                {([
                  { label: 'Safe', count: complianceSummary.safe, status: 'safe' },
                  { label: 'Warning', count: complianceSummary.warning, status: 'warning' },
                  { label: 'Critical', count: complianceSummary.critical, status: 'critical' },
                ] as const).map(({ label, count, status }) => (
                  <div
                    className={styles.complianceStat}
                    key={label}
                    style={{ borderColor: `${getComplianceColor(status)}44` }}
                  >
                    <span>{label}</span>
                    <strong style={{ color: getComplianceColor(status) }}>{count}</strong>
                  </div>
                ))}
                <div className={styles.compliancePreview}>
                  <span>Reminder preview</span>
                  <strong>
                    {complianceSummary.next
                      ? buildComplianceReminderPreview(complianceSummary.next)
                      : 'No compliance reminders pending.'}
                  </strong>
                </div>
              </div>
            </section>

            <section>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Fleet Intelligence</h2>
                  <p>Trend, asset mix, and health distribution from the current dashboard data.</p>
                </div>
              </div>

              <div className={styles.chartsGrid}>
                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}>Fleet Health Trend</h3>
                  <p className={styles.chartSubtitle}>Rolling health estimate from recent fleet signals</p>
                  <svg className={styles.lineChart} viewBox="0 0 364 188" role="img" aria-label="Fleet health trend over time">
                    {[42, 82, 122, 162].map((y) => (
                      <line key={y} className={styles.chartGridLine} x1="22" y1={y} x2="342" y2={y} />
                    ))}
                    <path className={styles.chartArea} d={`M ${trendArea} Z`} />
                    <polyline className={styles.chartLine} points={trendPolyline} />
                    {chartPoints.map((point) => (
                      <circle key={point.label} className={styles.chartPoint} cx={point.x} cy={point.y} r="5">
                        <title>{`${point.label}: ${point.value}%`}</title>
                      </circle>
                    ))}
                  </svg>
                  <div className={styles.chartLabels}>
                    {healthTrend.map((point) => (
                      <span key={point.label}>{point.label}</span>
                    ))}
                  </div>
                </div>

                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}>Vehicle Types</h3>
                  <p className={styles.chartSubtitle}>Cars, vans, and trucks in service</p>
                  <div className={styles.pieWrap}>
                    <div className={styles.pieChart} style={{ background: pieBackground }} />
                    <div className={styles.legend}>
                      {[
                        ['Cars', vehicleTypeBreakdown.cars, '#9af044'],
                        ['Vans', vehicleTypeBreakdown.vans, '#eef4f0'],
                        ['Trucks', vehicleTypeBreakdown.trucks, '#f59e0b'],
                      ].map(([label, count, color]) => (
                        <div className={styles.legendItem} key={label}>
                          <span className={styles.legendLabel}>
                            <span className={styles.legendDot} style={{ background: String(color) }} />
                            {label}
                          </span>
                          <strong>{count}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}>Risk Distribution</h3>
                  <p className={styles.chartSubtitle}>Excellent, good, fair, and poor vehicle health</p>
                  <div className={styles.riskBars}>
                    {[
                      ['Excellent', hb.excellent, '#9af044'],
                      ['Good', hb.good, '#eef4f0'],
                      ['Fair', hb.fair, '#f59e0b'],
                      ['Poor', hb.poor, '#ef4444'],
                    ].map(([label, count, color]) => {
                      const width = Math.max(percent(Number(count)), Number(count) > 0 ? 5 : 0);

                      return (
                        <div className={styles.riskBarRow} key={label}>
                          <span>{label}</span>
                          <div className={styles.riskTrack}>
                            <div className={styles.riskFill} style={{ width: `${width}%`, background: String(color) }} />
                          </div>
                          <strong>{count}</strong>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className={styles.twoColumnGrid}>
              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>Active Fleet</h2>
                    <p>Highest-risk vehicles first, with quick actions kept close.</p>
                  </div>
                  <button className={styles.quickButtonSecondary} type="button" onClick={() => changeDashboardSection('vehicles')}>
                    View all
                  </button>
                </div>

                {overviewVehicles.length === 0 ? (
                  <div className={styles.emptyState}>No vehicles found for this fleet.</div>
                ) : (
                  <div className={styles.fleetCards}>
                    {overviewVehicles.map(({ vehicle, risk, partSwap }) => {
                      const statusColor = vehicle.status === 'active' ? '#9af044' : '#f59e0b';

                      return (
                        <div className={styles.vehicleCard} key={`overview-vehicle-${vehicle.id}`}>
                          <div className={styles.vehicleTop}>
                            <div>
                              <div className={styles.vehicleName}>{vehicle.make} {vehicle.model}</div>
                              <span className={styles.plate}>{vehicle.registration}</span>
                            </div>
                            <span className={styles.statusPill} style={{ color: statusColor, background: `${statusColor}22` }}>
                              {vehicle.status}
                            </span>
                          </div>

                          <div className={styles.riskScore}>
                            <span className={styles.riskNumber} style={{ color: getRiskColor(risk.level) }}>{risk.score}</span>
                            <div className={styles.riskTrackWide}>
                              <span style={{ width: `${risk.score}%`, background: getRiskColor(risk.level) }} />
                            </div>
                          </div>

                          <div className={styles.metricDetail}>Risk level: {risk.level}. Fraud status: {partSwap.fraudStatus}.</div>

                          <div className={styles.quickActions}>
                            <button
                              className={styles.quickButton}
                              type="button"
                              onClick={(event) => {
                                showVehiclePrediction(event, vehicle);
                                changeDashboardSection('vehicles');
                              }}
                            >
                              Prediction
                            </button>
                            <button
                              className={styles.quickButtonSecondary}
                              type="button"
                              onClick={() => {
                                window.location.href = getVehicleDetailsHref(vehicle);
                              }}
                            >
                              Details
                            </button>
                            {shouldShowWhatsAppAlertButton(risk, partSwap) && (
                              <button
                                className={styles.quickButtonSecondary}
                                type="button"
                                disabled={Boolean(sendingAlertIds[vehicle.id])}
                                onClick={(event) => triggerWhatsAppAlert(event, vehicle, risk, partSwap)}
                              >
                                {sendingAlertIds[vehicle.id] ? 'Sending' : 'Alert'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>Real-Time Activity</h2>
                    <p>Recent vehicle updates, WhatsApp messages, and alert signals.</p>
                  </div>
                </div>

                {liveFeedItems.length === 0 ? (
                  <div className={styles.emptyState}>No live activity yet.</div>
                ) : (
                  <div className={styles.feedList}>
                    {liveFeedItems.map((item) => (
                      <div className={styles.feedItem} key={item.id}>
                        <span className={styles.feedRail} />
                        <div>
                          <div className={styles.feedTitle}>
                            <span>{item.source === 'whatsapp' ? <WhatsAppMark label={item.title} /> : item.title}</span>
                            <span className={styles.timestamp}>{formatTimestamp(item.timestamp)}</span>
                          </div>
                          <div className={styles.feedDetail}>{item.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className={styles.alertsFraudGrid}>
              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>Alerts & High Risk</h2>
                    <p>Vehicles currently requiring closer maintenance attention.</p>
                  </div>
                </div>

                {highRiskVehicles.length === 0 ? (
                  <div className={styles.emptyState}>No high-risk vehicles at the moment.</div>
                ) : (
                  <div className={styles.riskList}>
                    {highRiskVehicles.slice(0, 5).map(({ vehicle, risk }) => (
                      <div className={styles.riskItem} key={`high-risk-${vehicle.id}`} style={{ borderLeftColor: getRiskColor(risk.level) }}>
                        <div className={styles.riskTitle}>
                          <span>{vehicle.registration}</span>
                          <span style={{ color: getRiskColor(risk.level), textTransform: 'uppercase' }}>{risk.level} {risk.score}</span>
                        </div>
                        <div className={styles.riskDetail}>{risk.reasons[0] || risk.recommendedAction}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>Possible Part Swap Detection</h2>
                    <p>Fraud signals are treated as possible patterns, not certainty.</p>
                  </div>
                </div>

                {partSwapFindings.length === 0 ? (
                  <div className={styles.emptyState}>No possible part swap patterns currently detected.</div>
                ) : (
                  <div className={styles.riskList}>
                    {partSwapFindings.slice(0, 5).map(({ vehicle, detection }) => (
                      <div className={styles.riskItem} key={`fraud-${vehicle.id}`} style={{ borderLeftColor: getFraudColor(detection.fraudStatus) }}>
                        <div className={styles.riskTitle}>
                          <span>{vehicle.registration}</span>
                          <span style={{ color: getFraudColor(detection.fraudStatus), textTransform: 'uppercase' }}>
                            {detection.fraudStatus} {detection.fraudScore}
                          </span>
                        </div>
                        <div className={styles.riskDetail}>{detection.label}: {detection.reasons[0]}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className={styles.compliancePanel}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>GPS & Map Readiness</h2>
                  <p>Architecture placeholders for live tracking, geofencing, idle detection, and dispatch maps.</p>
                </div>
              </div>
              <div className={styles.futureOpsGrid}>
                {['GPS tracking', 'Geofencing', 'Live map', 'Idle vehicle detection'].map((module) => (
                  <div className={styles.futureOpsModule} key={module}>
                    <span>{module}</span>
                    <strong>Ready for Integration</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className={styles.alertsFraudGrid}>
              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>WhatsApp Simulator</h2>
                    <p>Log incoming driver updates without leaving the overview.</p>
                  </div>
                </div>

                <form onSubmit={processWhatsAppMessage} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <input
                    value={whatsappMessage}
                    onChange={(event) => {
                      setWhatsappMessage(event.target.value);
                      setWhatsappFeedback(null);
                    }}
                    placeholder="KDA123X brake noise"
                    style={{ flex: '1 1 220px', minWidth: 0, boxSizing: 'border-box', padding: '12px 13px', background: 'rgba(3, 6, 4, 0.72)', color: '#eef4f0', border: '1px solid rgba(222, 232, 225, 0.14)', borderRadius: '12px', outline: 'none' }}
                  />
                  <button className={styles.quickButton} type="submit">
                    Process
                  </button>
                </form>

                {whatsappFeedback && (
                  <div style={{ marginTop: '12px', padding: '11px 12px', borderRadius: '12px', fontSize: '13px', background: whatsappFeedback.type === 'success' ? 'rgba(6, 78, 59, 0.72)' : 'rgba(127, 29, 29, 0.72)', border: `1px solid ${whatsappFeedback.type === 'success' ? '#059669' : '#991b1b'}`, color: whatsappFeedback.type === 'success' ? '#a7f3d0' : '#fecaca' }}>
                    {whatsappFeedback.message}
                  </div>
                )}
              </div>

              <div className={styles.panel}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2>WhatsApp Alerts Sent</h2>
                    <p>Simulated outbound alert history for high-risk vehicles.</p>
                  </div>
                </div>

                {alertTriggerFeedback && (
                  <div style={{ marginBottom: '12px', padding: '11px 12px', borderRadius: '12px', fontSize: '13px', background: alertTriggerFeedback.includes('failed') ? 'rgba(127, 29, 29, 0.72)' : 'rgba(6, 78, 59, 0.72)', border: `1px solid ${alertTriggerFeedback.includes('failed') ? '#991b1b' : '#059669'}`, color: alertTriggerFeedback.includes('failed') ? '#fecaca' : '#a7f3d0' }}>
                    {alertTriggerFeedback}
                  </div>
                )}

                {safeWhatsAppAlertsSent.length === 0 ? (
                  <div className={styles.emptyState}>No WhatsApp alerts sent yet.</div>
                ) : (
                  <div className={styles.riskList}>
                    {safeWhatsAppAlertsSent.slice(0, 5).map((alert) => (
                      <div className={styles.riskItem} key={alert.id} style={{ borderLeftColor: getWhatsAppAlertStatusColor(alert.status) }}>
                        <div className={styles.riskTitle}>
                          <span><WhatsAppMark label={alert.vehiclePlate} /></span>
                          <span style={{ color: getWhatsAppAlertStatusColor(alert.status), textTransform: 'uppercase' }}>{alert.status}</span>
                        </div>
                        <div className={styles.riskDetail}>{alert.message}</div>
                        <div className={styles.timestamp}>
                          {alert.vehicleName} • {alert.recipientPhone ? `To ${alert.recipientPhone} • ` : ''}{formatTimestamp(alert.timestamp)}
                        </div>
                        {alert.status === 'failed' && alert.errorMessage && (
                          <div className={styles.riskDetail} style={{ color: '#fecaca' }}>{alert.errorMessage}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* VEHICLES TAB */}
        {activeTab === 'vehicles' && (
          <div style={{ animation: 'fadeIn 0.3s ease' }}>
            <div style={{ ...dashboardSectionCardStyle, marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: '600' }}>Add Vehicle</h3>
                  <div style={{ color: '#64748b', fontSize: '12px' }}>Saved locally until Supabase is connected.</div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddVehicleForm((current) => !current)}
                  style={{ padding: '9px 13px', background: showAddVehicleForm ? 'rgba(255, 255, 255, 0.08)' : 'linear-gradient(135deg, #9af044, #72c527)', color: showAddVehicleForm ? '#eef4f0' : '#071006', border: showAddVehicleForm ? '1px solid rgba(222, 232, 225, 0.14)' : 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 800, fontSize: '13px' }}
                >
                  {showAddVehicleForm ? 'Close Form' : 'New Vehicle'}
                </button>
              </div>

              {showAddVehicleForm && (
                <form onSubmit={addVehicle} style={{ marginTop: '16px', borderTop: '1px solid #334155', paddingTop: '16px' }}>
                  {vehicleFormError && (
                    <div style={{ background: '#7f1d1d', border: '1px solid #991b1b', color: '#fecaca', borderRadius: '6px', padding: '10px', fontSize: '13px', marginBottom: '12px' }}>
                      {vehicleFormError}
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Vehicle Name / Model</label>
                      <input
                        value={vehicleForm.vehicleName}
                        onChange={(event) => updateVehicleForm('vehicleName', event.target.value)}
                        placeholder="Toyota Hilux"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Plate Number</label>
                      <input
                        value={vehicleForm.plateNumber}
                        onChange={(event) => updateVehicleForm('plateNumber', event.target.value.toUpperCase())}
                        placeholder="KDD 222A"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px', textTransform: 'uppercase' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Agency</label>
                      <select
                        value={vehicleForm.agency}
                        onChange={(event) => updateVehicleForm('agency', event.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      >
                        {vehicleAgencyOptions.map((agency) => (
                          <option key={agency} value={agency}>{agency}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Mileage Since Last Service (km)</label>
                      <input
                        value={vehicleForm.mileage}
                        onChange={(event) => updateVehicleForm('mileage', event.target.value)}
                        min="0"
                        type="number"
                        placeholder="5200"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Last Service Date</label>
                      <input
                        value={vehicleForm.lastServiceDate}
                        onChange={(event) => updateVehicleForm('lastServiceDate', event.target.value)}
                        type="date"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Brake Condition</label>
                      <select
                        value={vehicleForm.brakeCondition}
                        onChange={(event) => updateVehicleForm('brakeCondition', event.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      >
                        <option value="good">Good</option>
                        <option value="fair">Fair</option>
                        <option value="poor">Poor</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Tire Condition</label>
                      <select
                        value={vehicleForm.tireCondition}
                        onChange={(event) => updateVehicleForm('tireCondition', event.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      >
                        <option value="good">Good</option>
                        <option value="fair">Fair</option>
                        <option value="poor">Poor</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Battery Age (months)</label>
                      <input
                        value={vehicleForm.batteryAge}
                        onChange={(event) => updateVehicleForm('batteryAge', event.target.value)}
                        min="0"
                        type="number"
                        placeholder="24"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Vehicle Age (years)</label>
                      <input
                        value={vehicleForm.vehicleAge}
                        onChange={(event) => updateVehicleForm('vehicleAge', event.target.value)}
                        min="0"
                        type="number"
                        placeholder="6"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px' }}
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: '12px' }}>
                    <label style={{ display: 'block', color: '#94a3b8', fontSize: '12px', marginBottom: '6px' }}>Driver Complaint</label>
                    <textarea
                      value={vehicleForm.driverComplaint}
                      onChange={(event) => updateVehicleForm('driverComplaint', event.target.value)}
                      placeholder="None, brake noise, vibration, hard start..."
                      rows={3}
                      style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '10px 12px', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px', fontFamily: 'inherit' }}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setVehicleForm(emptyVehicleForm);
                        setVehicleFormError('');
                      }}
                      style={{ padding: '10px 14px', background: '#0f172a', color: '#cbd5e1', border: '1px solid #334155', borderRadius: '6px', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Reset
                    </button>
                    <button
                      type="submit"
                      style={{ padding: '10px 14px', background: 'linear-gradient(135deg, #9af044, #72c527)', color: '#071006', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 800 }}
                    >
                      Save Vehicle
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div style={{ ...dashboardSectionCardStyle, marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: 600 }}>Import Fleet CSV</h3>
                  <div style={{ color: '#64748b', fontSize: '12px' }}>
                    Bulk import vehicles into your authenticated agency with prediction and compliance records.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={downloadFleetCsvTemplate}
                    style={{ padding: '9px 13px', background: 'rgba(255, 255, 255, 0.08)', color: '#eef4f0', border: '1px solid rgba(222, 232, 225, 0.14)', borderRadius: '10px', cursor: 'pointer', fontWeight: 800, fontSize: '13px' }}
                  >
                    Download CSV Template
                  </button>
                  <label style={{ padding: '9px 13px', background: 'linear-gradient(135deg, #9af044, #72c527)', color: '#071006', borderRadius: '10px', cursor: 'pointer', fontWeight: 800, fontSize: '13px' }}>
                    Select CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFleetCsvFile}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px', color: '#94a3b8', fontSize: '12px' }}>
                <span style={{ padding: '6px 9px', borderRadius: '999px', background: 'rgba(255, 255, 255, 0.06)', border: '1px solid rgba(222, 232, 225, 0.1)' }}>
                  Columns: {fleetCsvColumns.join(', ')}
                </span>
                {csvFileName && (
                  <span style={{ padding: '6px 9px', borderRadius: '999px', background: 'rgba(154, 240, 68, 0.1)', border: '1px solid rgba(154, 240, 68, 0.25)', color: '#c7f9a1' }}>
                    {csvFileName}
                  </span>
                )}
              </div>

              {csvImportFeedback && (
                <div style={{ marginTop: '12px', padding: '11px 12px', borderRadius: '12px', fontSize: '13px', background: 'rgba(6, 78, 59, 0.72)', border: '1px solid #059669', color: '#a7f3d0' }}>
                  {csvImportFeedback}
                </div>
              )}

              {csvImportError && (
                <div style={{ marginTop: '12px', padding: '11px 12px', borderRadius: '12px', fontSize: '13px', background: 'rgba(127, 29, 29, 0.72)', border: '1px solid #991b1b', color: '#fecaca', whiteSpace: 'pre-line' }}>
                  {csvImportError}
                </div>
              )}

              {csvPreviewRows.length > 0 && (
                <div style={{ marginTop: '16px', borderTop: '1px solid #334155', paddingTop: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: 700 }}>
                      Preview: {csvValidRowCount} valid, {csvInvalidRowCount} needs attention
                    </div>
                    <button
                      type="button"
                      disabled={csvImporting || csvValidRowCount === 0}
                      onClick={importFleetCsvRows}
                      style={{ padding: '10px 14px', background: csvImporting || csvValidRowCount === 0 ? '#334155' : 'linear-gradient(135deg, #9af044, #72c527)', color: csvImporting || csvValidRowCount === 0 ? '#cbd5e1' : '#071006', border: 'none', borderRadius: '10px', cursor: csvImporting || csvValidRowCount === 0 ? 'not-allowed' : 'pointer', fontWeight: 800 }}
                    >
                      {csvImporting ? 'Importing...' : `Import ${csvValidRowCount} Valid Row${csvValidRowCount === 1 ? '' : 's'}`}
                    </button>
                  </div>

                  <div style={{ overflowX: 'auto', border: '1px solid rgba(222, 232, 225, 0.1)', borderRadius: '12px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1180px', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ color: '#94a3b8', textAlign: 'left', background: 'rgba(255, 255, 255, 0.04)' }}>
                          <th style={{ padding: '10px' }}>Row</th>
                          <th style={{ padding: '10px' }}>Vehicle</th>
                          <th style={{ padding: '10px' }}>Plate</th>
                          <th style={{ padding: '10px' }}>Type</th>
                          <th style={{ padding: '10px' }}>Mileage</th>
                          <th style={{ padding: '10px' }}>Battery</th>
                          <th style={{ padding: '10px' }}>Age</th>
                          <th style={{ padding: '10px' }}>Last Service</th>
                          <th style={{ padding: '10px' }}>Insurance</th>
                          <th style={{ padding: '10px' }}>PSV</th>
                          <th style={{ padding: '10px' }}>Inspection</th>
                          <th style={{ padding: '10px' }}>Driver Phone</th>
                          <th style={{ padding: '10px' }}>Status</th>
                          <th style={{ padding: '10px' }}>Errors</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreviewRows.slice(0, 50).map((row) => (
                          <tr key={row.rowNumber} style={{ borderTop: '1px solid rgba(222, 232, 225, 0.08)' }}>
                            <td style={{ padding: '10px', color: '#94a3b8' }}>{row.rowNumber}</td>
                            <td style={{ padding: '10px', color: '#e2e8f0', fontWeight: 700 }}>{row.data.vehicle_name || 'Missing'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.plate_number || 'Missing'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.vehicle_type || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.mileage || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.battery_age || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.vehicle_age || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.last_service_date || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.insurance_expiry || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.psv_expiry || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.inspection_expiry || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.driver_phone || 'N/A'}</td>
                            <td style={{ padding: '10px', color: '#cbd5e1' }}>{row.data.status || 'active'}</td>
                            <td style={{ padding: '10px', color: row.errors.length ? '#fecaca' : '#a7f3d0', maxWidth: '320px', whiteSpace: 'pre-line' }}>
                              {row.errors.length ? row.errors.join('\n') : 'Ready'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {csvPreviewRows.length > 50 && (
                    <div style={{ color: '#94a3b8', fontSize: '12px', marginTop: '10px' }}>
                      Showing first 50 rows for preview. All valid rows will be imported.
                    </div>
                  )}
                </div>
              )}
            </div>

            {safeVehicles.length === 0 ? (
              <div style={{ ...dashboardSectionCardStyle, padding: '32px', textAlign: 'center', color: '#64748b' }}>
                No vehicles found for this fleet.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '18px' }}>
                {safeVehicles.map(vehicle => (
                (() => {
                  const risk = getVehicleRisk(vehicle);
                  const partSwap = detectPartSwap(vehicle);
                  const prediction = vehiclePredictions[vehicle.id];

                  return (
                <div
                  key={vehicle.id}
                  onClick={() => setSelectedVehicle(selectedVehicle?.id === vehicle.id ? null : vehicle)}
                  style={{
                    ...dashboardSectionCardStyle,
                    border: selectedVehicle?.id === vehicle.id ? '2px solid #9af044' : '1px solid rgba(222, 232, 225, 0.14)',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#9af044';
                    e.currentTarget.style.transform = 'translateY(-4px)';
                  }}
                  onMouseLeave={(e) => {
                    if (selectedVehicle?.id !== vehicle.id) {
                      e.currentTarget.style.borderColor = '#334155';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '12px' }}>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#e2e8f0' }}>{vehicle.make} {vehicle.model}</div>
                      <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '4px' }}>{vehicle.registration}</div>
                    </div>
                    <div style={{ padding: '4px 8px', background: vehicle.status === 'active' ? '#10b98122' : '#f59e0b22', color: vehicle.status === 'active' ? '#10b981' : '#f59e0b', borderRadius: '4px', fontSize: '11px', fontWeight: '600', textTransform: 'capitalize' }}>
                      {vehicle.status}
                    </div>
                  </div>

                  <div style={{ ...dashboardInnerCardStyle, padding: '12px', marginBottom: '12px', borderLeft: `4px solid ${getRiskColor(risk.level)}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>Breakdown Risk</span>
                      <span style={{ padding: '3px 8px', background: getRiskBackground(risk.level), color: getRiskColor(risk.level), borderRadius: '4px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' }}>{risk.level}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ color: getRiskColor(risk.level), fontWeight: 800, fontSize: '24px' }}>{risk.score}</div>
                      <div style={{ flex: 1, background: '#1e293b', height: '8px', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ background: getRiskColor(risk.level), height: '100%', width: `${risk.score}%` }} />
                      </div>
                    </div>
                  </div>

                  <div style={{ ...dashboardInnerCardStyle, padding: '12px', marginBottom: '12px', borderLeft: `4px solid ${getFraudColor(partSwap.fraudStatus)}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>Part Swap Check</span>
                      <span style={{ padding: '3px 8px', background: getFraudBackground(partSwap.fraudStatus), color: getFraudColor(partSwap.fraudStatus), borderRadius: '4px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' }}>{partSwap.fraudStatus}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ color: getFraudColor(partSwap.fraudStatus), fontWeight: 800, fontSize: '24px' }}>{partSwap.fraudScore}</div>
                      <div style={{ flex: 1, background: '#1e293b', height: '8px', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ background: getFraudColor(partSwap.fraudStatus), height: '100%', width: `${partSwap.fraudScore}%` }} />
                      </div>
                    </div>
                  </div>

                  {shouldShowWhatsAppAlertButton(risk, partSwap) && (
                    <button
                      type="button"
                      onClick={(event) => triggerWhatsAppAlert(event, vehicle, risk, partSwap)}
                      disabled={Boolean(sendingAlertIds[vehicle.id])}
                      style={{ width: '100%', marginBottom: '12px', padding: '10px 12px', background: sendingAlertIds[vehicle.id] ? '#334155' : '#10b981', color: sendingAlertIds[vehicle.id] ? '#cbd5e1' : '#062c22', border: 'none', borderRadius: '6px', cursor: sendingAlertIds[vehicle.id] ? 'not-allowed' : 'pointer', fontWeight: 800, fontSize: '13px' }}
                    >
                      {sendingAlertIds[vehicle.id] ? 'Sending WhatsApp Alert...' : 'Send WhatsApp Alert'}
                    </button>
                  )}

                  <div style={{ ...dashboardInnerCardStyle, padding: '12px', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>Health Score</span>
                      <span style={{ fontSize: '14px', fontWeight: '600', color: getHealthColor(vehicle.health_score) }}>{vehicle.health_score}%</span>
                    </div>
                    <div style={{ background: '#1e293b', height: '8px', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ background: getHealthColor(vehicle.health_score), height: '100%', width: `${vehicle.health_score}%` }} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px', marginBottom: '12px' }}>
                    <div style={{ ...dashboardInnerCardStyle, padding: '8px', borderRadius: '10px', textAlign: 'center' }}>
                      <div style={{ color: '#94a3b8', marginBottom: '2px' }}>Mileage</div>
                      <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{(vehicle.mileage / 1000).toFixed(1)}k km</div>
                    </div>
                    <div style={{ ...dashboardInnerCardStyle, padding: '8px', borderRadius: '10px', textAlign: 'center' }}>
                      <div style={{ color: '#94a3b8', marginBottom: '2px' }}>Alerts</div>
                      <div style={{ color: vehicle.alerts_count > 0 ? '#ef4444' : '#10b981', fontWeight: '600' }}>{vehicle.alerts_count}</div>
                    </div>
                  </div>

                  {selectedVehicle?.id === vehicle.id && (
                    <div style={{ borderTop: '1px solid #334155', paddingTop: '12px', marginTop: '12px', fontSize: '12px', color: '#94a3b8' }}>
                      <div>Agency: {vehicle.agency}</div>
                      <div>Last Service: {formatDate(vehicle.last_service)}</div>
                      <div>Brakes: {vehicle.brake_condition} • Tires: {vehicle.tire_condition} • Battery: {vehicle.battery_age === null ? 'N/A' : `${vehicle.battery_age} mo`}</div>
                      <div>Vehicle Age: {vehicle.vehicle_age === null ? 'N/A' : `${vehicle.vehicle_age} yrs`}</div>
                      <div>Complaint: {vehicle.driver_complaint}</div>
                      <div style={{ marginTop: '8px', color: '#cbd5e1' }}>Risk reasons: {risk.reasons.join('; ')}</div>
                      <div style={{ marginTop: '4px', color: '#cbd5e1' }}>Action: {risk.recommendedAction}</div>
                      <div style={{ marginTop: '8px', color: getFraudColor(partSwap.fraudStatus) }}>Part swap status: {partSwap.label} ({partSwap.fraudStatus}, score {partSwap.fraudScore})</div>
                      <div style={{ marginTop: '4px', color: '#cbd5e1' }}>Part swap reasons: {partSwap.reasons.join('; ')}</div>
                      <button type="button" style={{ marginTop: '12px', padding: '8px 12px', background: 'rgba(255, 255, 255, 0.045)', color: '#eef4f0', border: '1px solid rgba(222, 232, 225, 0.14)', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 800, width: '100%' }} onClick={(event) => {
                        event.stopPropagation();
                        window.location.href = getVehicleDetailsHref(vehicle);
                      }}>
                        Open Vehicle Details
                      </button>
                      <button type="button" style={{ marginTop: '12px', padding: '8px 12px', background: 'linear-gradient(135deg, #9af044, #72c527)', color: '#071006', border: 'none', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 800, width: '100%' }} onClick={(event) => showVehiclePrediction(event, vehicle)}>
                        View Predictions
                      </button>

                      {prediction && (
                        <div style={{ ...dashboardInnerCardStyle, marginTop: '12px', padding: '12px', border: `1px solid ${getRiskColor(prediction.level)}` }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                            <div style={{ color: '#e2e8f0', fontWeight: 700 }}>Maintenance Risk Prediction</div>
                            <span style={{ padding: '3px 8px', background: getRiskBackground(prediction.level), color: getRiskColor(prediction.level), borderRadius: '4px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' }}>{prediction.level}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                            <div style={{ color: getRiskColor(prediction.level), fontWeight: 800, fontSize: '24px' }}>{prediction.score}</div>
                            <div style={{ flex: 1, background: '#1e293b', height: '8px', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{ background: getRiskColor(prediction.level), height: '100%', width: `${clampNumber(prediction.score)}%` }} />
                            </div>
                          </div>
                          <div style={{ color: '#94a3b8', marginBottom: '6px' }}>Reasons</div>
                          <ul style={{ margin: '0 0 8px 16px', padding: 0, color: '#cbd5e1' }}>
                            {prediction.reasons.map((reason, index) => (
                              <li key={`${reason}-${index}`} style={{ marginBottom: '4px' }}>{reason}</li>
                            ))}
                          </ul>
                          <div style={{ color: '#94a3b8', marginBottom: '4px' }}>Recommended action</div>
                          <div style={{ color: '#e2e8f0' }}>{prediction.recommendedAction}</div>
                          <div style={{ color: '#64748b', fontSize: '11px', marginTop: '8px' }}>Generated {formatDate(prediction.generatedAt)} for {prediction.plate}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                  );
                })()
                ))}
              </div>
            )}

            {safeVehicles.length > 0 && (
              <div style={{ ...dashboardSectionCardStyle, marginTop: '20px' }}>
                <h3 style={{ margin: '0 0 16px 0', fontSize: '16px', fontWeight: '600' }}>Maintenance Risk Table</h3>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1040px' }}>
                    <thead>
                      <tr style={{ color: '#94a3b8', fontSize: '12px', textAlign: 'left', borderBottom: '1px solid #334155' }}>
                        <th style={{ padding: '10px' }}>Vehicle</th>
                        <th style={{ padding: '10px' }}>Plate</th>
                        <th style={{ padding: '10px' }}>Risk Score</th>
                        <th style={{ padding: '10px' }}>Risk Level</th>
                        <th style={{ padding: '10px' }}>Part Swap</th>
                        <th style={{ padding: '10px' }}>Reasons</th>
                        <th style={{ padding: '10px' }}>Recommended Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {safeVehicles.map((vehicle) => {
                        const risk = getVehicleRisk(vehicle);
                        const partSwap = detectPartSwap(vehicle);

                        return (
                          <tr key={vehicle.id} style={{ borderBottom: '1px solid #334155' }}>
                            <td style={{ padding: '12px 10px', color: '#e2e8f0', fontWeight: 700 }}>{vehicle.make} {vehicle.model}</td>
                            <td style={{ padding: '12px 10px', color: '#cbd5e1', fontSize: '13px' }}>{vehicle.registration}</td>
                            <td style={{ padding: '12px 10px', color: getRiskColor(risk.level), fontWeight: 800 }}>{risk.score}</td>
                            <td style={{ padding: '12px 10px' }}>
                              <span style={{ display: 'inline-block', padding: '5px 9px', borderRadius: '6px', background: getRiskBackground(risk.level), color: getRiskColor(risk.level), fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>
                                {risk.level}
                              </span>
                            </td>
                            <td style={{ padding: '12px 10px' }}>
                              <span style={{ display: 'inline-block', padding: '5px 9px', borderRadius: '6px', background: getFraudBackground(partSwap.fraudStatus), color: getFraudColor(partSwap.fraudStatus), fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>
                                {partSwap.fraudStatus} {partSwap.fraudScore}
                              </span>
                            </td>
                            <td style={{ padding: '12px 10px', color: '#cbd5e1', fontSize: '12px', maxWidth: '260px' }}>{risk.reasons.join('; ')}</td>
                            <td style={{ padding: '12px 10px', color: '#cbd5e1', fontSize: '12px', maxWidth: '280px' }}>{risk.recommendedAction}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ALERTS TAB */}
        {activeTab === 'alerts' && (
          <div className={styles.alertCenter}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Alert Center</h2>
                <p>Prioritized maintenance, WhatsApp, and possible part swap signals from the current fleet data.</p>
              </div>
              <div className={styles.refreshPill}>
                <span className={styles.pulseDot} />
                {refreshing ? 'Refreshing alerts...' : `${filteredAlerts.length} visible`}
              </div>
            </div>

            <div className={styles.alertFilters}>
              {[
                ['all', 'All'],
                ['high', 'High Risk'],
                ['maintenance', 'Maintenance'],
                ['fraud', 'Fraud / Part Swap'],
                ['whatsapp', 'WhatsApp Alerts'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={`${styles.alertFilterButton} ${alertFilter === key ? styles.alertFilterButtonActive : ''}`}
                  type="button"
                  onClick={() => {
                    setAlertFilter(key);
                    setSelectedAlertId(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {refreshing && (
              <div className={styles.alertLoading}>Refreshing alert data without interrupting the current view...</div>
            )}

            <div className={styles.alertCenterGrid}>
              <section className={styles.alertTableShell}>
                {filteredAlerts.length === 0 ? (
                  <div className={styles.emptyState}>No alerts match this filter.</div>
                ) : (
                  <div className={styles.alertTableWrap}>
                    <table className={styles.alertTable}>
                      <thead>
                        <tr>
                          <th>Alert Type</th>
                          <th>Vehicle</th>
                          <th>Severity</th>
                          <th>Reason</th>
                          <th>Timestamp</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAlerts.map((alert) => {
                          const severityColor = getSeverityColor(alert.severity);
                          const isSelected = String(selectedAlert?.id) === String(alert.id);

                          return (
                            <tr
                              key={alert.id}
                              className={isSelected ? styles.alertRowActive : ''}
                              onClick={() => setSelectedAlertId(alert.id)}
                            >
                              <td>
                                <span className={styles.alertType}>
                                  {alert.category === 'whatsapp' ? <WhatsAppMark label={alert.component} /> : alert.component}
                                </span>
                              </td>
                              <td>
                                <strong>{alert.vehiclePlate}</strong>
                                <span>{alert.vehicleLabel}</span>
                              </td>
                              <td>
                                <span className={styles.severityBadge} style={{ color: severityColor, background: `${severityColor}22` }}>
                                  {alert.severity}
                                </span>
                              </td>
                              <td>{alert.message}</td>
                              <td>{formatTimestamp(alert.created_at)}</td>
                              <td>
                                <span className={styles.statusBadge}>{alert.status}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <aside className={styles.alertDetailsPanel}>
                {selectedAlert ? (
                  <>
                    <div className={styles.alertDetailsHeader}>
                      <span className={styles.severityBadge} style={{ color: getSeverityColor(selectedAlert.severity), background: `${getSeverityColor(selectedAlert.severity)}22` }}>
                        {selectedAlert.severity}
                      </span>
                      <span className={styles.timestamp}>{formatTimestamp(selectedAlert.created_at)}</span>
                    </div>

                    <h3>{selectedAlert.vehicleLabel}</h3>
                    <p className={styles.alertDetailsReason}>{selectedAlert.message}</p>

                    <div className={styles.alertInsightGrid}>
                      <div>
                        <span>Vehicle affected</span>
                        <strong>{selectedAlert.vehiclePlate}</strong>
                      </div>
                      <div>
                        <span>Risk score</span>
                        <strong>{selectedAlert.risk ? `${selectedAlert.risk.score}/100` : 'N/A'}</strong>
                      </div>
                      <div>
                        <span>Status</span>
                        <strong>{selectedAlert.status}</strong>
                      </div>
                      <div>
                        <span>Category</span>
                        <strong>{selectedAlert.category}</strong>
                      </div>
                    </div>

                    <div className={styles.alertExplain}>
                      <h4>Why this color?</h4>
                      <p>
                        {selectedAlert.severity === 'high' || selectedAlert.severity === 'critical'
                          ? 'Red indicates a high-priority alert, critical risk, or urgent maintenance signal.'
                          : selectedAlert.severity === 'medium'
                            ? 'Yellow indicates a warning that should be reviewed before it escalates.'
                            : 'Green indicates low severity or resolved status.'}
                      </p>
                    </div>

                    <div className={styles.alertExplain}>
                      <h4>Recommended action</h4>
                      <p>{selectedAlert.recommendedAction}</p>
                    </div>

                    {selectedAlert.vehicle && (
                      <a className={styles.alertDetailsLink} href={getVehicleDetailsHref(selectedAlert.vehicle)}>
                        Open Vehicle Details
                      </a>
                    )}
                  </>
                ) : (
                  <div className={styles.emptyState}>Select an alert to inspect details.</div>
                )}
              </aside>
            </div>
          </div>
        )}
        </main>
      </div>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
