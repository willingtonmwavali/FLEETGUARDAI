# 📱 Complete Guide: Database Setup & Phone Testing (No OBD-II Required)

This guide walks you through setting up the database and testing FleetGuard AI using just your phone - no OBD-II device needed!

---

## Part 1: Database Setup (15 Minutes)

### Step 1: Install PostgreSQL

**On Ubuntu/Debian:**
```bash
sudo apt update
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql
sudo systemctl enable postgresql
```

**On macOS:**
```bash
brew install postgresql@14
brew services start postgresql@14
```

**On Windows:**
1. Download from: https://www.postgresql.org/download/windows/
2. Run installer
3. Remember the password you set for 'postgres' user

### Step 2: Create Database

```bash
# Switch to postgres user (Linux/Mac)
sudo -u postgres psql

# Or on Windows, open SQL Shell (psql)

# Inside psql, run:
CREATE DATABASE fleetguard;
CREATE USER fleetguard_user WITH PASSWORD 'your_secure_password_here';
GRANT ALL PRIVILEGES ON DATABASE fleetguard TO fleetguard_user;
\q
```

### Step 3: Update .env File

```bash
cd backend
nano .env  # or use any text editor
```

Update this line:
```env
DATABASE_URL=postgresql://fleetguard_user:your_secure_password_here@localhost:5432/fleetguard
```

### Step 4: Initialize Database Schema

```bash
# Activate virtual environment
source venv/bin/activate  # or venv\Scripts\activate on Windows

# Run database initialization
python -c "from app.utils.database import init_db; init_db()"

# You should see:
# ✅ Database initialized
```

### Step 5: Seed with Sample Data

```bash
python seed_database.py
```

Expected output:
```
🌱 Seeding database with sample data...
✅ Created 3 agencies
✅ Created 3 users (password: password123)
✅ Created 8 vehicles
✅ Created sensor data for all vehicles
✅ Created sample predictions
✅ Created 3 suppliers
✅ Created 10 parts in marketplace

✨ Database seeded successfully!
```

### Step 6: Verify Database

```bash
# Connect to database
psql -U fleetguard_user -d fleetguard

# Check tables
\dt

# View sample data
SELECT * FROM agencies;
SELECT * FROM vehicles LIMIT 3;
SELECT * FROM sensor_data ORDER BY timestamp DESC LIMIT 5;

\q
```

---

## Part 2: Start the API Server

```bash
# Make sure you're in backend directory with venv activated
cd backend
source venv/bin/activate

# Start server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

You should see:
```
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
✅ Database initialized
🚀 FleetGuard AI API is running
```

**Keep this terminal open!**

---

## Part 3: Phone Testing Setup

### Option A: Using Your Smartphone Browser

1. **Find your computer's IP address**

**On Linux/Mac:**
```bash
# Open new terminal
ip addr show | grep inet  # Linux
ifconfig | grep inet      # Mac

# Look for something like: 192.168.1.100
```

**On Windows:**
```cmd
ipconfig
# Look for IPv4 Address
```

2. **Access API from phone**

Open browser on your phone and go to:
```
http://YOUR_COMPUTER_IP:8000/api/docs
```

Example: `http://192.168.1.100:8000/api/docs`

You should see the Swagger UI!

### Option B: Using Postman Mobile App

1. Download Postman from App Store/Play Store
2. Create new request
3. Set base URL: `http://YOUR_COMPUTER_IP:8000`

---

## Part 4: Testing Without OBD-II Device

We'll simulate sensor data using your phone!

### Test 1: Login & Get Token

**On Phone Browser (Swagger UI):**

1. Click on `POST /api/v1/auth/login`
2. Click "Try it out"
3. Enter credentials:
```
username: manager@liprisafaris.com
password: password123
```
4. Click "Execute"

**Copy the `access_token` from response!**

**Or using Postman on Phone:**
```
POST http://YOUR_IP:8000/api/v1/auth/login
Body (x-www-form-urlencoded):
  username: manager@liprisafaris.com
  password: password123
```

---

### Test 2: View Your Fleet

**In Swagger UI:**
1. Click the "Authorize" button at top
2. Paste your token
3. Click `GET /api/v1/vehicles/`
4. Click "Try it out" → "Execute"

**In Postman:**
```
GET http://YOUR_IP:8000/api/v1/vehicles/
Headers:
  Authorization: Bearer YOUR_ACCESS_TOKEN_HERE
```

You should see list of vehicles!

---

### Test 3: Simulate Vehicle Sensor Data (The Fun Part!)

**Create a Python script on your phone** (using Pydroid 3 app or Termux):

