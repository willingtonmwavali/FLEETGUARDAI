from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime

from app.models.database import Part, PartOrder, Supplier, User
from app.models.schemas import PartCreate, PartResponse, PartOrderCreate, PartOrderResponse
from app.utils.database import get_db
from app.api.auth import get_current_user

router = APIRouter()


@router.get("/", response_model=List[PartResponse])
async def search_parts(
    search: str = None,
    category: str = None,
    min_price: float = None,
    max_price: float = None,
    verified_only: bool = True,
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db)
):
    """
    Search parts marketplace
    """
    # Cap limit to prevent unbounded queries
    limit = min(limit, 100)
    
    query = db.query(Part)
    
    if verified_only:
        query = query.filter(Part.is_verified == True)
    
    if search:
        query = query.filter(Part.name.ilike(f"%{search}%"))
    
    if category:
        query = query.filter(Part.category == category)
    
    if min_price:
        query = query.filter(Part.price >= min_price)
    
    if max_price:
        query = query.filter(Part.price <= max_price)
    
    parts = query.filter(Part.quantity_available > 0).offset(skip).limit(limit).all()
    return parts


@router.get("/{part_id}", response_model=PartResponse)
async def get_part(part_id: int, db: Session = Depends(get_db)):
    """
    Get detailed information about a specific part
    """
    part = db.query(Part).filter(Part.id == part_id).first()
    
    if not part:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Part not found"
        )
    
    return part


@router.post("/orders", response_model=PartOrderResponse, status_code=status.HTTP_201_CREATED)
async def create_order(
    order: PartOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Create a new parts order
    """
    # Verify part exists and has sufficient stock
    part = db.query(Part).filter(Part.id == order.part_id).first()
    if not part:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Part not found"
        )
    
    if part.quantity_available < order.quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient stock. Only {part.quantity_available} available."
        )
    
    # Calculate pricing
    unit_price = part.price
    total_amount = unit_price * order.quantity
    commission = total_amount * 0.07  # 7% platform commission
    
    # Generate order number
    import random
    order_number = f"FG{datetime.utcnow().strftime('%Y%m%d')}{random.randint(1000, 9999)}"
    
    # Create order
    db_order = PartOrder(
        order_number=order_number,
        part_id=order.part_id,
        agency_id=current_user.agency_id,
        quantity=order.quantity,
        unit_price=unit_price,
        total_amount=total_amount,
        commission=commission,
        delivery_address=order.delivery_address,
        payment_status="pending",
        delivery_status="pending"
    )
    
    db.add(db_order)
    db.commit()
    db.refresh(db_order)
    
    return db_order


@router.get("/orders/my-orders", response_model=List[PartOrderResponse])
async def get_my_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get all orders for current user's agency
    """
    orders = db.query(PartOrder).filter(
        PartOrder.agency_id == current_user.agency_id
    ).order_by(PartOrder.created_at.desc()).all()
    
    return orders


@router.get("/orders/{order_id}", response_model=PartOrderResponse)
async def get_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get specific order details
    """
    order = db.query(PartOrder).filter(
        PartOrder.id == order_id,
        PartOrder.agency_id == current_user.agency_id
    ).first()
    
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    
    return order


@router.post("/orders/{order_id}/pay")
async def initiate_payment(
    order_id: int,
    phone_number: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Initiate M-Pesa payment for an order
    """
    order = db.query(PartOrder).filter(
        PartOrder.id == order_id,
        PartOrder.agency_id == current_user.agency_id
    ).first()
    
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    
    if order.payment_status == "paid":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Order already paid"
        )
    
    # Initiate M-Pesa STK Push
    from app.services.mpesa import mpesa_service
    
    result = mpesa_service.initiate_stk_push(
        phone_number=phone_number,
        amount=order.total_amount,
        account_reference=order.order_number,
        transaction_desc=f"FleetGuard Parts Order {order.order_number}"
    )
    
    if result["success"]:
        return {
            "message": "Payment request sent to your phone",
            "checkout_request_id": result["checkout_request_id"],
            "order_number": order.order_number
        }
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Payment initiation failed: {result.get('error')}"
        )
