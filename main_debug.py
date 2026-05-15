from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from contextlib import asynccontextmanager
import os
import sys

print("1. Starting imports...")
load_dotenv()
print("2. Env loaded")

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("3. Lifespan startup")
    from app.utils.database import init_db
    init_db()
    print("? Database initialized")
    print("?? FleetGuard AI API is running")
    yield
    print("?? FleetGuard AI API shutting down")

print("4. Creating FastAPI app...")
app = FastAPI(
    title="FleetGuard AI API",
    description="Predictive Maintenance & Parts Marketplace for Kenyan Car Rental Agencies",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    lifespan=lifespan
)
print("5. App created")

# CORS configuration
origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
print("6. CORS added")

@app.get("/")
async def root():
    return {"message": "FleetGuard AI API", "version": "1.0.0", "status": "operational", "docs": "/api/docs"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

print("7. Importing routers...")
from app.api import vehicles, predictions, agencies, auth, parts, sensors, mpesa
print("8. Routers imported")

app.include_router(auth.router, prefix="/api/v1/auth", tags=["Authentication"])
app.include_router(agencies.router, prefix="/api/v1/agencies", tags=["Agencies"])
app.include_router(vehicles.router, prefix="/api/v1/vehicles", tags=["Vehicles"])
app.include_router(sensors.router, prefix="/api/v1/sensors", tags=["Sensors"])
app.include_router(predictions.router, prefix="/api/v1/predictions", tags=["Predictions"])
app.include_router(parts.router, prefix="/api/v1/parts", tags=["Parts Marketplace"])
app.include_router(mpesa.router, prefix="/api/v1/mpesa", tags=["M-Pesa Payments"])
print("9. All routers added!")

if __name__ == "__main__":
    print("10. Starting uvicorn...")
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
    print("11. Server stopped")