```python
# save as: simulate_sensor.py
import requests
import time
import random

API_URL = "http://YOUR_COMPUTER_IP:8000"

def send_sensor_data():
    """Simulate OBD-II device sending data"""
    
    # Simulate different driving scenarios
    scenarios = {
        "idle": {
            "engine_rpm": random.uniform(800, 1000),
            "vehicle_speed": 0,
            "throttle_position": 0,
            "engine_load": random.uniform(10, 20)
        },
        "city_driving": {
            "engine_rpm": random.uniform(1500, 2500),
            "vehicle_speed": random.uniform(20, 60),
            "throttle_position": random.uniform(20, 50),
            "engine_load": random.uniform(30, 60)
        },
        "highway": {
            "engine_rpm": random.uniform(2000, 3000),
            "vehicle_speed": random.uniform(80, 120),
            "throttle_position": random.uniform(40, 70),
            "engine_load": random.uniform(50, 80)
        }
    }
    
    # Choose random scenario
    scenario = random.choice(list(scenarios.keys()))
    data = scenarios[scenario]
    
    # Add other sensor data
    sensor_data = {
        "vehicle_id": 1,  # First vehicle in database
        "engine_rpm": data["engine_rpm"],
        "vehicle_speed": data["vehicle_speed"],
        "throttle_position": data["throttle_position"],
        "engine_coolant_temp": random.uniform(85, 95),
        "engine_load": data["engine_load"],
        "fuel_level": random.uniform(30, 90),
        "latitude": -1.286389 + random.uniform(-0.01, 0.01),  # Nairobi area
        "longitude": 36.817223 + random.uniform(-0.01, 0.01),
        "battery_voltage": random.uniform(12.2, 13.8),
        "ecu_serial": "ECU1000001",  # Same serial = no part swap
        "engine_serial": "ENG1000001",
        "transmission_serial": "TRANS1000001"
    }
    
    # Send to API
    response = requests.post(
        f"{API_URL}/api/v1/sensors/",
        json=sensor_data
    )
    
    print(f"✅ Sent {scenario} data: {response.status_code}")
    return response.json()

# Send data every 30 seconds (simulating real vehicle)
while True:
    try:
        result = send_sensor_data()
        print(f"   ID: {result['id']}, Time: {result['timestamp']}")
        time.sleep(30)  # Wait 30 seconds
    except KeyboardInterrupt:
        print("\n👋 Stopped simulation")
        break
    except Exception as e:
        print(f"❌ Error: {e}")
        time.sleep(5)
```

**Run it:**
```bash
python simulate_sensor.py
```

Watch sensor data flowing into your database!

---

### Test 4: Trigger ML Predictions

**In Swagger UI or Postman:**

```
POST http://YOUR_IP:8000/api/v1/vehicles/1/predict
Headers:
  Authorization: Bearer YOUR_TOKEN
```

Response will show predicted failures:
```json
[
  {
    "component": "brake_pads",
    "failure_probability": 0.78,
    "days_until_failure": 14,
    "severity": "high",
    "recommended_action": "URGENT: Replace brake pads...",
    "estimated_cost": 8000
  }
]
```

---

### Test 5: Simulate Part-Swap Attack (Security Test!)

**Send sensor data with DIFFERENT serial number:**

```python
# Modified sensor data (FRAUD ATTEMPT!)
fraud_data = {
    "vehicle_id": 1,
    "engine_rpm": 2000,
    "vehicle_speed": 60,
    "ecu_serial": "ECU999999",  # ⚠️ DIFFERENT! (Swapped part)
    "engine_serial": "ENG1000001",  # Original
    "battery_voltage": 12.5
}

response = requests.post(
    f"{API_URL}/api/v1/sensors/",
    json=fraud_data
)
```

**The system should detect this!**

Check console for alert:
```
⚠️ PART SWAP DETECTED!
Vehicle: 1
Component: ECU
Old serial: ECU1000001
New serial: ECU999999
Action: M-Pesa deposit held, WhatsApp alert sent
```

---

### Test 6: Test M-Pesa Payment (Sandbox Mode)

**Get M-Pesa Sandbox Credentials:**
1. Go to: https://developer.safaricom.co.ke
2. Create account
3. Get test credentials
4. Use test phone number: `254708374149`

**Trigger STK Push from phone:**
```
POST http://YOUR_IP:8000/api/v1/mpesa/stk-push
Body (JSON):
{
  "phone_number": "254708374149",
  "amount": 1500,
  "account_reference": "TEST001",
  "transaction_desc": "Test Payment"
}
```

You'll get M-Pesa prompt on test number!

---

## Part 5: Advanced Phone Testing

### Test WhatsApp Alerts

**Setup Twilio Sandbox:**
1. Get Twilio account: https://www.twilio.com
2. Enable WhatsApp sandbox
3. Send "join [sandbox-code]" to Twilio number
4. Test alert:

```python
from app.services.notifications import notification_service

notification_service.send_prediction_alert(
    phone="YOUR_WHATSAPP_NUMBER",
    vehicle_reg="KDA 123X",
    component="brake_pads",
    severity="critical",
    days_until=7,
    channel="whatsapp"
)
```

---

### Test SMS Alerts

**Setup Africa's Talking:**
1. Sign up: https://africastalking.com
2. Get sandbox credentials
3. Test SMS:

```python
from app.services.notifications import SMSService

sms = SMSService()
result = sms.send_sms(
    phone_number="+254YOUR_NUMBER",
    message="FleetGuard Alert: Brake pads need replacement in 7 days!"
)
print(result)
```

---

## Part 6: Mobile-Friendly Dashboard Testing

