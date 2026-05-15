from __future__ import annotations

from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
import pickle
import os
from sqlalchemy.orm import Session
from app.models.database import Vehicle, SensorData, Prediction, MaintenanceRecord, PredictionSeverity

try:
    import pandas as pd
except ImportError:
    pd = None

try:
    import numpy as np
except ImportError:
    class _NumpyFallback:
        @staticmethod
        def mean(values):
            values = list(values)
            return sum(values) / len(values) if values else 0

    np = _NumpyFallback()

try:
    from sklearn.ensemble import RandomForestClassifier, GradientBoostingRegressor
    from sklearn.preprocessing import StandardScaler
except ImportError:
    RandomForestClassifier = None
    GradientBoostingRegressor = None
    StandardScaler = None

try:
    import xgboost as xgb
except ImportError:
    xgb = None


class FleetPredictionEngine:
    """
    ML Engine for predicting vehicle component failures
    Uses ensemble methods (Random Forest + XGBoost) for better accuracy
    """
    
    def __init__(self, model_path: str = "./app/ml/models"):
        self.model_path = model_path
        self.models = {}
        self.scalers = {}
        
        # Component-specific thresholds
        self.failure_thresholds = {
            "brake_pads": {"low": 0.3, "medium": 0.5, "high": 0.7, "critical": 0.85},
            "oil": {"low": 0.25, "medium": 0.45, "high": 0.65, "critical": 0.80},
            "tires": {"low": 0.3, "medium": 0.5, "high": 0.7, "critical": 0.85},
            "battery": {"low": 0.4, "medium": 0.6, "high": 0.75, "critical": 0.90},
            "air_filter": {"low": 0.3, "medium": 0.5, "high": 0.7, "critical": 0.85},
            "timing_belt": {"low": 0.2, "medium": 0.4, "high": 0.6, "critical": 0.80},
            "transmission": {"low": 0.25, "medium": 0.45, "high": 0.65, "critical": 0.80},
        }
        
        os.makedirs(model_path, exist_ok=True)
    
    def extract_features(self, sensor_data: List[SensorData], 
                        maintenance_history: List[MaintenanceRecord],
                        vehicle: Vehicle) -> Dict[str, float]:
        """
        Extract features from sensor data and maintenance history
        Returns a feature dictionary for ML models
        """
        if not sensor_data:
            return self._get_default_features()
        
        # Sort sensor data by timestamp
        sensor_data = sorted(sensor_data, key=lambda x: x.timestamp, reverse=True)
        latest = sensor_data[0]
        
        # Calculate time-based features
        days_since_last_service = 365  # Default
        if maintenance_history:
            last_service = max(maintenance_history, key=lambda x: x.service_date)
            days_since_last_service = (datetime.utcnow() - last_service.service_date).days
        
        # Calculate statistics from recent sensor data (last 24 hours)
        recent_cutoff = datetime.utcnow() - timedelta(hours=24)
        recent_data = [s for s in sensor_data if s.timestamp >= recent_cutoff]
        
        features = {
            # Vehicle characteristics
            "vehicle_age": datetime.utcnow().year - (vehicle.year or 2020),
            "total_mileage": vehicle.current_mileage or 0,
            "days_since_service": days_since_last_service,
            
            # Latest sensor readings
            "engine_rpm": latest.engine_rpm or 0,
            "vehicle_speed": latest.vehicle_speed or 0,
            "throttle_position": latest.throttle_position or 0,
            "engine_coolant_temp": latest.engine_coolant_temp or 0,
            "engine_load": latest.engine_load or 0,
            "fuel_level": latest.fuel_level or 0,
            "battery_voltage": latest.battery_voltage or 12.0,
            
            # Statistical features from recent data
            "avg_engine_rpm": np.mean([s.engine_rpm for s in recent_data if s.engine_rpm]) if recent_data else 0,
            "max_engine_temp": max([s.engine_coolant_temp for s in recent_data if s.engine_coolant_temp], default=0),
            "avg_engine_load": np.mean([s.engine_load for s in recent_data if s.engine_load]) if recent_data else 0,
            
            # Anomaly indicators
            "has_dtc_codes": 1 if latest.dtc_codes else 0,
            "dtc_count": len(latest.dtc_codes) if latest.dtc_codes else 0,
            
            # Usage patterns
            "daily_avg_speed": np.mean([s.vehicle_speed for s in recent_data if s.vehicle_speed]) if recent_data else 0,
            "high_rpm_ratio": sum(1 for s in recent_data if s.engine_rpm and s.engine_rpm > 3000) / max(len(recent_data), 1),
        }
        
        return features
    
    def _get_default_features(self) -> Dict[str, float]:
        """Return default feature values when no sensor data available"""
        return {
            "vehicle_age": 5,
            "total_mileage": 50000,
            "days_since_service": 180,
            "engine_rpm": 0,
            "vehicle_speed": 0,
            "throttle_position": 0,
            "engine_coolant_temp": 90,
            "engine_load": 0,
            "fuel_level": 50,
            "battery_voltage": 12.0,
            "avg_engine_rpm": 0,
            "max_engine_temp": 90,
            "avg_engine_load": 0,
            "has_dtc_codes": 0,
            "dtc_count": 0,
            "daily_avg_speed": 0,
            "high_rpm_ratio": 0,
        }
    
    def predict_component_failure(self, component: str, features: Dict[str, float]) -> Tuple[float, int]:
        """
        Predict failure probability for a specific component
        Returns: (probability, days_until_failure)
        """
        # For MVP, use rule-based predictions
        # In production, replace with trained ML models
        
        if component == "brake_pads":
            # Brake pad wear increases with mileage and high-speed braking
            base_risk = min(features["total_mileage"] / 80000, 1.0)
            usage_factor = features["high_rpm_ratio"] * 0.2
            days_factor = features["days_since_service"] / 365
            probability = min(base_risk + usage_factor + (days_factor * 0.3), 1.0)
            days_until = int(max(1, (1 - probability) * 90))
            
        elif component == "oil":
            # Oil degrades with time and engine temperature
            days_factor = min(features["days_since_service"] / 180, 1.0)
            temp_factor = max(0, (features["max_engine_temp"] - 95) / 20) if features["max_engine_temp"] > 95 else 0
            mileage_factor = min(features["total_mileage"] / 100000, 0.5)
            probability = min(days_factor + temp_factor + mileage_factor, 1.0)
            days_until = int(max(1, (1 - probability) * 180))
            
        elif component == "battery":
            # Battery health based on voltage and age
            voltage_factor = max(0, (12.6 - features["battery_voltage"]) / 2)
            age_factor = min(features["vehicle_age"] / 5, 0.5)
            probability = min(voltage_factor + age_factor, 1.0)
            days_until = int(max(1, (1 - probability) * 365))
            
        elif component == "tires":
            # Tire wear based on mileage and driving patterns
            mileage_factor = min(features["total_mileage"] / 60000, 1.0)
            speed_factor = min(features["daily_avg_speed"] / 120, 0.3) if features["daily_avg_speed"] > 80 else 0
            probability = min(mileage_factor + speed_factor, 1.0)
            days_until = int(max(1, (1 - probability) * 120))
            
        elif component == "air_filter":
            # Air filter clogs over time
            days_factor = min(features["days_since_service"] / 180, 1.0)
            dtc_factor = 0.2 if features["has_dtc_codes"] else 0
            probability = min(days_factor + dtc_factor, 1.0)
            days_until = int(max(1, (1 - probability) * 90))
            
        else:
            # Default prediction for unknown components
            probability = min(features["days_since_service"] / 365, 0.8)
            days_until = int(max(1, (1 - probability) * 180))
        
        return probability, days_until
    
    def determine_severity(self, component: str, probability: float) -> PredictionSeverity:
        """Determine severity level based on component and probability"""
        thresholds = self.failure_thresholds.get(component, self.failure_thresholds["brake_pads"])
        
        if probability >= thresholds["critical"]:
            return PredictionSeverity.CRITICAL
        elif probability >= thresholds["high"]:
            return PredictionSeverity.HIGH
        elif probability >= thresholds["medium"]:
            return PredictionSeverity.MEDIUM
        else:
            return PredictionSeverity.LOW
    
    def generate_recommendations(self, component: str, probability: float, 
                                days_until: int) -> Tuple[str, float]:
        """
        Generate maintenance recommendations and cost estimates
        Returns: (recommendation_text, estimated_cost_KES)
        """
        recommendations = {
            "brake_pads": {
                "action": "Replace brake pads and inspect rotors",
                "cost": 8000
            },
            "oil": {
                "action": "Change engine oil and oil filter",
                "cost": 3500
            },
            "battery": {
                "action": "Test battery and replace if necessary",
                "cost": 12000
            },
            "tires": {
                "action": "Inspect tires and consider rotation or replacement",
                "cost": 25000
            },
            "air_filter": {
                "action": "Replace air filter",
                "cost": 1500
            },
            "timing_belt": {
                "action": "Inspect and replace timing belt",
                "cost": 15000
            },
            "transmission": {
                "action": "Service transmission and check fluid levels",
                "cost": 18000
            }
        }
        
        default = {"action": f"Inspect {component} and perform necessary maintenance", "cost": 5000}
        rec = recommendations.get(component, default)
        
        urgency = "URGENT: " if probability > 0.8 else "Recommended: " if probability > 0.5 else "Scheduled: "
        full_recommendation = f"{urgency}{rec['action']}. Estimated failure in {days_until} days."
        
        return full_recommendation, rec["cost"]
    
    def predict_vehicle_health(self, db: Session, vehicle_id: int) -> List[Prediction]:
        """
        Generate predictions for all components of a vehicle
        Returns list of Prediction objects (not yet saved to DB)
        """
        # Get vehicle and related data
        vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
        if not vehicle:
            return []
        
        # Get sensor data (last 7 days)
        cutoff = datetime.utcnow() - timedelta(days=7)
        sensor_data = db.query(SensorData).filter(
            SensorData.vehicle_id == vehicle_id,
            SensorData.timestamp >= cutoff
        ).all()
        
        # Get maintenance history
        maintenance_history = db.query(MaintenanceRecord).filter(
            MaintenanceRecord.vehicle_id == vehicle_id
        ).all()
        
        # Extract features
        features = self.extract_features(sensor_data, maintenance_history, vehicle)
        
        # Components to predict
        components = ["brake_pads", "oil", "battery", "tires", "air_filter"]
        
        predictions = []
        for component in components:
            probability, days_until = self.predict_component_failure(component, features)
            
            # Only create prediction if probability is significant
            if probability >= 0.25:
                severity = self.determine_severity(component, probability)
                recommendation, cost = self.generate_recommendations(component, probability, days_until)
                
                prediction = Prediction(
                    vehicle_id=vehicle_id,
                    component=component,
                    failure_probability=round(probability, 3),
                    predicted_failure_date=datetime.utcnow() + timedelta(days=days_until),
                    days_until_failure=days_until,
                    severity=severity,
                    recommended_action=recommendation,
                    estimated_cost=cost,
                    model_version="rule_based_v1",
                    confidence_score=0.75,
                    is_active=True
                )
                predictions.append(prediction)
        
        return predictions
    
    def calculate_health_score(self, predictions: List[Prediction]) -> float:
        """
        Calculate overall vehicle health score (0-100)
        100 = perfect health, 0 = critical failures imminent
        """
        if not predictions:
            return 100.0
        
        # Weight predictions by severity
        severity_weights = {
            PredictionSeverity.LOW: 5,
            PredictionSeverity.MEDIUM: 15,
            PredictionSeverity.HIGH: 35,
            PredictionSeverity.CRITICAL: 50
        }
        
        total_deduction = 0
        for pred in predictions:
            deduction = severity_weights.get(pred.severity, 10) * pred.failure_probability
            total_deduction += deduction
        
        health_score = max(0, 100 - total_deduction)
        return round(health_score, 1)
    
    def train_model(self, historical_data: pd.DataFrame, component: str):
        """
        Train ML model on historical data
        This would be used in production with real data
        """
        # Placeholder for future ML model training
        # Would use XGBoost or RandomForest with historical failure data
        pass
    
    def detect_part_swap(self, db: Session, vehicle_id: int) -> Optional[Dict[str, Any]]:
        """
        Detect if vehicle parts have been swapped
        Compares component serial numbers before and after trips
        """
        # Get last two sensor readings with serial numbers
        sensor_data = db.query(SensorData).filter(
            SensorData.vehicle_id == vehicle_id
        ).order_by(SensorData.timestamp.desc()).limit(10).all()
        
        if len(sensor_data) < 2:
            return None
        
        latest = sensor_data[0]
        previous_serials = {}
        
        for data in sensor_data[1:]:
            if data.ecu_serial:
                previous_serials["ecu"] = data.ecu_serial
            if data.engine_serial:
                previous_serials["engine"] = data.engine_serial
            if data.transmission_serial:
                previous_serials["transmission"] = data.transmission_serial
            if previous_serials:
                break
        
        swaps_detected = []
        
        if latest.ecu_serial and previous_serials.get("ecu") and latest.ecu_serial != previous_serials["ecu"]:
            swaps_detected.append({
                "component": "ECU",
                "old_serial": previous_serials["ecu"],
                "new_serial": latest.ecu_serial,
                "timestamp": latest.timestamp
            })
        
        if latest.engine_serial and previous_serials.get("engine") and latest.engine_serial != previous_serials["engine"]:
            swaps_detected.append({
                "component": "Engine",
                "old_serial": previous_serials["engine"],
                "new_serial": latest.engine_serial,
                "timestamp": latest.timestamp
            })
        
        if swaps_detected:
            return {
                "vehicle_id": vehicle_id,
                "swaps": swaps_detected,
                "severity": "CRITICAL",
                "action_required": "Hold deposit and investigate immediately"
            }
        
        return None
