import os
from dotenv import load_dotenv
from twilio.rest import Client

load_dotenv()

TWILIO_ACCOUNT_SID = os.getenv('TWILIO_ACCOUNT_SID')
TWILIO_AUTH_TOKEN = os.getenv('TWILIO_AUTH_TOKEN')
TWILIO_WHATSAPP_NUMBER = os.getenv('TWILIO_WHATSAPP_NUMBER')

print(f"Account SID found: {TWILIO_ACCOUNT_SID is not None}")
print(f"WhatsApp Number: {TWILIO_WHATSAPP_NUMBER}")

def send_test_alert(phone_number):
    if not TWILIO_ACCOUNT_SID or TWILIO_ACCOUNT_SID == 'ACxxxxxxxxxxxxx':
        print('Please add your actual Twilio credentials to .env file')
        return
    
    try:
        client = Client(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
        # Remove any '+' from the phone number
        phone = phone_number.replace('+', '')
        message = client.messages.create(
            body='FleetGuard AI Test: Your predictive maintenance system is working!',
            from_=TWILIO_WHATSAPP_NUMBER,
            to=f'whatsapp:+{phone}'
        )
        print(f'Message sent! SID: {message.sid}')
    except Exception as e:
        print(f'Error: {e}')

if __name__ == '__main__':
    phone = input('Enter your phone number (Kenyan format: 254712345678): ')
    send_test_alert(phone)