# FleetGuard AI - Deployment Guide 🚀

## Production Deployment Options

### Option 1: Render.com (Recommended - Easiest)

#### Step 1: Prepare Repository
```bash
# Ensure all code is committed
git add .
git commit -m "Ready for deployment"
git push origin main
```

#### Step 2: Deploy Backend
1. Go to [render.com](https://render.com) and create account
2. Click "New +" → "Web Service"
3. Connect your GitHub repository
4. Configure:
   - **Name**: fleetguard-api
   - **Environment**: Python 3
   - **Build Command**: `cd backend && pip install -r requirements.txt`
   - **Start Command**: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Plan**: Starter ($7/month) or Free

#### Step 3: Add PostgreSQL Database
1. Click "New +" → "PostgreSQL"
2. Name: fleetguard-db
3. Plan: Starter ($7/month) or Free
4. Copy the "Internal Database URL"
5. Go to your web service → Environment
6. Add: `DATABASE_URL` = [paste database URL]

#### Step 4: Add Environment Variables
In your web service's Environment tab, add:
```
SECRET_KEY=[generate strong random string]
MPESA_CONSUMER_KEY=[your M-Pesa key]
MPESA_CONSUMER_SECRET=[your M-Pesa secret]
MPESA_SHORTCODE=[your shortcode]
MPESA_PASSKEY=[your passkey]
MPESA_CALLBACK_URL=https://fleetguard-api.onrender.com/api/v1/mpesa/callback
AT_USERNAME=[Africa's Talking username]
AT_API_KEY=[Africa's Talking API key]
TWILIO_ACCOUNT_SID=[Twilio SID]
TWILIO_AUTH_TOKEN=[Twilio token]
CORS_ORIGINS=https://your-frontend-domain.com
```

#### Step 5: Deploy
- Click "Manual Deploy" → "Deploy latest commit"
- Wait for build to complete (3-5 minutes)
- Your API will be live at: `https://fleetguard-api.onrender.com`

#### Step 6: Test API
```bash
curl https://fleetguard-api.onrender.com/health
```

---

### Option 2: Railway.app (Fast & Simple)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Initialize project
cd fleetguard-ai
railway init

# Link PostgreSQL
railway add --plugin postgresql

# Deploy
railway up

# Add environment variables
railway variables set MPESA_CONSUMER_KEY=your_key
# ... add all other env vars
```

---

### Option 3: DigitalOcean App Platform

#### Step 1: Create App
1. Go to [DigitalOcean](https://cloud.digitalocean.com)
2. Apps → Create App
3. Connect GitHub repo
4. Select branch: main

#### Step 2: Configure Backend
- **Source Directory**: `/backend`
- **Environment Variables**: Add all from .env.example
- **Build Command**: `pip install -r requirements.txt`
- **Run Command**: `uvicorn app.main:app --host 0.0.0.0 --port 8080`

#### Step 3: Add Database
- Click "Create Resource" → "Database"
- Select PostgreSQL
- Plan: Basic ($15/month)
- Copy connection string to `DATABASE_URL`

#### Step 4: Deploy
- Review and Create
- Wait 5-10 minutes for deployment
- Access at: `https://your-app.ondigitalocean.app`

---

### Option 4: AWS (Production-Grade)

#### Infrastructure Setup
```bash
# Install AWS CLI and EB CLI
pip install awsebcli

# Initialize Elastic Beanstalk
cd backend
eb init -p python-3.11 fleetguard-api

# Create environment
eb create fleetguard-prod

# Set environment variables
eb setenv DATABASE_URL=postgresql://... \
  MPESA_CONSUMER_KEY=... \
  # ... all other vars

# Deploy
eb deploy
```

#### RDS PostgreSQL Setup
1. Go to AWS Console → RDS
2. Create Database
3. Engine: PostgreSQL 14
4. Template: Production
5. Copy endpoint to DATABASE_URL

#### Redis Setup (ElastiCache)
1. AWS Console → ElastiCache
2. Create Redis cluster
3. Copy endpoint to REDIS_URL

---

## Post-Deployment Setup

### 1. Initialize Database
```bash
# SSH into your server or use Railway/Render shell
python seed_database.py
```

### 2. Test Critical Endpoints
```bash
# Health check
curl https://your-api.com/health

# Create test agency
curl -X POST https://your-api.com/api/v1/agencies/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Agency",
    "email": "test@example.com",
    "phone": "+254712345678"
  }'
```

### 3. Configure M-Pesa Callback
1. Go to [Safaricom Developer Portal](https://developer.safaricom.co.ke)
2. Navigate to your app
3. Set Callback URL: `https://your-api.com/api/v1/mpesa/callback`
4. Test with STK Push

### 4. Setup Monitoring

#### Render.com
- Built-in metrics available in dashboard
- Set up email alerts for downtime

#### Sentry (Error Tracking)
```bash
pip install sentry-sdk[fastapi]
```

Add to `app/main.py`:
```python
import sentry_sdk
sentry_sdk.init(dsn="your-sentry-dsn")
```

---

## Database Backups

### Automated Backups (Render)
- Included automatically with paid PostgreSQL plans
- 7-day retention

### Manual Backup
```bash
# From your local machine
pg_dump -h your-db-host -U your-user -d fleetguard > backup.sql

# Restore
psql -h your-db-host -U your-user -d fleetguard < backup.sql
```

---

## SSL/HTTPS

All recommended platforms provide free SSL certificates automatically:
- Render.com: Automatic Let's Encrypt
- Railway: Automatic
- DigitalOcean: Automatic
- AWS: Use AWS Certificate Manager

---

## Custom Domain Setup

### Render.com
1. Settings → Custom Domain
2. Add domain: `api.fleetguard.ai`
3. Add CNAME record in your DNS:
   ```
   CNAME api -> fleetguard-api.onrender.com
   ```
4. Wait for SSL provisioning (5-10 minutes)

### Railway
```bash
railway domain add api.fleetguard.ai
```
Then add CNAME as instructed.

---

## Scaling Considerations

### Vertical Scaling (More Resources)
- **Render**: Upgrade plan (Standard $25/mo, Pro $85/mo)
- **Railway**: Auto-scales with usage
- **DigitalOcean**: Resize app (up to 8GB RAM)

### Horizontal Scaling (Multiple Instances)
```python
# Add to app/main.py for load balancing
from fastapi.middleware.trustedhost import TrustedHostMiddleware

app.add_middleware(
    TrustedHostMiddleware, 
    allowed_hosts=["api.fleetguard.ai", "*.onrender.com"]
)
```

### Database Connection Pooling
Already configured in `app/utils/database.py`:
```python
pool_size=10,
max_overflow=20
```

---

## Production Checklist

- [ ] All environment variables set
- [ ] Database initialized with seed data
- [ ] M-Pesa callback URL configured
- [ ] Africa's Talking SMS tested
- [ ] WhatsApp notifications tested
- [ ] SSL certificate active
- [ ] Custom domain configured
- [ ] Backup strategy in place
- [ ] Monitoring/alerts configured
- [ ] Error tracking (Sentry) setup
- [ ] CORS origins restricted to production domains
- [ ] Rate limiting enabled
- [ ] API documentation accessible

---

## Troubleshooting

### 502 Bad Gateway
- Check if app is running: `railway logs` or Render dashboard
- Verify PORT environment variable
- Check database connection

### M-Pesa Callbacks Failing
- Verify callback URL is publicly accessible (not localhost)
- Check MPESA_CALLBACK_URL environment variable
- Test with ngrok for local development:
  ```bash
  ngrok http 8000
  # Use ngrok URL for callback
  ```

### Database Connection Issues
- Verify DATABASE_URL format
- Check if database is in same region as app
- Ensure SSL mode if required: `?sslmode=require`

### High Response Times
- Add Redis caching
- Enable database connection pooling
- Upgrade server resources
- Add CDN for static assets

---

## Cost Estimates

### Render.com (Recommended for MVP)
- Web Service (Starter): $7/month
- PostgreSQL (Starter): $7/month
- **Total: $14/month**

### Railway.app
- Pay-as-you-go: ~$10-20/month for small fleet
- No commitment

### DigitalOcean
- App Platform (Basic): $12/month
- Managed PostgreSQL: $15/month
- **Total: $27/month**

### AWS (Production Scale)
- Elastic Beanstalk: ~$25/month
- RDS PostgreSQL: ~$30/month
- ElastiCache Redis: ~$15/month
- **Total: ~$70/month**

---

## Support & Monitoring

### Health Check Endpoint
```bash
# Set up uptime monitoring (UptimeRobot, Pingdom)
https://your-api.com/health
```

### Log Aggregation
- Render: Built-in logs (last 7 days)
- Railway: Built-in logs
- AWS: CloudWatch Logs

---

**Next:** After deployment, test all critical flows and onboard your first paying customer! 🎉
