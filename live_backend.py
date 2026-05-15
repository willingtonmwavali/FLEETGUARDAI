from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import datetime
import uvicorn
import os
import sys
from dotenv import load_dotenv

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

# Load environment variables
load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request models
class LoginRequest(BaseModel):
    username: str
    password: str

class VehicleCreate(BaseModel):
    reg: str
    make: str
    model: str
    health: int = 80
    mileage: int = 0

# In-memory database
vehicles = [
    {"id": 1, "reg": "KDA 123X", "make": "Toyota", "model": "Land Cruiser", "health": 78, "mileage": 45000, "status": "active", "last_service": "2024-01-15"},
    {"id": 2, "reg": "KDB 456Y", "make": "Toyota", "model": "Hilux", "health": 92, "mileage": 25000, "status": "active", "last_service": "2024-02-10"},
    {"id": 3, "reg": "KDC 789Z", "make": "Nissan", "model": "Navara", "health": 65, "mileage": 68000, "status": "maintenance", "last_service": "2023-12-20"},
]

# Sample alerts
alerts = [
    {"id": 1, "vehicle_id": 1, "type": "warning", "component": "brake_pads", "message": "Brake pads need replacement in 15 days", "severity": "high", "created_at": "2024-02-28"},
    {"id": 2, "vehicle_id": 3, "type": "alert", "component": "engine_oil", "message": "Engine oil change recommended", "severity": "medium", "created_at": "2024-02-27"},
    {"id": 3, "vehicle_id": 2, "type": "info", "component": "maintenance", "message": "Scheduled maintenance completed", "severity": "low", "created_at": "2024-02-26"},
]

# ============ HEALTH & ROOT ============
@app.get("/")
def root():
    return {"message": "FleetGuard AI API is running!"}

@app.get("/health")
def health():
    return {"status": "healthy", "timestamp": str(datetime.now())}

# ============ AUTHENTICATION ============
@app.post("/api/v1/auth/login")
async def login(request: Request):
    try:
        body = await request.json()
        username = body.get('username', 'test')
        password = body.get('password', 'test')
        print(f"✅ Login attempt: {username}")
    except:
        username = 'test'
        password = 'test'
    
    return {
        "access_token": "demo_token_" + str(int(datetime.now().timestamp())),
        "token_type": "bearer"
    }

@app.post("/api/v1/auth/register")
async def register(request: Request):
    return {"message": "User registered", "user_id": 2, "access_token": "demo_token"}

@app.get("/api/v1/auth/me")
async def get_me():
    return {"id": 1, "email": "demo@fleetguard.com", "name": "Demo User"}

# ============ VEHICLES ============
@app.get("/api/v1/vehicles/")
def get_vehicles():
    return vehicles

@app.get("/api/v1/vehicles/{vehicle_id}")
def get_vehicle(vehicle_id: int):
    for v in vehicles:
        if v["id"] == vehicle_id:
            return v
    raise HTTPException(status_code=404, detail="Vehicle not found")

@app.post("/api/v1/vehicles/")
def create_vehicle(vehicle: VehicleCreate):
    new_id = max([v["id"] for v in vehicles]) + 1 if vehicles else 1
    new_vehicle = {
        "id": new_id,
        "reg": vehicle.reg,
        "make": vehicle.make,
        "model": vehicle.model,
        "health": vehicle.health,
        "mileage": vehicle.mileage
    }
    vehicles.append(new_vehicle)
    print(f"✅ Vehicle added: {new_vehicle}")
    return new_vehicle

@app.delete("/api/v1/vehicles/{vehicle_id}")
def delete_vehicle(vehicle_id: int):
    global vehicles
    for i, v in enumerate(vehicles):
        if v["id"] == vehicle_id:
            vehicles.pop(i)
            return {"message": "Vehicle deleted"}
    raise HTTPException(status_code=404, detail="Vehicle not found")

