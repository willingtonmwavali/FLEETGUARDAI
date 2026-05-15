"""
Input Validation Utilities for FleetGuard AI
Prevents invalid data, range violations, and injection attacks
"""

from pydantic import BaseModel, validator, Field
from typing import Optional
from datetime import datetime


class ValidatedSensorData(BaseModel):
    """
    Validated sensor data with range checks
    """
    vehicle_id: int = Field(..., gt=0, description="Must be positive integer")
    
    # Engine metrics with realistic ranges
    engine_rpm: Optional[float] = Field(None, ge=0, le=8000, description="RPM: 0-8000")
    vehicle_speed: Optional[float] = Field(None, ge=0, le=250, description="Speed: 0-250 km/h")
    throttle_position: Optional[float] = Field(None, ge=0, le=100, description="Throttle: 0-100%")
    engine_coolant_temp: Optional[float] = Field(None, ge=-20, le=150, description="Temp: -20 to 150°C")
    engine_load: Optional[float] = Field(None, ge=0, le=100, description="Load: 0-100%")
    fuel_level: Optional[float] = Field(None, ge=0, le=100, description="Fuel: 0-100%")
    
    # GPS coordinates (Kenya bounds)
    latitude: Optional[float] = Field(None, ge=-5.0, le=5.5, description="Kenya latitude range")
    longitude: Optional[float] = Field(None, ge=33.0, le=42.0, description="Kenya longitude range")
    altitude: Optional[float] = Field(None, ge=-500, le=6000, description="Altitude in meters")
    
    # Battery voltage (normal car battery range)
    battery_voltage: Optional[float] = Field(None, ge=9.0, le=16.0, description="12V battery: 9-16V")
    
    # Serial numbers (alphanumeric only, max 50 chars)
    ecu_serial: Optional[str] = Field(None, max_length=50, pattern=r'^[A-Za-z0-9]+$')
    engine_serial: Optional[str] = Field(None, max_length=50, pattern=r'^[A-Za-z0-9]+$')
    transmission_serial: Optional[str] = Field(None, max_length=50, pattern=r'^[A-Za-z0-9]+$')
    
    @validator('engine_rpm')
    def validate_engine_rpm(cls, v):
        """Additional validation for engine RPM"""
        if v is not None and v > 7000:
            # Warning: Very high RPM (possible data error)
            pass  # Log warning but allow
        return v
    
    @validator('battery_voltage')
    def validate_battery_voltage(cls, v):
        """Validate battery voltage for anomalies"""
        if v is not None:
            if v < 11.0:
                # Battery critically low
                pass  # Flag for urgent attention
            elif v > 14.5:
                # Possible alternator issue
                pass  # Flag for check
        return v
    
    class Config:
        # Strict validation
        validate_assignment = True


class ValidatedVehicleCreate(BaseModel):
    """
    Validated vehicle creation with strict input checks
    """
    registration_number: str = Field(
        ..., 
        min_length=5, 
        max_length=20,
        pattern=r'^[A-Z0-9 ]+$',
        description="Uppercase alphanumeric only"
    )
    make: str = Field(..., min_length=2, max_length=50)
    model: str = Field(..., min_length=1, max_length=50)
    year: Optional[int] = Field(None, ge=1990, le=2030)
    vin: Optional[str] = Field(None, min_length=17, max_length=17)
    obd_device_id: Optional[str] = Field(None, max_length=50)
    agency_id: int = Field(..., gt=0)
    
    @validator('registration_number')
    def clean_registration(cls, v):
        """Clean and validate registration number"""
        # Remove extra spaces
        v = ' '.join(v.split())
        return v.upper()
    
    @validator('vin')
    def validate_vin(cls, v):
        """Validate VIN format (basic check)"""
        if v is not None:
            # VIN should not contain I, O, Q
            if any(char in v for char in 'IOQ'):
                raise ValueError("Invalid VIN: Cannot contain I, O, or Q")
        return v


