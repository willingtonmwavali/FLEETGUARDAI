import requests
import base64
from datetime import datetime
from typing import Dict, Optional
import os
from dotenv import load_dotenv

load_dotenv()


class MPesaService:
    """
    M-Pesa Daraja API Integration
    Handles STK Push payments and callbacks for parts marketplace
    """
    
    def __init__(self):
        self.environment = os.getenv("MPESA_ENVIRONMENT", "sandbox")
        self.consumer_key = os.getenv("MPESA_CONSUMER_KEY")
        self.consumer_secret = os.getenv("MPESA_CONSUMER_SECRET")
        self.shortcode = os.getenv("MPESA_SHORTCODE", "174379")
        self.passkey = os.getenv("MPESA_PASSKEY")
        self.callback_url = os.getenv("MPESA_CALLBACK_URL")
        
        # API URLs
        if self.environment == "sandbox":
            self.base_url = "https://sandbox.safaricom.co.ke"
        else:
            self.base_url = "https://api.safaricom.co.ke"
        
        self.auth_url = f"{self.base_url}/oauth/v1/generate?grant_type=client_credentials"
        self.stk_push_url = f"{self.base_url}/mpesa/stkpush/v1/processrequest"
        self.query_url = f"{self.base_url}/mpesa/stkpushquery/v1/query"
    
    def get_access_token(self) -> Optional[str]:
        """
        Get OAuth access token from Daraja API
        """
        try:
            auth = base64.b64encode(
                f"{self.consumer_key}:{self.consumer_secret}".encode()
            ).decode()
            
            headers = {
                "Authorization": f"Basic {auth}"
            }
            
            response = requests.get(self.auth_url, headers=headers)
            response.raise_for_status()
            
            return response.json().get("access_token")
        
        except Exception as e:
            print(f"Error getting M-Pesa access token: {e}")
            return None
    
    def generate_password(self) -> str:
        """
        Generate password for STK push
        Password = Base64(Shortcode + Passkey + Timestamp)
        """
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        data = f"{self.shortcode}{self.passkey}{timestamp}"
        encoded = base64.b64encode(data.encode()).decode()
        return encoded
    
    def format_phone_number(self, phone: str) -> str:
        """
        Format phone number to Kenyan format (254XXXXXXXXX)
        Handles: 0712345678, +254712345678, 254712345678, 712345678
        """
        # Remove spaces and special characters
        phone = phone.replace(" ", "").replace("-", "").replace("(", "").replace(")", "")
        
        # Remove + if present
        if phone.startswith("+"):
            phone = phone[1:]
        
        # Add 254 prefix if not present
        if phone.startswith("0"):
            phone = "254" + phone[1:]
        elif not phone.startswith("254"):
            phone = "254" + phone
        
        return phone
    
    def initiate_stk_push(self, phone_number: str, amount: float, 
                         account_reference: str, transaction_desc: str) -> Dict:
        """
        Initiate STK Push payment request
        
        Args:
            phone_number: Customer phone number
            amount: Amount to charge (KES)
            account_reference: Order number or reference
            transaction_desc: Description of transaction
        
        Returns:
            Dict with response data including CheckoutRequestID
        """
        access_token = self.get_access_token()
        if not access_token:
            return {
                "success": False,
                "error": "Failed to get access token"
            }
        
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        password = self.generate_password()
        phone = self.format_phone_number(phone_number)
        
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }
        
        payload = {
            "BusinessShortCode": self.shortcode,
            "Password": password,
            "Timestamp": timestamp,
            "TransactionType": "CustomerPayBillOnline",
            "Amount": int(amount),
            "PartyA": phone,
            "PartyB": self.shortcode,
            "PhoneNumber": phone,
            "CallBackURL": self.callback_url,
            "AccountReference": account_reference,
            "TransactionDesc": transaction_desc
        }
        
        try:
            response = requests.post(
                self.stk_push_url, 
                json=payload, 
                headers=headers,
                timeout=30
            )
            response.raise_for_status()
            
            result = response.json()
            
            if result.get("ResponseCode") == "0":
                return {
                    "success": True,
                    "message": result.get("CustomerMessage"),
                    "checkout_request_id": result.get("CheckoutRequestID"),
                    "merchant_request_id": result.get("MerchantRequestID")
                }
            else:
                return {
                    "success": False,
                    "error": result.get("ResponseDescription", "Unknown error")
                }
        
        except requests.exceptions.RequestException as e:
            return {
                "success": False,
                "error": f"Request failed: {str(e)}"
            }
    
    def query_stk_status(self, checkout_request_id: str) -> Dict:
        """
        Query the status of an STK Push transaction
        """
        access_token = self.get_access_token()
        if not access_token:
            return {
                "success": False,
                "error": "Failed to get access token"
            }
        
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        password = self.generate_password()
        
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }
        
        payload = {
            "BusinessShortCode": self.shortcode,
            "Password": password,
            "Timestamp": timestamp,
            "CheckoutRequestID": checkout_request_id
        }
        
        try:
            response = requests.post(
                self.query_url,
                json=payload,
                headers=headers,
                timeout=30
            )
            response.raise_for_status()
            
            result = response.json()
            
            return {
                "success": True,
                "result_code": result.get("ResultCode"),
                "result_desc": result.get("ResultDesc"),
                "data": result
            }
        
        except requests.exceptions.RequestException as e:
            return {
                "success": False,
                "error": f"Query failed: {str(e)}"
            }
    
    def process_callback(self, callback_data: Dict) -> Dict:
        """
        Process M-Pesa callback response
        
        Returns:
            Processed callback data with payment status
        """
        try:
            body = callback_data.get("Body", {}).get("stkCallback", {})
            
            result_code = body.get("ResultCode")
            result_desc = body.get("ResultDesc")
            merchant_request_id = body.get("MerchantRequestID")
            checkout_request_id = body.get("CheckoutRequestID")
            
            # Extract callback metadata if payment was successful
            metadata = {}
            if result_code == 0:
                callback_metadata = body.get("CallbackMetadata", {}).get("Item", [])
                for item in callback_metadata:
                    name = item.get("Name")
                    value = item.get("Value")
                    metadata[name] = value
            
            return {
                "success": result_code == 0,
                "result_code": result_code,
                "result_desc": result_desc,
                "merchant_request_id": merchant_request_id,
                "checkout_request_id": checkout_request_id,
                "amount": metadata.get("Amount"),
                "mpesa_receipt": metadata.get("MpesaReceiptNumber"),
                "transaction_date": metadata.get("TransactionDate"),
                "phone_number": metadata.get("PhoneNumber")
            }
        
        except Exception as e:
            return {
                "success": False,
                "error": f"Callback processing failed: {str(e)}"
            }


# Singleton instance
mpesa_service = MPesaService()
