#!/bin/bash

# FleetGuard AI - Quick Start Setup Script
# NOTE: This script is POSIX/Linux/macOS specific. On Windows run setup_windows.ps1 instead.
# This script automates the local development setup

set -e  # Exit on error

echo "🚀 FleetGuard AI - Quick Start Setup"
echo "===================================="
echo ""

# Check if running in the project root
if [ ! -f "README.md" ]; then
    echo "❌ Error: Please run this script from the project root directory"
    exit 1
fi

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check prerequisites
echo "📋 Checking prerequisites..."

if ! command_exists python3; then
    echo "❌ Python 3 is not installed. Please install Python 3.9 or higher"
    exit 1
fi

if ! command_exists psql; then
    echo "⚠️  PostgreSQL client not found. You'll need PostgreSQL installed"
    echo "   Install: brew install postgresql (macOS) or apt-get install postgresql (Ubuntu)"
    read -p "   Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

if ! command_exists redis-cli; then
    echo "⚠️  Redis not found. You'll need Redis installed"
    echo "   Install: brew install redis (macOS) or apt-get install redis (Ubuntu)"
    read -p "   Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

echo "✅ Prerequisites check completed"
echo ""

# Setup backend
echo "🔧 Setting up backend..."
cd backend

# Create virtual environment
if [ ! -d "venv" ]; then
    echo "   Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
echo "   Activating virtual environment..."
source venv/bin/activate

# Install dependencies
echo "   Installing Python dependencies..."
pip install -q --upgrade pip
pip install -q -r requirements.txt

# Setup environment variables
if [ ! -f ".env" ]; then
    echo "   Creating .env file..."
    cp .env.example .env
    
    # Generate random SECRET_KEY
    SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(32))")
    
    # Update .env with generated key
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        sed -i '' "s/your-secret-key-here-change-in-production/$SECRET_KEY/" .env
    else
        # Linux
        sed -i "s/your-secret-key-here-change-in-production/$SECRET_KEY/" .env
    fi
    
    echo "   ✅ .env file created with random SECRET_KEY"
    echo ""
    echo "   ⚠️  IMPORTANT: Configure the following in backend/.env:"
    echo "      - M-Pesa credentials (MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, etc.)"
    echo "      - Africa's Talking (AT_USERNAME, AT_API_KEY)"
    echo "      - Twilio/WhatsApp (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)"
    echo ""
else
    echo "   .env file already exists"
fi

cd ..

echo "✅ Backend setup completed"
echo ""

# Database setup
echo "💾 Setting up database..."

# Check if PostgreSQL is running
if command_exists pg_isready; then
    if pg_isready -q; then
        echo "   PostgreSQL is running"
        
        # Create database
        echo "   Creating database 'fleetguard'..."
        createdb fleetguard 2>/dev/null || echo "   Database already exists"
        
        # Initialize database and seed data
        echo "   Initializing database schema..."
        cd backend
        source venv/bin/activate
        python -c "from app.utils.database import init_db; init_db()"
        
        echo "   Seeding database with sample data..."
        python seed_database.py
        
        cd ..
        echo "✅ Database setup completed"
    else
        echo "   ⚠️  PostgreSQL is not running"
        echo "   Start it with: brew services start postgresql (macOS)"
        echo "                  sudo service postgresql start (Ubuntu)"
    fi
else
    echo "   ⚠️  PostgreSQL not available. Skipping database setup"
fi

echo ""

# Frontend setup (optional)
echo "🎨 Frontend setup (optional)..."
if command_exists npm; then
    read -p "   Setup frontend dashboard? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        cd frontend
        echo "   Installing Node dependencies..."
        npm install
        cd ..
        echo "✅ Frontend setup completed"
    else
        echo "   Skipping frontend setup"
    fi
else
    echo "   ⚠️  Node.js/npm not found. Skipping frontend setup"
fi

echo ""
echo "="*60
echo "🎉 Setup Complete!"
echo "="*60
echo ""
echo "📋 Sample Login Credentials:"
echo "   Email: manager@liprisafaris.com"
echo "   Password: password123"
echo ""
echo "🚀 Next Steps:"
echo ""
echo "1. Start the backend API:"
echo "   cd backend"
echo "   source venv/bin/activate"
echo "   uvicorn app.main:app --reload"
echo ""
echo "2. Access API documentation:"
echo "   http://localhost:8000/api/docs"
echo ""
echo "3. (Optional) Start frontend:"
echo "   cd frontend"
echo "   npm run dev"
echo "   http://localhost:3000"
echo ""
echo "4. Configure API credentials in backend/.env:"
echo "   - M-Pesa Daraja API (for payments)"
echo "   - Africa's Talking (for SMS)"
echo "   - Twilio (for WhatsApp)"
echo ""
echo "📚 Documentation:"
echo "   - README.md - System overview"
echo "   - DEPLOYMENT.md - Production deployment guide"
echo ""
echo "💡 Quick Test:"
echo "   curl http://localhost:8000/health"
echo ""
echo "Happy coding! 🇰🇪"
