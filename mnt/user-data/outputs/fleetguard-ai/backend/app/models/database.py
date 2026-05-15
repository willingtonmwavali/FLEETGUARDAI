from datetime import datetime
from typing import Optional
from sqlalchemy import Boolean, Column, Integer, String, Float, DateTime, ForeignKey, JSON, Enum, Text
from sqlalchemy.orm import relationship, declarative_base
import enum

Base = declarative_base()


class VehicleStatus(str, enum.Enum):
    ACTIVE = "active"
    MAINTENANCE = "maintenance"
    RETIRED = "retired"
    RENTED = "rented"


class PredictionSeverity(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AlertStatus(str, enum.Enum):
    PENDING = "pending"
    SENT = "sent"
    ACKNOWLEDGED = "acknowledged"
    RESOLVED = "resolved"


class Agency(Base):
    __tablename__ = "agencies"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(20), nullable=False)
    location = Column(String(255))
    mpesa_number = Column(String(20))
    subscription_tier = Column(String(50), default="starter")  # starter, growth, enterprise
    subscription_expires = Column(DateTime)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    vehicles = relationship("Vehicle", back_populates="agency")
    users = relationship("User", back_populates="agency")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255))
    phone = Column(String(20))
    role = Column(String(50), default="user")  # admin, manager, user, mechanic
    agency_id = Column(Integer, ForeignKey("agencies.id"))
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    # Relationships
    agency = relationship("Agency", back_populates="users")


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(String(50), unique=True, nullable=False, index=True)
    make = Column(String(100), nullable=False)
    model = Column(String(100), nullable=False)
    year = Column(Integer)
    vin = Column(String(17), unique=True)
    obd_device_id = Column(String(100), unique=True)
    
    # Status and metrics
    status = Column(Enum(VehicleStatus), default=VehicleStatus.ACTIVE)
    current_mileage = Column(Integer, default=0)
    health_score = Column(Float, default=100.0)  # 0-100 score
    last_service_date = Column(DateTime)
    next_service_due = Column(DateTime)
    
    # Agency relationship
    agency_id = Column(Integer, ForeignKey("agencies.id"), nullable=False)
    
    # Metadata
    metadata = Column(JSON)  # Store additional specs
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    agency = relationship("Agency", back_populates="vehicles")
    sensor_data = relationship("SensorData", back_populates="vehicle")
    predictions = relationship("Prediction", back_populates="vehicle")
    maintenance_records = relationship("MaintenanceRecord", back_populates="vehicle")


class SensorData(Base):
    __tablename__ = "sensor_data"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False, index=True)
    
    # OBD-II Data
    engine_rpm = Column(Float)
    vehicle_speed = Column(Float)
    throttle_position = Column(Float)
    engine_coolant_temp = Column(Float)
    engine_load = Column(Float)
    fuel_level = Column(Float)
    
    # GPS Data
    latitude = Column(Float)
    longitude = Column(Float)
    altitude = Column(Float)
    
    # Diagnostic codes
    dtc_codes = Column(JSON)  # Diagnostic Trouble Codes
    
    # Component serials (for part-swap detection)
    ecu_serial = Column(String(100))
    engine_serial = Column(String(100))
    transmission_serial = Column(String(100))
    
    # Battery and electrical
    battery_voltage = Column(Float)
    
    # Metadata
    raw_data = Column(JSON)  # Store raw OBD response
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)

    # Relationships
    vehicle = relationship("Vehicle", back_populates="sensor_data")


class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False, index=True)
    
    # Prediction details
    component = Column(String(100), nullable=False)  # brake_pads, oil, tires, etc.
    failure_probability = Column(Float, nullable=False)  # 0.0 to 1.0
    predicted_failure_date = Column(DateTime)
    days_until_failure = Column(Integer)
    severity = Column(Enum(PredictionSeverity), nullable=False)
    
    # Recommendations
    recommended_action = Column(Text)
    estimated_cost = Column(Float)  # in KES
    
    # ML model info
    model_version = Column(String(50))
    confidence_score = Column(Float)
    
    # Status
    is_active = Column(Boolean, default=True)
    acknowledged_at = Column(DateTime)
    resolved_at = Column(DateTime)
    
    created_at = Column(DateTime, default=datetime.utcnow, index=True)

    # Relationships
    vehicle = relationship("Vehicle", back_populates="predictions")
    alerts = relationship("Alert", back_populates="prediction")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    prediction_id = Column(Integer, ForeignKey("predictions.id"), nullable=False)
    
    # Alert details
    alert_type = Column(String(50))  # whatsapp, sms, email, dashboard
    recipient = Column(String(255))  # phone/email
    message = Column(Text, nullable=False)
    status = Column(Enum(AlertStatus), default=AlertStatus.PENDING)
    
    # Delivery tracking
    sent_at = Column(DateTime)
    delivered_at = Column(DateTime)
    read_at = Column(DateTime)
    
    # Response tracking
    response = Column(Text)
    response_at = Column(DateTime)
    
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    prediction = relationship("Prediction", back_populates="alerts")