### Create Quick Mobile Dashboard

Create `test_mobile.html`:

```html
<!DOCTYPE html>
<html>
<head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>FleetGuard Mobile Test</title>
    <style>
        body { 
            font-family: Arial; 
            margin: 20px;
            background: #f5f5f5;
        }
        .card {
            background: white;
            padding: 15px;
            margin: 10px 0;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        button {
            background: #0084ff;
            color: white;
            border: none;
            padding: 12px 20px;
            border-radius: 6px;
            font-size: 16px;
            width: 100%;
            margin: 5px 0;
        }
        .status { 
            padding: 8px;
            border-radius: 4px;
            margin: 10px 0;
        }
        .critical { background: #ffebee; color: #c62828; }
        .high { background: #fff3e0; color: #e65100; }
        .good { background: #e8f5e9; color: #2e7d32; }
    </style>
</head>
<body>
    <h2>🚗 FleetGuard Mobile</h2>
    
    <div class="card">
        <h3>Quick Actions</h3>
        <button onclick="login()">Login</button>
        <button onclick="getVehicles()">View Fleet</button>
        <button onclick="sendSensorData()">Send Sensor Data</button>
        <button onclick="runPredictions()">Run Predictions</button>
    </div>
    
    <div id="results"></div>
    
    <script>
        const API = 'http://YOUR_COMPUTER_IP:8000';
        let token = '';
        
        async function login() {
            const formData = new URLSearchParams();
            formData.append('username', 'manager@liprisafaris.com');
            formData.append('password', 'password123');
            
            const res = await fetch(`${API}/api/v1/auth/login`, {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            token = data.access_token;
            showResult('✅ Logged in!');
        }
        
        async function getVehicles() {
            const res = await fetch(`${API}/api/v1/vehicles/`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const vehicles = await res.json();
            showResult(`🚗 ${vehicles.length} vehicles found!`);
        }
        
        async function sendSensorData() {
            const data = {
                vehicle_id: 1,
                engine_rpm: Math.random() * 2000 + 1000,
                vehicle_speed: Math.random() * 100,
                battery_voltage: 12.5
            };
            
            const res = await fetch(`${API}/api/v1/sensors/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            showResult('✅ Sensor data sent!');
        }
        
        async function runPredictions() {
            const res = await fetch(`${API}/api/v1/vehicles/1/predict`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const predictions = await res.json();
            
            let html = '<div class="card"><h3>Predictions</h3>';
            predictions.forEach(p => {
                const cls = p.severity === 'critical' ? 'critical' : 
                           p.severity === 'high' ? 'high' : 'good';
                html += `<div class="status ${cls}">
                    ${p.component}: ${p.days_until_failure} days (${p.severity})
                </div>`;
            });
            html += '</div>';
            document.getElementById('results').innerHTML = html;
        }
        
        function showResult(msg) {
            document.getElementById('results').innerHTML = 
                `<div class="card">${msg}</div>`;
        }
    </script>
</body>
</html>
```

**Open on phone:** Save file, update IP, open in mobile browser!

---

## Part 7: Troubleshooting

### "Connection Refused"
- Check firewall: `sudo ufw allow 8000` (Linux)
- Verify IP address
- Ensure both phone and computer on same WiFi

### "401 Unauthorized"
- Token expired (30 min limit)
- Login again to get new token

### "Database connection error"
- Check PostgreSQL is running: `sudo systemctl status postgresql`
- Verify DATABASE_URL in .env

### Sensor data not appearing
- Check vehicle_id exists: `SELECT id FROM vehicles;`
- Verify JSON format
- Check API logs in terminal

---

## Part 8: Next Steps

Once phone testing works:

1. **Add real OBD-II device** - Test with actual ELM327 Bluetooth scanner
2. **Deploy to cloud** - Make accessible from anywhere
3. **Get first customer** - Show them the working demo
4. **Scale up** - Add more vehicles, more predictions

---

## 📊 Testing Checklist

- [ ] Database created and initialized
- [ ] Sample data seeded
- [ ] API accessible from phone browser
- [ ] Login successful, token received
- [ ] Vehicles list displayed
- [ ] Sensor data submitted successfully
- [ ] Predictions generated
- [ ] Part-swap detection works
- [ ] WhatsApp/SMS alerts tested
- [ ] M-Pesa sandbox payment tested
- [ ] Mobile dashboard working

**All checked?** You're ready for production testing! 🎉

---

## 💡 Pro Tips

1. **Use ngrok** for external access:
   ```bash
   ngrok http 8000
   # Get public URL like: https://abc123.ngrok.io
   ```

2. **Monitor logs** in real-time:
   ```bash
   tail -f /var/log/fleetguard/api.log
   ```

3. **Database queries** for debugging:
   ```sql
   -- See latest sensor data
   SELECT * FROM sensor_data ORDER BY timestamp DESC LIMIT 10;
   
   -- See active predictions
   SELECT * FROM predictions WHERE is_active = true;
   
   -- Check part-swap alerts
   SELECT * FROM alerts WHERE alert_type = 'part_swap';
   ```

Good luck testing! 📱🚗
