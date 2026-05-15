# FleetGuard AI 🚗🤖

**Predictive Maintenance & Parts Marketplace Platform for Kenyan Car Rental Agencies**

FleetGuard AI uses machine learning to predict vehicle component failures 7-30 days in advance, helping rental agencies avoid costly breakdowns and maximize fleet availability.

---

## 🎯 Key Features

### Core System
- **AI Failure Prediction**: ML-powered predictions for brake pads, oil, battery, tires, and more
- **Real-time Monitoring**: OBD-II sensor data ingestion and analysis
- **Health Scoring**: 0-100 health scores for each vehicle
- **Part-Swap Detection**: Detects unauthorized component replacement using serial number tracking

### Kenyan-Specific Integration
- **M-Pesa Daraja API**: Seamless STK Push payments for parts marketplace
- **WhatsApp Alerts**: Critical maintenance alerts via WhatsApp Business API
- **Africa's Talking SMS**: Backup SMS notifications for all alerts
- **Local Parts Marketplace**: 7% commission-based verified parts marketplace

### Business Intelligence
- **Fleet Dashboard**: Real-time fleet health overview
- **Cost Optimization**: Predictive maintenance scheduling to minimize downtime
- **Multi-tier Subscriptions**: Starter, Growth, and Enterprise plans

