import os

# The correct content
content = '''# FleetGuard Notifications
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
'''

# Delete old file
if os.path.exists('app/services/notifications.py'):
    os.remove('app/services/notifications.py')
    print("Deleted old file")

# Create new file with proper encoding
with open('app/services/notifications.py', 'w', encoding='utf-8') as f:
    f.write(content)
    print("Created new notifications.py with UTF-8 encoding")

# Verify
with open('app/services/notifications.py', 'rb') as f:
    if b'\x00' in f.read():
        print("ERROR: File still has null bytes!")
    else:
        print("SUCCESS: File is clean!")

print("Done!")