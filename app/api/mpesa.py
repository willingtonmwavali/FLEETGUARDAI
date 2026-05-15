from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from datetime import datetime

from app.models.database import PartOrder
from app.utils.database import get_db
from app.services.mpesa import mpesa_service

router = APIRouter()


@router.post("/callback")
async def mpesa_callback(request: Request, db: Session = Depends(get_db)):
    """Handle M-Pesa STK Push callback"""
    try:
        callback_data = await request.json()
        
        # Process callback
        result = mpesa_service.process_callback(callback_data)
        
        if result.get("ResultCode") == 0:
            # Find order by checkout_request_id or merchant_request_id
            # For now, we'll use the account_reference (order_number)
            pass
        
        return {
            "ResultCode": 0,
            "ResultDesc": "Accepted"
        }
    except Exception as e:
        print(f"Error processing M-Pesa callback: {e}")
        return {
            "ResultCode": 1,
            "ResultDesc": "Failed"
        }


@router.post("/stk-push")
async def initiate_stk_push(
    phone_number: str,
    amount: float,
    account_reference: str,
    transaction_desc: str = "Payment"
):
    """Manually initiate STK Push (for testing)"""
    result = mpesa_service.initiate_stk_push(
        phone_number=phone_number,
        amount=amount,
        account_reference=account_reference,
        transaction_desc=transaction_desc
    )
    
    if result["success"]:
        return result
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result.get("error", "Payment initiation failed")
        )


@router.get("/query/{checkout_request_id}")
async def query_payment_status(checkout_request_id: str):
    """Query status of an STK Push transaction"""
    result = mpesa_service.query_stk_status(checkout_request_id)
    
    if result["success"]:
        return result
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result.get("error", "Query failed")
        )