from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timedelta
import uvicorn

app = FastAPI(title="FleetGuard AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Sample data
vehicles_db = [
    {"id": 1, "registration_number": "KDA 123X", "make": "Toyota", "model": "Land Cruiser", "year": 2022, "current_mileage": 45000, "health_score": 92, "status": "active", "agency_id": 1},
    {"id": 2, "registration_number": "KDB 456Y", "make": "Toyota", "model": "Hilux", "year": 2023, "current_mileage": 25000, "health_score": 78, "status": "active", "agency_id": 1},
]

users_db = {
    "test@fleetguard.com": {"password": "test123", "id": 1, "name": "Test User"}
}

# Auth endpoints
class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/v1/auth/login")
async def login(request: LoginRequest):
    if request.username in users_db and users_db[request.username]["password"] == request.password:
        return {
            "access_token": "test_token_" + str(int(datetime.now().timestamp())),
            "token_type": "bearer"
        }
    raise HTTPException(status_code=401, detail="Invalid credentials")

@app.post("/api/v1/auth/register")
async def register(request: LoginRequest):
    return {"message": "User registered", "user_id": 2}

@app.get("/api/v1/auth/me")
async def get_me():
    return {"id": 1, "email": "test@fleetguard.com", "name": "Test User"}

# Vehicle endpoints
@app.get("/api/v1/vehicles/")
async def get_vehicles():
    return vehicles_db

@app.get("/api/v1/vehicles/{vehicle_id}")
async def get_vehicle(vehicle_id: int):
    for v in vehicles_db:
        if v["id"] == vehicle_id:
            return v
    raise HTTPException(status_code=404, detail="Vehicle not found")

@app.post("/api/v1/vehicles/{vehicle_id}/predict")
async def predict(vehicle_id: int):
    predictions = [
        {"component": "brake_pads", "failure_probability": 0.78, "days_until_failure": 20, "severity": "high", "recommended_action": "Replace brake pads and inspect rotors", "estimated_cost": 8000},
        {"component": "oil", "failure_probability": 0.45, "days_until_failure": 45, "severity": "medium", "recommended_action": "Change engine oil and oil filter", "estimated_cost": 3500},
        {"component": "battery", "failure_probability": 0.32, "days_until_failure": 73, "severity": "low", "recommended_action": "Test battery and replace if necessary", "estimated_cost": 12000},
        {"component": "tires", "failure_probability": 0.65, "days_until_failure": 30, "severity": "medium", "recommended_action": "Inspect tires and consider rotation", "estimated_cost": 25000},
    ]
    return predictions

@app.get("/api/v1/vehicles/fleet-summary")
async def fleet_summary():
    return {
        "total_vehicles": len(vehicles_db),
        "active_vehicles": len(vehicles_db),
        "average_health_score": 85,
        "critical_predictions": 0,
        "high_priority_predictions": 1
    }

# Agency endpoints
@app.get("/api/v1/agencies/me")
async def get_agency():
    return {"id": 1, "name": "Demo Agency", "email": "demo@fleetguard.com"}

@app.post("/api/v1/agencies/")
async def create_agency():
    return {"id": 2, "name": "New Agency", "message": "Agency created"}

# Health check
@app.get("/health")
async def health():
    return {"status": "healthy"}

@app.get("/")
async def root():
    return {"message": "FleetGuard AI API is running!", "status": "success"}

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8001)
