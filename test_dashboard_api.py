#!/usr/bin/env python3
"""
Test script to verify FleetGuard Dashboard API endpoints
Run after starting the backend: python test_dashboard_api.py
"""

import requests
import json
import sys
from typing import Dict, Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

API_BASE = "http://localhost:8001"

def test_endpoint(method: str, endpoint: str, data: Dict = None) -> Dict[str, Any]:
    """Test an API endpoint"""
    url = f"{API_BASE}{endpoint}"
    try:
        if method == "GET":
            response = requests.get(url)
        elif method == "POST":
            response = requests.post(url, json=data)
        
        print(f"✅ {method} {endpoint}")
        print(f"   Status: {response.status_code}")
        result = response.json()
        print(f"   Response: {json.dumps(result, indent=2)[:200]}...")
        return result
    except Exception as e:
        print(f"❌ {method} {endpoint}")
        print(f"   Error: {str(e)}")
        return {}

def main():
    print("🧪 Testing FleetGuard Dashboard API\n")
    print("=" * 60)
    
    # Health check
    print("\n📡 Health Check")
    test_endpoint("GET", "/health")
    
    # Dashboard Summary
    print("\n📊 Dashboard Endpoints")
    test_endpoint("GET", "/api/v1/dashboard/summary")
    test_endpoint("GET", "/api/v1/dashboard/vehicles")
    test_endpoint("GET", "/api/v1/dashboard/alerts")
    
    # Vehicles
    print("\n🚗 Vehicle Endpoints")
    test_endpoint("GET", "/api/v1/vehicles/")
    test_endpoint("GET", "/api/v1/vehicles/1")
    
    # Predictions
    print("\n🤖 Prediction Endpoints")
    test_endpoint("POST", "/api/v1/vehicles/1/predict")
    
    print("\n" + "=" * 60)
    print("✨ All tests completed!\n")
    print("💡 Frontend should connect to:")
    print(f"   API URL: {API_BASE}")
    print("   Endpoints: /api/v1/dashboard/*")

if __name__ == "__main__":
    main()