class ValidatedPartOrder(BaseModel):
    """
    Validated parts order to prevent fraud
    """
    part_id: int = Field(..., gt=0)
    agency_id: int = Field(..., gt=0)
    quantity: int = Field(..., ge=1, le=100, description="Max 100 parts per order")
    delivery_address: str = Field(..., min_length=10, max_length=500)
    
    @validator('delivery_address')
    def validate_address(cls, v):
        """Basic address validation"""
        # Must contain at least some alpha characters
        if not any(c.isalpha() for c in v):
            raise ValueError("Invalid address")
        return v.strip()


class PhoneNumberValidator:
    """
    Kenya phone number validation
    """
    
    @staticmethod
    def validate_kenyan_phone(phone: str) -> str:
        """
        Validate and format Kenyan phone number
        
        Accepts: 0712345678, +254712345678, 254712345678, 712345678
        Returns: 254712345678
        """
        # Remove all non-numeric characters
        digits = ''.join(c for c in phone if c.isdigit())
        
        # Check length
        if len(digits) < 9 or len(digits) > 12:
            raise ValueError(f"Invalid phone number length: {phone}")
        
        # Remove leading zeros
        if digits.startswith('0'):
            digits = digits[1:]
        
        # Add Kenya code if not present
        if not digits.startswith('254'):
            digits = '254' + digits
        
        # Final validation
        if len(digits) != 12:
            raise ValueError(f"Invalid phone format: {phone}")
        
        # Check if valid Kenyan mobile prefix (7xx)
        if digits[3] != '7':
            raise ValueError(f"Not a Kenyan mobile number: {phone}")
        
        return digits
    
    @staticmethod
    def format_for_display(phone: str) -> str:
        """Format for display: +254 712 345 678"""
        if len(phone) == 12 and phone.startswith('254'):
            return f"+{phone[:3]} {phone[3:6]} {phone[6:9]} {phone[9:]}"
        return phone


class MPesaAmountValidator:
    """
    M-Pesa transaction amount validation
    """
    
    MIN_AMOUNT = 10  # Minimum KES 10
    MAX_AMOUNT = 150000  # Maximum KES 150,000 (M-Pesa limit)
    
    @staticmethod
    def validate_amount(amount: float) -> float:
        """
        Validate M-Pesa transaction amount
        """
        # Must be positive
        if amount <= 0:
            raise ValueError("Amount must be positive")
        
        # Must be within M-Pesa limits
        if amount < MPesaAmountValidator.MIN_AMOUNT:
            raise ValueError(f"Amount below minimum: KES {MPesaAmountValidator.MIN_AMOUNT}")
        
        if amount > MPesaAmountValidator.MAX_AMOUNT:
            raise ValueError(f"Amount exceeds M-Pesa limit: KES {MPesaAmountValidator.MAX_AMOUNT}")
        
        # Round to 2 decimal places
        return round(amount, 2)


# API Key validator for sensor endpoints
class APIKeyValidator:
    """
    Validate API keys for IoT device authentication
    """
    
    @staticmethod
    def generate_api_key() -> str:
        """Generate secure API key for vehicle"""
        import secrets
        return f"FG_{secrets.token_urlsafe(32)}"
    
    @staticmethod
    def validate_api_key(api_key: str, db_hash: str) -> bool:
        """
        Validate API key against database hash
        """
        from passlib.context import CryptContext
        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        return pwd_context.verify(api_key, db_hash)


# XSS Prevention
class XSSCleaner:
    """
    Clean user input to prevent XSS attacks
    """
    
    @staticmethod
    def clean_string(text: str, max_length: int = 1000) -> str:
        """
        Remove potentially dangerous characters
        """
        if not text:
            return text
        
        # Remove HTML tags
        import re
        text = re.sub(r'<[^>]+>', '', text)
        
        # Remove script tags
        text = re.sub(r'<script.*?</script>', '', text, flags=re.DOTALL | re.IGNORECASE)
        
        # Limit length
        if len(text) > max_length:
            text = text[:max_length]
        
        # Trim whitespace
        text = text.strip()
        
        return text


# Usage example in updated sensors.py:
"""
from app.utils.input_validators import ValidatedSensorData, PhoneNumberValidator

@router.post("/")
async def ingest_sensor_data(
    sensor_data: ValidatedSensorData,  # Now with validation!
    db: Session = Depends(get_db)
):
    # Data is already validated by Pydantic
    # Impossible to have engine_rpm = 999999
    ...
"""
