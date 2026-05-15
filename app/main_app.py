"""
FleetGuard AI — Unified FastAPI Application
============================================
Single entrypoint that mounts all API routers from app/api/.
Replaces the duplicate main.py and live_backend.py mock servers.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import os
from dotenv import load_dotenv

load_dotenv()

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(
    title="FleetGuard AI API",
    description="Predictive maintenance, fraud detection, and fleet management for Kenyan rental agencies",
    version="2.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
)

# ---------------------------------------------------------------------------
# CORS — read allowed origins from env, default to localhost dev ports
# ---------------------------------------------------------------------------
cors_origins_raw = os.getenv("CORS_ORIGINS", "http://localhost:3000")
cors_origins = [o.strip() for o in cors_origins_raw.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Rate Limiting — prevent brute force and API abuse
# ---------------------------------------------------------------------------
from rate_limiter import rate_limit_middleware

app.middleware("http")(rate_limit_middleware)

# ---------------------------------------------------------------------------
# Security Headers
# ---------------------------------------------------------------------------
from fastapi import Request
from fastapi.responses import Response

@app.middleware("http")
async def security_headers(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

# ---------------------------------------------------------------------------
# Database — create tables on startup
# ---------------------------------------------------------------------------
from app.utils.database import init_db

@app.on_event("startup")
async def startup():
    init_db()

# ---------------------------------------------------------------------------
# Mount API routers
# ---------------------------------------------------------------------------
from app.api.auth import router as auth_router
from app.api.vehicles import router as vehicles_router
from app.api.sensors import router as sensors_router
from app.api.predictions import router as predictions_router
from app.api.parts import router as parts_router
from app.api.agencies import router as agencies_router
from app.api.mpesa import router as mpesa_router

app.include_router(auth_router, prefix="/api/v1/auth", tags=["Authentication"])
app.include_router(vehicles_router, prefix="/api/v1/vehicles", tags=["Vehicles"])
app.include_router(sensors_router, prefix="/api/v1/sensors", tags=["Sensor Data"])
app.include_router(predictions_router, prefix="/api/v1/predictions", tags=["Predictions"])
app.include_router(parts_router, prefix="/api/v1/parts", tags=["Parts Marketplace"])
app.include_router(agencies_router, prefix="/api/v1/agencies", tags=["Agencies"])
app.include_router(mpesa_router, prefix="/api/v1/mpesa", tags=["M-Pesa Payments"])

# ---------------------------------------------------------------------------
# Health / Root
# ---------------------------------------------------------------------------
@app.get("/", tags=["Health"])
async def root():
    return {"message": "FleetGuard AI API is running!", "version": "2.0.0"}

@app.get("/health", tags=["Health"])
async def health():
    from datetime import datetime
    return {"status": "healthy", "timestamp": datetime.utcnow().isoformat()}

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    port = int(os.getenv("PORT", "8001"))
    uvicorn.run("app.main_app:app", host="0.0.0.0", port=port, reload=True)
