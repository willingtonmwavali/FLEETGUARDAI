# FleetGuard AI Dashboard - Setup & Usage Guide

## 🎯 Overview

This is a complete, production-ready SaaS dashboard for FleetGuardAI predictive maintenance platform. It features:

- **Clean, Modern UI** - Dark theme with intuitive navigation
- **Real-time Monitoring** - Live vehicle health metrics
- **Fleet Overview** - Summary cards with key statistics
- **Alert Management** - Organized alert viewing with severity levels
- **Responsive Design** - Works on desktop, tablet, and mobile
- **Mock Data** - Pre-populated with realistic demo data

---

## 🚀 Quick Start (5 Minutes)

### Option 1: Backend Only (API Testing)

1. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

2. **Start the backend:**
   ```bash
   python live_backend.py
   ```

3. **Verify API is running:**
   - Open browser: `http://localhost:8001/health`
   - Should see: `{"status": "healthy", ...}`

4. **Test API endpoints:**
   ```bash
   python test_dashboard_api.py
   ```

### Option 2: Full Stack (Backend + Frontend)

**Terminal 1 - Backend:**
```bash
cd /path/to/fleetguard
python live_backend.py
# API running on http://localhost:8001
```

**Terminal 2 - Frontend:**
```bash
cd frontend
npm install  # First time only
npm run dev
# Frontend running on http://localhost:3000
```

3. **Open in browser:**
   - Home page: `http://localhost:3000`
   - Dashboard: `http://localhost:3000/dashboard`

---

## 📊 Dashboard Features

### 1. Overview Tab
- **Statistics Cards**: Total vehicles, average health, critical alerts
- **Health Distribution Chart**: Visual breakdown of fleet condition
- **Recent Alerts**: Latest 5 alerts with severity indicators

### 2. Vehicles Tab
- **Fleet Cards**: Individual vehicle health with status badges
- **Health Progress Bars**: Visual indicator of vehicle condition
- **Quick Stats**: Mileage and alert count per vehicle
- **Expandable Details**: Click card for more information

### 3. Alerts Tab
- **All Alerts**: Comprehensive list of all system alerts
- **Severity Filtering**: Color-coded by severity (high/medium/low)
- **Timeline**: Organized chronologically with dates
- **Vehicle Tracking**: Reference vehicle ID for each alert

---

## 🔌 API Endpoints

### Dashboard Endpoints
```
GET /api/v1/dashboard/summary
→ Fleet overview statistics

GET /api/v1/dashboard/vehicles
→ List all vehicles with health metrics

GET /api/v1/dashboard/alerts
→ All system alerts

GET /api/v1/dashboard/alerts/{vehicle_id}
→ Alerts for specific vehicle
```

### Vehicle Endpoints
```
GET /api/v1/vehicles/
→ List all vehicles

GET /api/v1/vehicles/{vehicle_id}
→ Get vehicle details

POST /api/v1/vehicles/
→ Create new vehicle

POST /api/v1/vehicles/{vehicle_id}/predict
→ Get failure predictions
```

### Sample Response
```json
{
  "summary": {
    "total_vehicles": 3,
    "active_vehicles": 2,
    "maintenance_vehicles": 1,
    "average_health_score": 78.3,
    "critical_alerts": 1,
    "total_alerts": 3
  }
}
```

---

## 🎨 UI Components

### Color Scheme
- **Excellent (90%+)**: Green `#10b981`
- **Good (80-90%)**: Blue `#3b82f6`
- **Fair (60-80%)**: Amber `#f59e0b`
- **Poor (<60%)**: Red `#ef4444`

### Severity Levels
- **High**: Red - Immediate action required
- **Medium**: Amber - Schedule soon
- **Low**: Blue - For reference

---

## 📦 Demo Data Included

### Vehicles
1. **KDA 123X** - Toyota Land Cruiser
   - Health: 78%
   - Status: Active
   - Mileage: 45,000 km

2. **KDB 456Y** - Toyota Hilux
   - Health: 92%
   - Status: Active
   - Mileage: 25,000 km

3. **KDC 789Z** - Nissan Navara
   - Health: 65%
   - Status: Maintenance
   - Mileage: 68,000 km

