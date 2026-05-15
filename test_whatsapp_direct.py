import os
from twilio.rest import Client

# Your Twilio credentials
TWILIO_ACCOUNT_SID = "your_twilio_account_sid_here"
TWILIO_AUTH_TOKEN = "your_twilio_auth_token_here"

# Sandbox number (from Twilio Console)
FROM_NUMBER = "whatsapp:+14155238886"

# Your phone number (replace with yours)


print("📱 Initializing WhatsApp test...")
print(f"From: {FROM_NUMBER}")
print(f"To: {TO_NUMBER}")

try:
    client = Client(ACCOUNT_SID, AUTH_TOKEN)
    
    message = client.messages.create(
        body="🔧 FleetGuard AI Test: Your WhatsApp integration is working! ✅",
        from_=FROM_NUMBER,
        to=TO_NUMBER
    )
    
    print(f"✅ Message sent successfully!")
    print(f"   Message SID: {message.sid}")
    print(f"   Status: {message.status}")
    
except Exception as e:
    print(f"❌ Error: {e}")