class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False, index=True)
    
    # Service details
    service_type = Column(String(100), nullable=False)  # routine, repair, inspection
    description = Column(Text)
    components_serviced = Column(JSON)  # List of components worked on
    
    # Cost tracking
    parts_cost = Column(Float, default=0.0)
    labor_cost = Column(Float, default=0.0)
    total_cost = Column(Float, default=0.0)
    
    # Service provider
    mechanic_name = Column(String(255))
    garage_name = Column(String(255))
    
    # Mileage at service
    mileage_at_service = Column(Integer)
    
    # Metadata
    notes = Column(Text)
    receipts = Column(JSON)  # URLs to receipt images
    
    service_date = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    vehicle = relationship("Vehicle", back_populates="maintenance_records")


class Part(Base):
    __tablename__ = "parts"

    id = Column(Integer, primary_key=True, index=True)
    
    # Part details
    name = Column(String(255), nullable=False, index=True)
    part_number = Column(String(100), unique=True, index=True)
    category = Column(String(100))  # engine, brakes, electrical, etc.
    description = Column(Text)
    
    # Compatibility
    compatible_makes = Column(JSON)  # ["Toyota", "Nissan"]
    compatible_models = Column(JSON)  # ["Land Cruiser", "Prado"]
    
    # Pricing
    price = Column(Float, nullable=False)
    currency = Column(String(3), default="KES")
    
    # Inventory
    quantity_available = Column(Integer, default=0)
    reorder_level = Column(Integer, default=5)
    
    # Supplier
    supplier_id = Column(Integer, ForeignKey("suppliers.id"))
    
    # Quality verification
    is_verified = Column(Boolean, default=False)
    is_genuine = Column(Boolean, default=True)
    
    # Metadata
    images = Column(JSON)  # URLs to part images
    specifications = Column(JSON)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    supplier = relationship("Supplier", back_populates="parts")
    orders = relationship("PartOrder", back_populates="part")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    
    # Business details
    business_name = Column(String(255), nullable=False)
    contact_person = Column(String(255))
    email = Column(String(255), unique=True, nullable=False)
    phone = Column(String(20), nullable=False)
    
    # Location
    physical_address = Column(Text)
    city = Column(String(100))
    country = Column(String(100), default="Kenya")
    
    # Payment details
    mpesa_number = Column(String(20))
    bank_account = Column(String(100))
    
    # Verification
    is_verified = Column(Boolean, default=False)
    verification_date = Column(DateTime)
    
    # Rating
    rating = Column(Float, default=0.0)  # 0-5 stars
    total_orders = Column(Integer, default=0)
    
    # Status
    is_active = Column(Boolean, default=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    parts = relationship("Part", back_populates="supplier")


class PartOrder(Base):
    __tablename__ = "part_orders"

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String(50), unique=True, nullable=False, index=True)
    
    # Order details
    part_id = Column(Integer, ForeignKey("parts.id"), nullable=False)
    agency_id = Column(Integer, ForeignKey("agencies.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    
    # Pricing
    unit_price = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    commission = Column(Float, default=0.0)  # Platform commission (7%)
    
    # Payment
    payment_status = Column(String(50), default="pending")  # pending, paid, refunded
    payment_method = Column(String(50))  # mpesa, bank
    mpesa_receipt = Column(String(100))
    paid_at = Column(DateTime)
    
    # Delivery
    delivery_status = Column(String(50), default="pending")  # pending, shipped, delivered
    delivery_address = Column(Text)
    tracking_number = Column(String(100))
    estimated_delivery = Column(DateTime)
    delivered_at = Column(DateTime)
    
    # Metadata
    notes = Column(Text)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    part = relationship("Part", back_populates="orders")