# ============ AI PREDICTIONS ============
@app.post("/api/v1/vehicles/{vehicle_id}/predict")
def predict(vehicle_id: int):
    # Find the vehicle to get its mileage
    vehicle = None
    for v in vehicles:
        if v["id"] == vehicle_id:
            vehicle = v
            break
    
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    mileage = vehicle.get("mileage", 0)
    
    # Calculate predictions based on mileage
    brake_risk = min(mileage / 80000, 0.95)
    oil_risk = min(mileage / 100000, 0.90)
    battery_risk = min(mileage / 120000, 0.85)
    tire_risk = min(mileage / 60000, 0.95)
    
    predictions = [
        {
            "component": "brake_pads",
            "probability": round(brake_risk, 2),
            "days": max(1, int((1 - brake_risk) * 90)),
            "severity": "high" if brake_risk > 0.7 else "medium",
            "cost": 8000,
            "recommended_action": "Replace brake pads and inspect rotors"
        },
        {
            "component": "engine_oil",
            "probability": round(oil_risk, 2),
            "days": max(1, int((1 - oil_risk) * 180)),
            "severity": "medium" if oil_risk > 0.5 else "low",
            "cost": 3500,
            "recommended_action": "Change engine oil and oil filter"
        },
        {
            "component": "battery",
            "probability": round(battery_risk, 2),
            "days": max(1, int((1 - battery_risk) * 365)),
            "severity": "low" if battery_risk < 0.5 else "medium",
            "cost": 12000,
            "recommended_action": "Test battery and replace if necessary"
        },
        {
            "component": "tires",
            "probability": round(tire_risk, 2),
            "days": max(1, int((1 - tire_risk) * 120)),
            "severity": "high" if tire_risk > 0.7 else "medium",
            "cost": 25000,
            "recommended_action": "Inspect tires and consider rotation or replacement"
        },
    ]
    
    print(f"🤖 Predictions for vehicle {vehicle_id}: {len(predictions)} predictions")
    return predictions

# ============ WHATSAPP ALERTS ============
@app.post("/api/v1/send-whatsapp-alert")
async def send_whatsapp_alert(request: Request):
    try:
        body = await request.json()
        phone = body.get('phone', '')
        vehicle = body.get('vehicle', '')
        component = body.get('component', '')
        days = body.get('days', 0)
        cost = body.get('cost', 0)
        
        print(f"📱 WhatsApp Alert Request:")
        print(f"   To: {phone}")
        print(f"   Vehicle: {vehicle}")
        print(f"   Component: {component}")
        print(f"   Days: {days}")
        print(f"   Cost: KES {cost}")
        
        # Try to send real WhatsApp if Twilio is configured
        twilio_sid = os.getenv('TWILIO_ACCOUNT_SID', '')
        twilio_token = os.getenv('TWILIO_AUTH_TOKEN', '')
        twilio_whatsapp = os.getenv('TWILIO_WHATSAPP_NUMBER', '')
        
        if twilio_sid and twilio_sid != 'ACxxxxxxxxxxxxx' and twilio_token and twilio_token != 'xxxxxxxxxxxxxxxxxx':
            try:
                from twilio.rest import Client
                client = Client(twilio_sid, twilio_token)
                
                message_body = f"🔧 FleetGuard Alert: {vehicle} needs {component} service in {days} days. Estimated cost: KES {cost}. Log in to dashboard to schedule maintenance."
                
                message = client.messages.create(
                    body=message_body,
                    from_=f'whatsapp:{twilio_whatsapp}',
                    to=f'whatsapp:{phone}'
                )
                print(f"✅ WhatsApp sent! SID: {message.sid}")
                return {"success": True, "message": "WhatsApp alert sent successfully", "sid": message.sid}
            except Exception as twilio_error:
                print(f"⚠️ Twilio error: {twilio_error}")
                return {"success": False, "error": f"Twilio error: {str(twilio_error)}"}
        else:
            print("⚠️ Twilio not configured - simulated alert only")
            return {"success": True, "message": "SIMULATED: WhatsApp alert would be sent here", "simulated": True}
            
    except Exception as e:
        print(f"❌ Error sending WhatsApp: {e}")
        return {"success": False, "error": str(e)}

