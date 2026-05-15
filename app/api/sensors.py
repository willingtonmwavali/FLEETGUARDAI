from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime, timedelta

from app.models.database import SensorData, Vehicle, User
from app.models.schemas import SensorDataCreate, SensorDataResponse
from app.utils.database import get_db
from app.api.auth import get_current_user
from app.ml.prediction_engine import FleetPredictionEngine

router = APIRouter()
prediction_engine = FleetPredictionEngine()


@router.post("/", response_model=SensorDataResponse, status_code=status.HTTP_201_CREATED)
async def ingest_sensor_data(
    sensor_data: SensorDataCreate,
    db: Session = Depends(get_db)
):
    """
    Ingest sensor data from OBD-II device
    This endpoint is public (no authentication) for IoT devices to post data
    """
    # Verify vehicle exists
    vehicle = db.query(Vehicle).filter(Vehicle.id == sensor_data.vehicle_id).first()
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehicle not found"
        )
    
    # Create sensor data record
    db_sensor_data = SensorData(**sensor_data.dict())
    db.add(db_sensor_data)
    
    db.commit()
    db.refresh(db_sensor_data)
    
    # Check for part swap
    swap_alert = prediction_engine.detect_part_swap(db, sensor_data.vehicle_id)
    if swap_alert:
        # Send alert to agency
        from app.services.notifications import notification_service
        agency = vehicle.agency
        if agency and agency.phone:
            notification_service.send_part_swap_alert(
                agency.phone,
                vehicle.registration_number,
                swap_alert["swaps"][0]["component"]
            )
    
    return db_sensor_data


@router.get("/vehicle/{vehicle_id}", response_model=List[SensorDataResponse])
async def get_vehicle_sensor_data(
    vehicle_id: int,
    hours: int = 24,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get recent sensor data for a vehicle
    """
    # Verify vehicle belongs to user's agency
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehicle not found"
        )
    
    # Get sensor data from last N hours
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    sensor_data = db.query(SensorData).filter(
        SensorData.vehicle_id == vehicle_id,
        SensorData.timestamp >= cutoff
    ).order_by(SensorData.timestamp.desc()).all()
    
    return sensor_data


@router.get("/vehicle/{vehicle_id}/latest", response_model=SensorDataResponse)
async def get_latest_sensor_data(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get the most recent sensor reading for a vehicle
    """
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehicle not found"
        )
    
    latest = db.query(SensorData).filter(
        SensorData.vehicle_id == vehicle_id
    ).order_by(SensorData.timestamp.desc()).first()
    
    if not latest:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No sensor data available for this vehicle"
        )
    
    return latest
