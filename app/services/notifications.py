# FleetGuard Notifications
from typing import Dict

class SMSService:
    def __init__(self):
        print("SMS Ready")
    
    def send_sms(self, phone: str, message: str) -> Dict:
        print(f"SMS to {phone}")
        return {"success": True}

class NotificationService:
    def __init__(self):
        self.sms_service = SMSService()
    
    def send_prediction_alert(self, phone: str, vehicle_reg: str, component: str, severity: str, days_until: int, channel: str = "whatsapp") -> Dict:
        print(f"Alert: {vehicle_reg} - {component}")
        return {"success": True}
    
    def send_part_swap_alert(self, phone: str, vehicle_reg: str, component: str, channel: str = "whatsapp") -> Dict:
        print(f"Part swap: {vehicle_reg}")
        return {"success": True}
    
    def send_order_confirmation(self, phone: str, order_number: str, total_amount: float, channel: str = "sms") -> Dict:
        print(f"Order: {order_number}")
        return {"success": True}

notification_service = NotificationService()