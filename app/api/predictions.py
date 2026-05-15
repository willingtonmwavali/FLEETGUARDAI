from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.models.database import Prediction, Vehicle, User, Alert, AlertStatus
from app.models.schemas import PredictionResponse
from app.utils.database import get_db
from app.api.auth import get_current_user
from app.services.notifications import notification_service

router = APIRouter()


@router.get("/", response_model=List[PredictionResponse])
async def get_predictions(
    severity: str = None,
    active_only: bool = True,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get all predictions for user's agency fleet
    """
    # Get vehicle IDs for user's agency
    vehicles = db.query(Vehicle).filter(
        Vehicle.agency_id == current_user.agency_id
    ).all()
    vehicle_ids = [v.id for v in vehicles]
    
    query = db.query(Prediction).filter(Prediction.vehicle_id.in_(vehicle_ids))
    
    if active_only:
        query = query.filter(Prediction.is_active == True)
    
    if severity:
        query = query.filter(Prediction.severity == severity)
    
    predictions = query.order_by(Prediction.created_at.desc()).all()
    return predictions


@router.get("/{prediction_id}", response_model=PredictionResponse)
async def get_prediction(
    prediction_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get specific prediction details
    """
    prediction = db.query(Prediction).filter(Prediction.id == prediction_id).first()
    
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    
    # Verify prediction belongs to user's agency
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == prediction.vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied"
        )
    
    return prediction


@router.post("/{prediction_id}/acknowledge")
async def acknowledge_prediction(
    prediction_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Acknowledge that a prediction has been seen and action is being taken
    """
    prediction = db.query(Prediction).filter(Prediction.id == prediction_id).first()
    
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    
    # Verify access
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == prediction.vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied"
        )
    
    from datetime import datetime
    prediction.acknowledged_at = datetime.utcnow()
    
    db.commit()
    
    return {"message": "Prediction acknowledged", "prediction_id": prediction_id}


@router.post("/{prediction_id}/resolve")
async def resolve_prediction(
    prediction_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Mark prediction as resolved (maintenance completed)
    """
    prediction = db.query(Prediction).filter(Prediction.id == prediction_id).first()
    
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    
    # Verify access
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == prediction.vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied"
        )
    
    from datetime import datetime
    prediction.resolved_at = datetime.utcnow()
    prediction.is_active = False
    
    db.commit()
    
    return {"message": "Prediction resolved", "prediction_id": prediction_id}


@router.post("/{prediction_id}/send-alert")
async def send_alert(
    prediction_id: int,
    channel: str = "whatsapp",  # whatsapp or sms
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Manually send alert for a prediction
    """
    prediction = db.query(Prediction).filter(Prediction.id == prediction_id).first()
    
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == prediction.vehicle_id,
        Vehicle.agency_id == current_user.agency_id
    ).first()
    
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied"
        )
    
    # Get agency phone
    agency = vehicle.agency
    if not agency or not agency.phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Agency phone number not configured"
        )
    
    # Send notification
    result = notification_service.send_prediction_alert(
        phone=agency.phone,
        vehicle_reg=vehicle.registration_number,
        component=prediction.component,
        severity=prediction.severity.value,
        days_until=prediction.days_until_failure or 0,
        channel=channel
    )
    
    if result["success"]:
        # Log alert in database
        from datetime import datetime
        alert = Alert(
            prediction_id=prediction_id,
            alert_type=channel,
            recipient=agency.phone,
            message=f"Maintenance alert for {vehicle.registration_number}",
            status=AlertStatus.SENT,
            sent_at=datetime.utcnow()
        )
        db.add(alert)
        db.commit()
        
        return {"message": "Alert sent successfully", "result": result}
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to send alert: {result.get('error')}"
        )
