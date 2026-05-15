# Simplified M-Pesa service for testing
from typing import Dict, Optional
import json

class MPesaService:
    """
    Simplified M-Pesa service for testing
    """
    
    def __init__(self):
        self.environment = "sandbox"
        print("[M-Pesa] Service: Using TEST MODE (no actual payments)")
    
    def initiate_stk_push(self, phone_number: str, amount: float, 
                          account_reference: str, transaction_desc: str) -> Dict:
        """
        Simulate STK Push initiation
        """
        print(f"[M-Pesa TEST] STK Push to {phone_number} for KES {amount}")
        print(f"   Reference: {account_reference}")
        print(f"   Description: {transaction_desc}")
        
        # Return a simulated successful response
        return {
            "success": True,
            "checkout_request_id": f"TEST_{account_reference}_{int(__import__('time').time())}",
            "merchant_request_id": f"MR_{account_reference}",
            "response_code": "0",
            "response_description": "Success. Request accepted for processing",
            "customer_message": "Success. Request accepted for processing"
        }
    
    def process_callback(self, callback_data: Dict) -> Dict:
        """
        Process M-Pesa callback
        """
        print(f"[M-Pesa TEST] Processing callback: {json.dumps(callback_data, indent=2)[:200]}")
        
        # Simulate successful payment
        return {
            "success": True,
            "result_code": 0,
            "result_desc": "Success",
            "mpesa_receipt": f"TEST_RCPT_{int(__import__('time').time())}",
            "amount": 1000,
            "phone_number": "254712345678",
            "transaction_date": __import__('datetime').datetime.now().isoformat()
        }
    
    def query_stk_status(self, checkout_request_id: str) -> Dict:
        """
        Query STK push status
        """
        print(f"[M-Pesa TEST] Querying status for: {checkout_request_id}")
        
        return {
            "success": True,
            "result_code": "0",
            "result_desc": "The service request has been completed successfully",
            "result_code_desc": "Success"
        }

# Singleton instance
mpesa_service = MPesaService()
print("[OK] M-Pesa service initialized in TEST MODE")
