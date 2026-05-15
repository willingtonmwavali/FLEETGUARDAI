# FleetGuard AI - API Testing Guide

## Quick Test Endpoints

### Health Check
```bash
curl http://localhost:8000/health
```

Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00Z"
}
```

---

## Authentication Flow

### 1. Register New Agency
```bash
curl -X POST http://localhost:8000/api/v1/agencies/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Rental Agency",
    "email": "test@rentalagency.com",
    "phone": "+254700123456",
    "location": "Nairobi",
    "mpesa_number": "254700123456"
  }'
```

### 2. Register User
```bash
curl -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "manager@rentalagency.com",
    "password": "SecurePass123!",
    "full_name": "John Manager",
    "phone": "+254700123456",
    "role": "manager",
    "agency_id": 1
  }'
```

### 3. Login (Get Access Token)
```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=manager@liprisafaris.com&password=password123"
```

Save the `access_token` from response:
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

### 4. Test Authentication
```bash
# Export token for easier use
export TOKEN="your_access_token_here"

# Get current user info
curl http://localhost:8000/api/v1/auth/me \
  -H "Authorization: Bearer $TOKEN"
```

---

## Fleet Management

### 1. Add New Vehicle
```bash
curl -X POST http://localhost:8000/api/v1/vehicles/ \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "registration_number": "KDA 456Z",
    "make": "Toyota",
    "model": "Land Cruiser",
    "year": 2022,
    "vin": "JT12345678901234",
    "obd_device_id": "OBD9876",
    "agency_id": 1
  }'
```

### 2. List All Vehicles
```bash
curl http://localhost:8000/api/v1/vehicles/ \
  -H "Authorization: Bearer $TOKEN"
```

### 3. Get Fleet Health Summary
```bash
curl http://localhost:8000/api/v1/vehicles/fleet-summary \
  -H "Authorization: Bearer $TOKEN"
```

Expected response:
```json
{
  "total_vehicles": 8,
  "active_vehicles": 6,
  "vehicles_in_maintenance": 1,
  "average_health_score": 87.3,
  "critical_predictions": 2,
  "high_priority_predictions": 5,
  "upcoming_maintenance": 12
}
```

### 4. Get Vehicle Details
```bash
curl http://localhost:8000/api/v1/vehicles/1 \
  -H "Authorization: Bearer $TOKEN"
```

---

## Sensor Data Ingestion

### 1. Submit Sensor Data (Simulates OBD-II Device)
```bash
curl -X POST http://localhost:8000/api/v1/sensors/ \
  -H "Content-Type: application/json" \
  -d '{
    "vehicle_id": 1,
    "engine_rpm": 2500,
    "vehicle_speed": 80,
    "throttle_position": 45,
    "engine_coolant_temp": 95,
    "engine_load": 60,
    "fuel_level": 75,
    "latitude": -1.286389,
    "longitude": 36.817223,
    "battery_voltage": 12.6,
    "ecu_serial": "ECU123456",
    "engine_serial": "ENG789012",
    "transmission_serial": "TRANS345678"
  }'
```

### 2. Get Vehicle Sensor History
```bash
# Last 24 hours (default)
curl http://localhost:8000/api/v1/sensors/vehicle/1 \
  -H "Authorization: Bearer $TOKEN"

# Last 48 hours
curl "http://localhost:8000/api/v1/sensors/vehicle/1?hours=48" \
  -H "Authorization: Bearer $TOKEN"
```

### 3. Get Latest Sensor Reading
```bash
curl http://localhost:8000/api/v1/sensors/vehicle/1/latest \
  -H "Authorization: Bearer $TOKEN"
```

---

## Predictions & Alerts

### 1. Run Predictions for Vehicle
```bash
curl -X POST http://localhost:8000/api/v1/vehicles/1/predict \
  -H "Authorization: Bearer $TOKEN"
```

Response shows predicted component failures:
```json
[
  {
    "component": "brake_pads",
    "failure_probability": 0.78,
    "days_until_failure": 14,
    "severity": "high",
    "recommended_action": "URGENT: Replace brake pads and inspect rotors. Estimated failure in 14 days.",
    "estimated_cost": 8000
  },
  {
    "component": "oil",
    "failure_probability": 0.45,
    "days_until_failure": 45,
    "severity": "medium",
    "recommended_action": "Recommended: Change engine oil and oil filter. Estimated failure in 45 days.",
    "estimated_cost": 3500
  }
]
```

### 2. List All Predictions
```bash
# All predictions
curl http://localhost:8000/api/v1/predictions/ \
  -H "Authorization: Bearer $TOKEN"