# ============ AGENCY ENDPOINTS ============
@app.get("/api/v1/agencies/me")
async def get_agency():
    return {"id": 1, "name": "Demo Agency", "email": "demo@fleetguard.com"}

@app.post("/api/v1/agencies/")
async def create_agency():
    return {"id": 2, "name": "New Agency", "message": "Agency created"}

# ============ FLEET SUMMARY ============
@app.get("/api/v1/vehicles/fleet-summary")
async def fleet_summary():
    total = len(vehicles)
    avg_health = sum(v.get("health", 80) for v in vehicles) / total if total > 0 else 0
    return {
        "total_vehicles": total,
        "active_vehicles": total,
        "average_health_score": round(avg_health, 1),
        "critical_predictions": 0,
        "high_priority_predictions": 1
    }

# ============ DASHBOARD ENDPOINTS ============
@app.get("/api/v1/dashboard/summary")
async def dashboard_summary():
    total = len(vehicles)
    active = sum(1 for v in vehicles if v.get("status") == "active")
    avg_health = sum(v.get("health", 80) for v in vehicles) / total if total > 0 else 0
    critical_alerts = sum(1 for a in alerts if a.get("severity") == "high")
    
    return {
        "summary": {
            "total_vehicles": total,
            "active_vehicles": active,
            "maintenance_vehicles": total - active,
            "average_health_score": round(avg_health, 1),
            "critical_alerts": critical_alerts,
            "total_alerts": len(alerts)
        },
        "health_breakdown": {
            "excellent": sum(1 for v in vehicles if v.get("health", 0) >= 90),
            "good": sum(1 for v in vehicles if 80 <= v.get("health", 0) < 90),
            "fair": sum(1 for v in vehicles if 60 <= v.get("health", 0) < 80),
            "poor": sum(1 for v in vehicles if v.get("health", 0) < 60),
        }
    }

@app.get("/api/v1/dashboard/vehicles")
async def dashboard_vehicles():
    return [
        {
            "id": v["id"],
            "registration": v.get("reg", ""),
            "make": v.get("make", ""),
            "model": v.get("model", ""),
            "health_score": v.get("health", 80),
            "status": v.get("status", "active"),
            "mileage": v.get("mileage", 0),
            "last_service": v.get("last_service", ""),
            "alerts_count": sum(1 for a in alerts if a.get("vehicle_id") == v["id"])
        }
        for v in vehicles
    ]

@app.get("/api/v1/dashboard/alerts")
async def dashboard_alerts():
    return {
        "alerts": sorted(alerts, key=lambda x: x.get("created_at", ""), reverse=True),
        "total": len(alerts),
        "by_severity": {
            "high": sum(1 for a in alerts if a.get("severity") == "high"),
            "medium": sum(1 for a in alerts if a.get("severity") == "medium"),
            "low": sum(1 for a in alerts if a.get("severity") == "low"),
        }
    }

@app.get("/api/v1/dashboard/alerts/{vehicle_id}")
async def vehicle_alerts(vehicle_id: int):
    vehicle_alerts = [a for a in alerts if a.get("vehicle_id") == vehicle_id]
    return {
        "vehicle_id": vehicle_id,
        "alerts": sorted(vehicle_alerts, key=lambda x: x.get("created_at", ""), reverse=True)
    }

# ============ TEST ENDPOINT ============
@app.get("/api/test")
async def test():
    return {"message": "API is working!"}

if __name__ == "__main__":
    print("🚀 Starting FleetGuard AI Backend...")
    print("📍 Server running on http://0.0.0.0:8001")
    print("📡 API Docs available at http://localhost:8001/docs")
    uvicorn.run(app, host="0.0.0.0", port=8001)