### Sample Alerts
- Brake pads maintenance (High)
- Engine oil change (Medium)
- Maintenance completed (Low)

---

## 🔄 Integration with Backend

The frontend automatically:
1. Connects to API on page load
2. Fetches dashboard summary
3. Loads vehicle list
4. Retrieves alerts
5. Auto-refreshes every 30 seconds

To change API URL, edit in `frontend/app/dashboard/page.tsx`:
```javascript
const API_URL = 'http://localhost:8001';
```

---

## 🧪 Testing

### Manual Testing Checklist
- [ ] Homepage loads correctly
- [ ] Dashboard button navigates to dashboard
- [ ] Overview tab shows all statistics
- [ ] Vehicles tab displays all 3 vehicles
- [ ] Alerts tab shows all alerts
- [ ] Clicking vehicle card expands details
- [ ] Tab navigation works smoothly
- [ ] Responsive on mobile view
- [ ] No console errors

### Automated Testing
```bash
# Backend API tests
python test_dashboard_api.py

# Frontend build check
cd frontend && npm run build
```

---

## 🚀 Deployment

### Backend (Python)
1. **Deploy to Render:**
   - Push to GitHub
   - Connect to Render
   - Set start command: `python live_backend.py`
   - Update API URL in frontend

### Frontend (Next.js)
1. **Deploy to Vercel:**
   - Push to GitHub
   - Connect to Vercel
   - Auto-deploys on push

---

## 🔒 Security Notes

Current implementation uses:
- ✅ CORS enabled for development
- ✅ Demo authentication (no real auth)
- ❌ Not suitable for production without:
  - JWT authentication
  - Database integration
  - Input validation
  - Rate limiting

---

## 💡 Customization

### Add More Vehicles
Edit `live_backend.py`:
```python
vehicles = [
    {...existing},
    {
        "id": 4,
        "reg": "NEW 001X",
        "make": "Brand",
        "model": "Model",
        "health": 85,
        "mileage": 30000,
        "status": "active",
        "last_service": "2024-02-28"
    }
]
```

### Change Colors
Edit `frontend/app/dashboard/page.tsx`:
```javascript
const getHealthColor = (score) => {
    if (score >= 90) return '#YourColor';
    // ... customize thresholds
};
```

### Add New Metrics
Add endpoint in `live_backend.py`:
```python
@app.get("/api/v1/dashboard/custom")
async def custom_metric():
    return {"data": "value"}
```

---

## 📞 Troubleshooting

### Dashboard won't load
- Check backend is running: `http://localhost:8001/health`
- Check frontend is running: `http://localhost:3000`
- Check browser console for errors

### API errors
- Verify backend port (8001 by default)
- Check firewall allows localhost connections
- Run `test_dashboard_api.py` for detailed diagnostics

### Styling issues
- Clear browser cache (Ctrl+Shift+R)
- Restart frontend: `npm run dev`

---

## 📚 File Structure

```
fleetguard/
├── live_backend.py           ← FastAPI backend
├── test_dashboard_api.py     ← API testing script
├── requirements.txt          ← Python dependencies
├── frontend/
│   ├── app/
│   │   ├── page.tsx          ← Home page
│   │   ├── layout.tsx        ← Root layout
│   │   └── dashboard/
│   │       └── page.tsx      ← Dashboard page
│   ├── package.json
│   └── next.config.js
└── README_DASHBOARD.md       ← This file
```

---

## 🎓 What You've Built

This dashboard demonstrates:
- ✅ Full-stack development (FastAPI + Next.js)
- ✅ Real-time data fetching
- ✅ Responsive UI design
- ✅ RESTful API design
- ✅ Component-based architecture
- ✅ Error handling & loading states
- ✅ Data visualization

**Perfect for portfolio/interviews!**

---

## ✨ Next Steps

1. **Add more features:**
   - Export to CSV
   - Email notifications
   - Schedule maintenance
   - Parts marketplace integration

2. **Deploy to production:**
   - Use real database (PostgreSQL)
   - Add authentication
   - Deploy frontend & backend
   - Configure SSL/TLS

3. **Integrate real data:**
   - Connect OBD-II devices
   - Import vehicle data
   - Add actual maintenance history

---

**Happy monitoring! 🚗✨**