# Filter by severity
curl "http://localhost:8000/api/v1/predictions/?severity=critical" \
  -H "Authorization: Bearer $TOKEN"

# Active predictions only
curl "http://localhost:8000/api/v1/predictions/?active_only=true" \
  -H "Authorization: Bearer $TOKEN"
```

### 3. Acknowledge Prediction
```bash
curl -X POST http://localhost:8000/api/v1/predictions/1/acknowledge \
  -H "Authorization: Bearer $TOKEN"
```

### 4. Resolve Prediction (After Maintenance)
```bash
curl -X POST http://localhost:8000/api/v1/predictions/1/resolve \
  -H "Authorization: Bearer $TOKEN"
```

### 5. Send Alert Manually
```bash
# WhatsApp alert
curl -X POST http://localhost:8000/api/v1/predictions/1/send-alert \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"channel": "whatsapp"}'

# SMS alert
curl -X POST http://localhost:8000/api/v1/predictions/1/send-alert \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"channel": "sms"}'
```

---

## Parts Marketplace

### 1. Search Parts
```bash
# All verified parts
curl http://localhost:8000/api/v1/parts/

# Search by keyword
curl "http://localhost:8000/api/v1/parts/?search=brake"

# Filter by category
curl "http://localhost:8000/api/v1/parts/?category=engine"

# Price range
curl "http://localhost:8000/api/v1/parts/?min_price=1000&max_price=5000"
```

### 2. Get Part Details
```bash
curl http://localhost:8000/api/v1/parts/1
```

### 3. Create Parts Order
```bash
curl -X POST http://localhost:8000/api/v1/parts/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "part_id": 1,
    "agency_id": 1,
    "quantity": 2,
    "delivery_address": "123 Main St, Nairobi"
  }'
```

### 4. Initiate M-Pesa Payment
```bash
curl -X POST "http://localhost:8000/api/v1/parts/orders/1/pay?phone_number=254712345678" \
  -H "Authorization: Bearer $TOKEN"
```

Response:
```json
{
  "message": "Payment request sent to your phone",
  "checkout_request_id": "ws_CO_01012024120000000001",
  "order_number": "FG202401011234"
}
```

### 5. Check Order Status
```bash
curl http://localhost:8000/api/v1/parts/orders/1 \
  -H "Authorization: Bearer $TOKEN"
```

### 6. List My Orders
```bash
curl http://localhost:8000/api/v1/parts/orders/my-orders \
  -H "Authorization: Bearer $TOKEN"
```

---

## M-Pesa Testing

### 1. Manual STK Push (Testing)
```bash
curl -X POST http://localhost:8000/api/v1/mpesa/stk-push \
  -H "Content-Type: application/json" \
  -d '{
    "phone_number": "254712345678",
    "amount": 1500,
    "account_reference": "TEST001",
    "transaction_desc": "Test Payment"
  }'
```

### 2. Query Payment Status
```bash
curl http://localhost:8000/api/v1/mpesa/query/ws_CO_01012024120000000001
```

### 3. Simulate M-Pesa Callback (For Testing)
```bash
curl -X POST http://localhost:8000/api/v1/mpesa/callback \
  -H "Content-Type: application/json" \
  -d '{
    "Body": {
      "stkCallback": {
        "MerchantRequestID": "29115-34620561-1",
        "CheckoutRequestID": "ws_CO_01012024120000000001",
        "ResultCode": 0,
        "ResultDesc": "The service request is processed successfully.",
        "CallbackMetadata": {
          "Item": [
            {"Name": "Amount", "Value": 1500},
            {"Name": "MpesaReceiptNumber", "Value": "NLJ7RT61SV"},
            {"Name": "TransactionDate", "Value": 20240101120000},
            {"Name": "PhoneNumber", "Value": 254712345678}
          ]
        }
      }
    }
  }'
```

---

## Python Test Script

Save as `test_api.py`:

```python
import requests
import json

BASE_URL = "http://localhost:8000"

