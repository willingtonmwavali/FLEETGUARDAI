from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, case
from typing import List
from datetime import datetime, timedelta

from app.models.database import Vehicle, User, Prediction
from app.models.schemas import (
    VehicleCreate, VehicleUpdate, VehicleResponse, 
    VehicleWithPredictions, FleetHealthSummary
)
from app.utils.database import get_db
from app.api.auth import get_current_user
from app.ml.prediction_engine import FleetPredictionEngine

router = APIRouter()
prediction_engine = FleetPredictionEngine()


@router.post("/", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
async def create_vehicle(
    vehicle: VehicleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Register a new vehicle in the fleet
    """
    # Check if registration number already exists
    existing = db.query(Vehicle).filter(
        Vehicle.registration_number == vehicle.registration_number
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vehicle with this registration number already exists"
        )
    
    # Create vehicle
    db_vehicle = Vehicle(**vehicle.dict())
    db.add(db_vehicle)
    db.commit()
    db.refresh(db_vehicle)
    
    return db_vehicle


@router.get("/", response_model=List[VehicleResponse])
async def get_vehicles(
    skip: int = 0,
    limit: int = 100,
    status_filter: str = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get all vehicles for the user's agency
    """
    # Cap limit to prevent unbounded queries
    limit = min(limit, 200)
    
    query = db.query(Vehicle).filter(Vehicle.agency_id == current_user.agency_id)
    
    if status_filter:
        query = query.filter(Vehicle.status == status_filter)
    
    vehicles = query.offset(skip).limit(limit).all()
    return vehicles


@router.get("/fleet-summary", response_model=FleetHealthSummary)
async def get_fleet_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get fleet health summary dashboard data — uses SQL aggregates for performance
    """
    agency_id = current_user.agency_id
    
    # Single aggregate query for vehicle stats
    vehicle_stats = db.query(
        func.count(Vehicle.id).label("total"),
        func.count(case((Vehicle.status == "active", 1))).label("active"),
        func.count(case((Vehicle.status == "maintenance", 1))).label("maintenance"),
        func.coalesce(func.avg(Vehicle.health_score), 100.0).label("avg_health")
    ).filter(Vehicle.agency_id == agency_id).first()
    
    total_vehicles = vehicle_stats.total or 0
    active_vehicles = vehicle_stats.active or 0
    in_maintenance = vehicle_stats.maintenance or 0
    avg_health = round(float(vehicle_stats.avg_health), 1)
    
    # Single aggregate query for prediction stats
    vehicle_ids_subquery = db.query(Vehicle.id).filter(Vehicle.agency_id == agency_id).subquery()
    
    cutoff = datetime.utcnow() + timedelta(days=30)
    prediction_stats = db.query(
        func.count(case((Prediction.severity == "critical", 1))).label("critical"),
        func.count(case((Prediction.severity == "high", 1))).label("high"),
        func.count(case(
            (Prediction.predicted_failure_date <= cutoff, 1)
        )).label("upcoming")
    ).filter(
        Prediction.vehicle_id.in_(vehicle_ids_subquery),
        Prediction.is_active == True
    ).first()
    
    return {
        "total_vehicles": total_vehicles,
        "active_vehicles": active_vehicles,
        "vehicles_in_maintenance": in_maintenance,
        "average_health_score": avg_health,
        "critical_predictions": prediction_stats.critical or 0,
        "high_priority_predictions": prediction_stats.high or 0,
        "upcoming_maintenance": prediction_stats.upcoming or 0
    }


@router.get("/{vehicle_id}", response_model=VehicleWithPredictions)
async def get_vehicle(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get detailed information about a specific vehicle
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
    
    # Get active predictions
    predictions = db.query(Prediction).filter(
        Prediction.vehicle_id == vehicle_id,
        Prediction.is_active == True
    ).all()
    
    return {
        **vehicle.__dict__,
        "predictions": predictions
    }


@router.put("/{vehicle_id}", response_model=VehicleResponse)
async def update_vehicle(
    vehicle_id: int,
    vehicle_update: VehicleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Update vehicle information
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
    
    # Update fields
    update_data = vehicle_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(vehicle, field, value)
    
    vehicle.updated_at = datetime.utcnow()
    
    db.commit()
    db.refresh(vehicle)
    
    return vehicle


@router.post("/{vehicle_id}/predict", response_model=List[dict])
async def run_predictions(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Run ML predictions for vehicle and generate maintenance alerts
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
    
    # Generate predictions
    predictions = prediction_engine.predict_vehicle_health(db, vehicle_id)
    
    # Save predictions to database
    for pred in predictions:
        db.add(pred)
    
    # Update vehicle health score
    health_score = prediction_engine.calculate_health_score(predictions)
    vehicle.health_score = health_score
    
    db.commit()
    
    # Return predictions as dicts
    return [
        {
            "component": p.component,
            "failure_probability": p.failure_probability,
            "days_until_failure": p.days_until_failure,
            "severity": p.severity.value,
            "recommended_action": p.recommended_action,
            "estimated_cost": p.estimated_cost
        }
        for p in predictions
    ]


@router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_vehicle(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Delete a vehicle from the fleet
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
    
    db.delete(vehicle)
    db.commit()
    
    return None