---

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Data Sources Layer                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │ OBD-II   │  │  Driver  │  │ Booking  │  │ Weather  │   │
│  │ Sensors  │  │ Reports  │  │ Records  │  │   API    │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│              Data Ingestion & Processing Layer               │
│          FastAPI + PostgreSQL + Redis + Celery              │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                  AI/ML Prediction Engine                     │
│        XGBoost + Random Forest + Rule-based Logic           │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│              Alert & Notification System                     │
│         WhatsApp (Twilio) + SMS (Africa's Talking)          │
└─────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- Python 3.9+
- PostgreSQL 14+
- Redis 6+
- Node.js 18+ (for frontend)

### Backend Setup

1. **Clone and navigate**
```bash
cd backend
```

2. **Create virtual environment**
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

3. **Install dependencies**
```bash
pip install -r requirements.txt
```

4. **Configure environment**
```bash
cp .env.example .env
# Edit .env with your credentials
```

5. **Initialize database**
```bash
# Create PostgreSQL database
createdb fleetguard

# Run migrations (or let FastAPI auto-create tables)
python -c "from app.utils.database import init_db; init_db()"
```

6. **Run the server**
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API will be available at: `http://localhost:8000`
API Documentation: `http://localhost:8000/api/docs`

---

## 🔑 API Configuration

### M-Pesa Daraja API Setup

1. **Get credentials** from [Safaricom Developer Portal](https://developer.safaricom.co.ke)
   - Consumer Key
   - Consumer Secret
   - Passkey
   - Shortcode

2. **Configure in .env**
```env
MPESA_ENVIRONMENT=sandbox  # or production
MPESA_CONSUMER_KEY=your_key
MPESA_CONSUMER_SECRET=your_secret
MPESA_SHORTCODE=174379
MPESA_PASSKEY=your_passkey
MPESA_CALLBACK_URL=https://yourdomain.com/api/v1/mpesa/callback
```

### Africa's Talking SMS Setup

1. **Sign up** at [Africa's Talking](https://africastalking.com)
2. **Get credentials**:
```env
AT_USERNAME=your_username
AT_API_KEY=your_api_key
AT_SENDER_ID=FLEETGUARD
```

### WhatsApp Business API (Twilio)

1. **Create account** at [Twilio](https://www.twilio.com)
2. **Enable WhatsApp** sandbox or get production access
```env
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
```

---

## 📊 Database Schema

### Core Tables
- **agencies**: Rental company information
- **users**: System users with role-based access
- **vehicles**: Fleet inventory
- **sensor_data**: Real-time OBD-II and GPS data
- **predictions**: ML-generated failure predictions
- **alerts**: Notification tracking
- **parts**: Marketplace inventory
- **part_orders**: Purchase transactions
- **maintenance_records**: Service history

---

## 🤖 ML Prediction Engine

### Components Monitored
1. **Brake Pads**: Mileage + braking patterns
2. **Engine Oil**: Time since service + temperature
3. **Battery**: Voltage + age
4. **Tires**: Mileage + driving speed patterns
5. **Air Filter**: Time + DTC codes

### Prediction Algorithm
```python
# Rule-based MVP (Phase 1)
probability = f(mileage, days_since_service, sensor_readings, usage_patterns)

# ML-based (Phase 2 - with historical data)
model = XGBoost(historical_failures, sensor_data, maintenance_records)
```

### Health Score Calculation
```
Health Score = 100 - Σ(severity_weight × failure_probability)
- Critical: 50 points
- High: 35 points
- Medium: 15 points
- Low: 5 points
```

---

## 💰 Monetization Model

### Subscription Tiers

| Tier | Fleet Size | Monthly Cost | Features |
|------|------------|--------------|----------|
| **Starter** | 1-5 vehicles | KES 5,000 | Basic predictions, WhatsApp alerts |
| **Growth** | 6-20 vehicles | KES 15,000 | + Parts marketplace, SMS, API access |
| **Enterprise** | 21+ vehicles | KES 35,000 | + Custom integrations, priority support |

### Additional Revenue
- **Parts Commission**: 7% on marketplace transactions
- **Hardware Sales**: OBD-II devices (KES 3,000 markup)
- **Data Licensing**: Anonymized fleet data to insurers
- **White-Label**: Enterprise licensing

---

## 🔌 API Endpoints

### Authentication
```
POST   /api/v1/auth/register    - Register new user
POST   /api/v1/auth/login       - Login and get JWT token
GET    /api/v1/auth/me          - Get current user info
```

### Vehicles
```
POST   /api/v1/vehicles/                   - Add vehicle
GET    /api/v1/vehicles/                   - List vehicles
GET    /api/v1/vehicles/{id}               - Get vehicle details
POST   /api/v1/vehicles/{id}/predict       - Run predictions
GET    /api/v1/vehicles/fleet-summary      - Dashboard stats
```

### Sensors
```
POST   /api/v1/sensors/                    - Ingest sensor data
GET    /api/v1/sensors/vehicle/{id}        - Get vehicle sensor history
GET    /api/v1/sensors/vehicle/{id}/latest - Latest reading
```

### Predictions
```
GET    /api/v1/predictions/                - List predictions
GET    /api/v1/predictions/{id}            - Prediction details
POST   /api/v1/predictions/{id}/acknowledge - Mark as seen
POST   /api/v1/predictions/{id}/resolve     - Mark as fixed
POST   /api/v1/predictions/{id}/send-alert  - Send alert
```

### Parts Marketplace
```
GET    /api/v1/parts/              - Search parts
POST   /api/v1/parts/orders        - Create order
GET    /api/v1/parts/orders        - List orders
POST   /api/v1/parts/orders/{id}/pay - Initiate M-Pesa payment
```

### M-Pesa
```
POST   /api/v1/mpesa/callback      - Payment callback
POST   /api/v1/mpesa/stk-push      - Manual STK Push
GET    /api/v1/mpesa/query/{id}    - Check payment status
```

---

## 🚢 Deployment

### Option 1: Render.com (Recommended)

1. **Create Render account**
2. **Deploy Backend**:
   - New Web Service
   - Connect GitHub repo
   - Build Command: `pip install -r backend/requirements.txt`
   - Start Command: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   
3. **Add PostgreSQL**:
   - New PostgreSQL database
   - Copy connection string to `DATABASE_URL`

4. **Add Redis**:
   - Use external Redis (Upstash or Redis Cloud)

### Option 2: Railway.app

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and deploy
railway login
railway init
railway up
```

### Option 3: DigitalOcean App Platform

1. Connect GitHub repository
2. Configure build settings
3. Add managed PostgreSQL database
4. Deploy

---

## 🧪 Testing

### Manual API Testing

1. **Create Agency**
```bash
curl -X POST http://localhost:8000/api/v1/agencies/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Lipri Safaris",
    "email": "info@liprisafaris.com",
    "phone": "+254712345678",
    "location": "Nairobi"
  }'
```

2. **Register User**
```bash
curl -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "manager@liprisafaris.com",
    "password": "secure123",
    "full_name": "John Doe",
    "phone": "+254712345678",
    "role": "manager",
    "agency_id": 1
  }'
```

3. **Login**
```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=manager@liprisafaris.com&password=secure123"
```

---

## 📱 WhatsApp Alert Format

```
🚨 *FleetGuard Alert: CRITICAL Priority*

*Vehicle:* KDA 123X
*Component:* Brake Pads
*Estimated Failure:* 7 days

*Action Required:*
Schedule maintenance immediately to avoid 
breakdown and costly repairs.

View full details in your FleetGuard dashboard.
```

---

## 🔐 Security Best Practices

1. **Environment Variables**: Never commit `.env` to version control
2. **JWT Secrets**: Use strong random strings (32+ characters)
3. **M-Pesa Credentials**: Store securely, rotate regularly
4. **Database**: Enable SSL in production
5. **API Rate Limiting**: Implement with Redis
6. **HTTPS**: Always use HTTPS in production

---

## 🐛 Troubleshooting

### "Failed to get M-Pesa access token"
- Check consumer key/secret are correct
- Verify environment (sandbox vs production)
- Check Safaricom API status

### "Database connection refused"
- Ensure PostgreSQL is running
- Verify `DATABASE_URL` format
- Check firewall rules

### "WhatsApp messages not sending"
- Verify Twilio credentials
- Check phone number format (+254...)
- Ensure sandbox is enabled or production approved

---

## 📈 Roadmap

### Phase 1 (MVP - Current)
- ✅ Core prediction engine
- ✅ M-Pesa integration
- ✅ WhatsApp/SMS alerts
- ✅ Parts marketplace

### Phase 2 (3 months)
- [ ] Frontend dashboard (Next.js)
- [ ] Mobile app (React Native)
- [ ] Advanced ML models with historical data
- [ ] Insurance partner integrations

### Phase 3 (6 months)
- [ ] Dynamic pricing engine
- [ ] Cross-border automation
- [ ] Micro-insurance risk pool
- [ ] Driver vetting marketplace

---

## 🤝 Contributing

This is a production system for Kenyan car rental agencies. Contributions welcome via pull requests.

---

## 📞 Support

- **Email**: support@fleetguard.ai
- **WhatsApp**: +254712345678
- **Documentation**: https://docs.fleetguard.ai

---

## 📄 License

Proprietary - FleetGuard AI © 2024

---

## 🙏 Acknowledgments

- Built for Kenyan car rental agencies facing fraud and maintenance challenges
- Integrated with local payment systems (M-Pesa, Africa's Talking)
- Inspired by research showing 40% downtime reduction potential

---

**Built with ❤️ in Kenya 🇰🇪**