# 1. Login
response = requests.post(
    f"{BASE_URL}/api/v1/auth/login",
    data={"username": "manager@liprisafaris.com", "password": "password123"}
)
token = response.json()["access_token"]
headers = {"Authorization": f"Bearer {token}"}

# 2. Get fleet summary
response = requests.get(f"{BASE_URL}/api/v1/vehicles/fleet-summary", headers=headers)
print("Fleet Summary:", json.dumps(response.json(), indent=2))

# 3. List vehicles
response = requests.get(f"{BASE_URL}/api/v1/vehicles/", headers=headers)
vehicles = response.json()
print(f"\nTotal Vehicles: {len(vehicles)}")

# 4. Run predictions for first vehicle
if vehicles:
    vehicle_id = vehicles[0]["id"]
    response = requests.post(
        f"{BASE_URL}/api/v1/vehicles/{vehicle_id}/predict",
        headers=headers
    )
    predictions = response.json()
    print(f"\nPredictions for Vehicle {vehicle_id}:")
    for pred in predictions:
        print(f"  - {pred['component']}: {pred['severity']} ({pred['days_until_failure']} days)")

# 5. Search parts
response = requests.get(f"{BASE_URL}/api/v1/parts/?search=brake")
parts = response.json()
print(f"\nBrake Parts Available: {len(parts)}")
```

Run with:
```bash
python test_api.py
```

---

## Postman Collection

Import this JSON into Postman:

```json
{
  "info": {
    "name": "FleetGuard AI",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "auth": {
    "type": "bearer",
    "bearer": [
      {"key": "token", "value": "{{access_token}}", "type": "string"}
    ]
  },
  "variable": [
    {"key": "base_url", "value": "http://localhost:8000"},
    {"key": "access_token", "value": ""}
  ],
  "item": [
    {
      "name": "Auth",
      "item": [
        {
          "name": "Login",
          "event": [
            {
              "listen": "test",
              "script": {
                "exec": [
                  "var jsonData = pm.response.json();",
                  "pm.collectionVariables.set('access_token', jsonData.access_token);"
                ]
              }
            }
          ],
          "request": {
            "method": "POST",
            "header": [],
            "body": {
              "mode": "urlencoded",
              "urlencoded": [
                {"key": "username", "value": "manager@liprisafaris.com"},
                {"key": "password", "value": "password123"}
              ]
            },
            "url": "{{base_url}}/api/v1/auth/login"
          }
        }
      ]
    }
  ]
}
```

---

## Monitoring & Debugging

### Enable Debug Logging
Add to `backend/.env`:
```
DEBUG=true
```

### View Logs
```bash
# If running with uvicorn
# Logs appear in terminal

# If using Docker
docker logs fleetguard_api

# If deployed on Render
# View in Render dashboard → Logs
```

### Database Queries
```bash
# Connect to local database
psql -d fleetguard

# View vehicles
SELECT * FROM vehicles;

# View predictions
SELECT * FROM predictions ORDER BY created_at DESC LIMIT 10;

# View sensor data
SELECT * FROM sensor_data WHERE vehicle_id = 1 ORDER BY timestamp DESC LIMIT 5;
```

---

## Performance Testing

### Load Test with Apache Bench
```bash
# Install Apache Bench
# macOS: brew install httpd
# Ubuntu: apt-get install apache2-utils

# Test health endpoint
ab -n 1000 -c 10 http://localhost:8000/health

# Test authenticated endpoint (replace TOKEN)
ab -n 100 -c 5 -H "Authorization: Bearer TOKEN" \
  http://localhost:8000/api/v1/vehicles/
```

---

## Troubleshooting Common Issues

### "Unauthorized" Error
- Check if token is expired (30 min default)
- Re-login to get new token
- Verify token is in `Authorization: Bearer TOKEN` format

### M-Pesa "Access Token Failed"
- Verify MPESA_CONSUMER_KEY and MPESA_CONSUMER_SECRET in .env
- Check if using correct environment (sandbox vs production)
- Ensure no extra spaces in credentials

### Database Connection Error
- Check if PostgreSQL is running: `pg_isready`
- Verify DATABASE_URL in .env
- Try connecting manually: `psql -d fleetguard`

### SMS/WhatsApp Not Sending
- Check Africa's Talking balance (for SMS)
- Verify Twilio credentials (for WhatsApp)
- Check phone number format: +254... (not 0...)

---

Happy testing! 🧪
