from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime, Boolean, ForeignKey, Enum, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from datetime import datetime
import enum
import os

Base = declarative_base()

class PredictionSeverity(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"

class VehicleStatus(str, enum.Enum):
    ACTIVE = "active"
    RENTED = "rented"
    MAINTENANCE = "maintenance"
    INACTIVE = "inactive"

class AlertStatus(str, enum.Enum):
    PENDING = "pending"
    SENT = "sent"
    FAILED = "failed"

class Agency(Base):
    __tablename__ = "agencies"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    email = Column(String, unique=True, index=True)
    phone = Column(String)
    location = Column(String, nullable=True)
    mpesa_number = Column(String, nullable=True)
    subscription_tier = Column(String, default="starter")
    subscription_expires = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    vehicles = relationship("Vehicle", back_populates="agency")
    users = relationship("User", back_populates="agency")

class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True)
    hashed_password = Column(String)
    full_name = Column(String)
    phone = Column(String, nullable=True)
    role = Column(String, default="user")
    agency_id = Column(Integer, ForeignKey("agencies.id"))
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    agency = relationship("Agency", back_populates="users")

class Vehicle(Base):
    __tablename__ = "vehicles"
    
    id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(String, unique=True, index=True)
    make = Column(String)
    model = Column(String)
    year = Column(Integer, nullable=True)
    vin = Column(String, nullable=True)
    vehicle_type = Column(String, nullable=True)
    obd_device_id = Column(String, nullable=True)
    status = Column(Enum(VehicleStatus), default=VehicleStatus.ACTIVE)
    current_mileage = Column(Integer, default=0)
    health_score = Column(Float, default=100.0)
    last_service_date = Column(DateTime, nullable=True)
    agency_id = Column(Integer, ForeignKey("agencies.id"))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    agency = relationship("Agency", back_populates="vehicles")
    predictions = relationship("Prediction", back_populates="vehicle")
    sensor_data = relationship("SensorData", back_populates="vehicle")
    maintenance_records = relationship("MaintenanceRecord", back_populates="vehicle")

class Prediction(Base):
    __tablename__ = "predictions"
    
    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"))
    component = Column(String)
    failure_probability = Column(Float)
    predicted_failure_date = Column(DateTime, nullable=True)
    days_until_failure = Column(Integer, nullable=True)
    severity = Column(Enum(PredictionSeverity))
    recommended_action = Column(Text, nullable=True)
    estimated_cost = Column(Float, nullable=True)
    model_version = Column(String, nullable=True)
    confidence_score = Column(Float, nullable=True)
    is_active = Column(Boolean, default=True)
    acknowledged_at = Column(DateTime, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    vehicle = relationship("Vehicle", back_populates="predictions")

class SensorData(Base):
    __tablename__ = "sensor_data"
    
    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"))
    engine_rpm = Column(Float, nullable=True)
    vehicle_speed = Column(Float, nullable=True)
    throttle_position = Column(Float, nullable=True)
    engine_coolant_temp = Column(Float, nullable=True)
    engine_load = Column(Float, nullable=True)
    fuel_level = Column(Float, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    battery_voltage = Column(Float, nullable=True)
    dtc_codes = Column(Text, nullable=True)
    ecu_serial = Column(String, nullable=True)
    engine_serial = Column(String, nullable=True)
    transmission_serial = Column(String, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    
    vehicle = relationship("Vehicle", back_populates="sensor_data")

class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"
    
    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"))
    service_type = Column(String)
    description = Column(Text, nullable=True)
    components_serviced = Column(Text, nullable=True)
    parts_cost = Column(Float, default=0.0)
    labor_cost = Column(Float, default=0.0)
    total_cost = Column(Float, default=0.0)
    mechanic_name = Column(String, nullable=True)
    garage_name = Column(String, nullable=True)
    mileage_at_service = Column(Integer, nullable=True)
    service_date = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    vehicle = relationship("Vehicle", back_populates="maintenance_records")

class Supplier(Base):
    __tablename__ = "suppliers"
    
    id = Column(Integer, primary_key=True, index=True)
    business_name = Column(String, index=True)
    contact_person = Column(String, nullable=True)
    email = Column(String, unique=True)
    phone = Column(String)
    physical_address = Column(String, nullable=True)
    city = Column(String, nullable=True)
    mpesa_number = Column(String, nullable=True)
    is_verified = Column(Boolean, default=False)
    rating = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.utcnow)

class Part(Base):
    __tablename__ = "parts"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    part_number = Column(String, unique=True, index=True)
    category = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    price = Column(Float)
    quantity_available = Column(Integer, default=0)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"))
    compatible_makes = Column(Text, nullable=True)
    compatible_models = Column(Text, nullable=True)
    is_verified = Column(Boolean, default=False)
    is_genuine = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class PartOrder(Base):
    __tablename__ = "part_orders"
    
    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String, unique=True, index=True)
    part_id = Column(Integer, ForeignKey("parts.id"))
    agency_id = Column(Integer, ForeignKey("agencies.id"))
    quantity = Column(Integer)
    unit_price = Column(Float)
    total_amount = Column(Float)
    commission = Column(Float, default=0.0)
    delivery_address = Column(Text)
    payment_status = Column(String, default="pending")
    delivery_status = Column(String, default="pending")
    mpesa_receipt = Column(String, nullable=True)
    paid_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Alert(Base):
    __tablename__ = "alerts"
    
    id = Column(Integer, primary_key=True, index=True)
    prediction_id = Column(Integer, ForeignKey("predictions.id"))
    alert_type = Column(String)
    recipient = Column(String)
    message = Column(Text)
    status = Column(Enum(AlertStatus), default=AlertStatus.PENDING)
    sent_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
