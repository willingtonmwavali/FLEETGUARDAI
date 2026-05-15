from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


# Vehicle Schemas
class VehicleBase(BaseModel):
    registration_number: str
    make: str
    model: str
    year: Optional[int] = None
    vin: Optional[str] = None
    vehicle_type: Optional[str] = None
    obd_device_id: Optional[str] = None


class VehicleCreate(VehicleBase):
    agency_id: int


class VehicleUpdate(BaseModel):
    status: Optional[str] = None
    current_mileage: Optional[int] = None
    health_score: Optional[float] = None
    vehicle_type: Optional[str] = None
    last_service_date: Optional[datetime] = None


class VehicleResponse(VehicleBase):
    id: int
    status: str
    current_mileage: int
    health_score: float
    vehicle_type: Optional[str] = None
    agency_id: int
    created_at: datetime
    
    class Config:
        from_attributes = True


class VehicleWithPredictions(VehicleResponse):
    predictions: List['PredictionResponse'] = []


# Sensor Data Schemas
class SensorDataCreate(BaseModel):
    vehicle_id: int
    engine_rpm: Optional[float] = None
    vehicle_speed: Optional[float] = None
    throttle_position: Optional[float] = None
    engine_coolant_temp: Optional[float] = None
    engine_load: Optional[float] = None
    fuel_level: Optional[float] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    battery_voltage: Optional[float] = None
    dtc_codes: Optional[str] = None
    ecu_serial: Optional[str] = None
    engine_serial: Optional[str] = None
    transmission_serial: Optional[str] = None


class SensorDataResponse(BaseModel):
    id: int
    vehicle_id: int
    engine_rpm: Optional[float]
    vehicle_speed: Optional[float]
    fuel_level: Optional[float]
    latitude: Optional[float]
    longitude: Optional[float]
    timestamp: datetime
    
    class Config:
        from_attributes = True


# Prediction Schemas
class PredictionResponse(BaseModel):
    id: int
    vehicle_id: int
    component: str
    failure_probability: float
    predicted_failure_date: Optional[datetime]
    days_until_failure: Optional[int]
    severity: str
    recommended_action: Optional[str]
    estimated_cost: Optional[float]
    confidence_score: Optional[float]
    is_active: bool
    created_at: datetime
    
    class Config:
        from_attributes = True


# Agency Schemas
class AgencyCreate(BaseModel):
    name: str
    email: str
    phone: str
    location: Optional[str] = None
    mpesa_number: Optional[str] = None


class AgencyResponse(BaseModel):
    id: int
    name: str
    email: str
    phone: str
    location: Optional[str]
    subscription_tier: str
    subscription_expires: Optional[datetime]
    is_active: bool
    created_at: datetime
    
    class Config:
        from_attributes = True


class AgencyWithVehicles(AgencyResponse):
    vehicles: List[VehicleResponse] = []


# User Schemas
class UserCreate(BaseModel):
    email: str
    password: str
    full_name: str
    phone: Optional[str] = None
    role: str = "user"
    agency_id: int


class UserLogin(BaseModel):
    email: str
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: Optional[str]
    phone: Optional[str]
    role: str
    agency_id: int
    is_active: bool
    
    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str


# Part Schemas
class PartCreate(BaseModel):
    name: str
    part_number: str
    category: Optional[str] = None
    description: Optional[str] = None
    price: float
    quantity_available: int = 0
    supplier_id: int
    compatible_makes: Optional[List[str]] = None
    compatible_models: Optional[List[str]] = None


class PartResponse(BaseModel):
    id: int
    name: str
    part_number: str
    category: Optional[str]
    price: float
    quantity_available: int
    is_verified: bool
    created_at: datetime
    
    class Config:
        from_attributes = True


# Order Schemas
class PartOrderCreate(BaseModel):
    part_id: int
    agency_id: int
    quantity: int
    delivery_address: str


class PartOrderResponse(BaseModel):
    id: int
    order_number: str
    part_id: int
    agency_id: int
    quantity: int
    total_amount: float
    payment_status: str
    delivery_status: str
    created_at: datetime
    
    class Config:
        from_attributes = True


# M-Pesa Schemas
class MPesaSTKPushRequest(BaseModel):
    phone_number: str
    amount: float
    account_reference: str
    transaction_desc: str


class MPesaCallbackResponse(BaseModel):
    MerchantRequestID: str
    CheckoutRequestID: str
    ResultCode: int
    ResultDesc: str


# Dashboard Schemas
class FleetHealthSummary(BaseModel):
    total_vehicles: int
    active_vehicles: int
    vehicles_in_maintenance: int
    average_health_score: float
    critical_predictions: int
    high_priority_predictions: int
    upcoming_maintenance: int


class VehicleHealthDetail(BaseModel):
    vehicle: VehicleResponse
    latest_sensor_data: Optional[SensorDataResponse]
    active_predictions: List[PredictionResponse]
    health_trend: List[float]  # Last 7 days health scores


# Alert Schemas
class AlertCreate(BaseModel):
    prediction_id: int
    alert_type: str
    recipient: str
    message: str


class AlertResponse(BaseModel):
    id: int
    prediction_id: int
    alert_type: str
    status: str
    sent_at: Optional[datetime]
    created_at: datetime
    
    class Config:
        from_attributes = True


# Maintenance Record Schemas
class MaintenanceRecordCreate(BaseModel):
    vehicle_id: int
    service_type: str
    description: Optional[str] = None
    components_serviced: Optional[List[str]] = None
    parts_cost: float = 0.0
    labor_cost: float = 0.0
    mechanic_name: Optional[str] = None
    garage_name: Optional[str] = None
    mileage_at_service: Optional[int] = None
    service_date: datetime


class MaintenanceRecordResponse(BaseModel):
    id: int
    vehicle_id: int
    service_type: str
    description: Optional[str]
    total_cost: float
    service_date: datetime
    created_at: datetime
    
    class Config:
        from_attributes = True
