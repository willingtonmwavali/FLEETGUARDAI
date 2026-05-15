from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.models.database import Agency, User
from app.models.schemas import AgencyCreate, AgencyResponse, AgencyWithVehicles
from app.utils.database import get_db
from app.api.auth import get_current_user

router = APIRouter()


@router.post("/", response_model=AgencyResponse, status_code=status.HTTP_201_CREATED)
async def create_agency(agency: AgencyCreate, db: Session = Depends(get_db)):
    """
    Register a new agency
    """
    # Check if email already exists
    existing = db.query(Agency).filter(Agency.email == agency.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    db_agency = Agency(**agency.dict())
    db.add(db_agency)
    db.commit()
    db.refresh(db_agency)
    
    return db_agency


@router.get("/me", response_model=AgencyWithVehicles)
async def get_my_agency(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get current user's agency information with vehicles
    """
    agency = db.query(Agency).filter(Agency.id == current_user.agency_id).first()
    
    if not agency:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Agency not found"
        )
    
    return agency


@router.put("/me", response_model=AgencyResponse)
async def update_my_agency(
    agency_update: AgencyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Update current user's agency information
    """
    if not current_user.agency_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User does not belong to an agency"
        )

    agency = db.query(Agency).filter(Agency.id == current_user.agency_id).first()
    
    if not agency:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Agency not found"
        )
    
    # Update fields
    for field, value in agency_update.dict().items():
        setattr(agency, field, value)
    
    from datetime import datetime
    agency.updated_at = datetime.utcnow()
    
    db.commit()
    db.refresh(agency)
    
    return agency
