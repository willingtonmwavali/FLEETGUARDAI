"""
Database seeding script for FleetGuard AI
Creates sample agencies, users, vehicles, and parts for testing
"""

from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from app.utils.database import SessionLocal, init_db
from app.models.database import (
    Agency, User, Vehicle, Part, Supplier, VehicleStatus, 
    SensorData, Prediction, PredictionSeverity
)
from app.api.auth import get_password_hash
import random


def seed_database():
    """Seed database with sample data"""
    
    # Initialize database
    init_db()
    db = SessionLocal()
    
    try:
        print("🌱 Seeding database with sample data...")
        
        # 1. Create Sample Agencies
        agencies = [
            Agency(
                name="Lipri Safaris",
                email="info@liprisafaris.com",
                phone="+254712345678",
                location="Lavington, Nairobi",
                mpesa_number="254712345678",
                subscription_tier="growth",
                subscription_expires=datetime.utcnow() + timedelta(days=365),
                is_active=True
            ),
            Agency(
                name="Royal Umbrella Rent A Car",
                email="info@royalumbrella.co.ke",
                phone="+254722123456",
                location="Thompson Estate, Nairobi",
                mpesa_number="254722123456",
                subscription_tier="enterprise",
                subscription_expires=datetime.utcnow() + timedelta(days=365),
                is_active=True
            ),
            Agency(
                name="Eldoret Car Hire",
                email="info@eldoretcars.com",
                phone="+254733456789",
                location="Eldoret, Kenya",
                mpesa_number="254733456789",
                subscription_tier="starter",
                subscription_expires=datetime.utcnow() + timedelta(days=90),
                is_active=True
            )
        ]
        
        for agency in agencies:
            db.add(agency)
        db.commit()
        print(f"✅ Created {len(agencies)} agencies")
        
        # 2. Create Sample Users
        users = [
            User(
                email="manager@liprisafaris.com",
                hashed_password=get_password_hash("password123"),
                full_name="John Kamau",
                phone="+254712345678",
                role="manager",
                agency_id=1,
                is_active=True
            ),
            User(
                email="admin@royalumbrella.co.ke",
                hashed_password=get_password_hash("password123"),
                full_name="Mary Wanjiru",
                phone="+254722123456",
                role="admin",
                agency_id=2,
                is_active=True
            ),
            User(
                email="user@eldoretcars.com",
                hashed_password=get_password_hash("password123"),
                full_name="Peter Kipchoge",
                phone="+254733456789",
                role="user",
                agency_id=3,
                is_active=True
            )
        ]
        
        for user in users:
            db.add(user)
        db.commit()
        print(f"✅ Created {len(users)} users (password: password123)")
        
        # 3. Create Sample Vehicles
        makes_models = [
            ("Toyota", "Land Cruiser Prado"),
            ("Toyota", "Hilux"),
            ("Nissan", "X-Trail"),
            ("Subaru", "Forester"),
            ("Mitsubishi", "Pajero"),
            ("Land Rover", "Defender"),
            ("Mercedes", "G-Class"),
            ("Toyota", "RAV4"),
        ]
        
        vehicles = []
        for i, (make, model) in enumerate(makes_models, 1):
            agency_id = (i % 3) + 1  # Distribute vehicles across agencies
            
            vehicle = Vehicle(
                registration_number=f"KD{random.choice(['A', 'B', 'C'])} {random.randint(100, 999)}X",
                make=make,
                model=model,
                year=random.randint(2018, 2024),
                vin=f"VIN{random.randint(10000000, 99999999)}",
                obd_device_id=f"OBD{random.randint(1000, 9999)}",
                status=random.choice([VehicleStatus.ACTIVE, VehicleStatus.ACTIVE, VehicleStatus.RENTED]),
                current_mileage=random.randint(20000, 150000),
                health_score=random.uniform(70, 98),
                last_service_date=datetime.utcnow() - timedelta(days=random.randint(30, 180)),
                agency_id=agency_id
            )
            vehicles.append(vehicle)
            db.add(vehicle)
        
        db.commit()
        print(f"✅ Created {len(vehicles)} vehicles")
        
        # 4. Create Sample Sensor Data for each vehicle
        for vehicle in vehicles:
            # Create 5 sensor readings over the last 24 hours
            for j in range(5):
                sensor_data = SensorData(
                    vehicle_id=vehicle.id,
                    engine_rpm=random.uniform(800, 3500),
                    vehicle_speed=random.uniform(0, 120),
                    throttle_position=random.uniform(0, 100),
                    engine_coolant_temp=random.uniform(85, 105),
                    engine_load=random.uniform(20, 80),
                    fuel_level=random.uniform(20, 95),
                    latitude=-1.286389 + random.uniform(-0.1, 0.1),
                    longitude=36.817223 + random.uniform(-0.1, 0.1),
                    battery_voltage=random.uniform(11.5, 13.5),
                    ecu_serial=f"ECU{vehicle.id}000{j}",
                    engine_serial=f"ENG{vehicle.id}000",
                    transmission_serial=f"TRANS{vehicle.id}000",
                    timestamp=datetime.utcnow() - timedelta(hours=24 - (j * 4))
                )
                db.add(sensor_data)
        
        db.commit()
        print(f"✅ Created sensor data for all vehicles")
        
        # 5. Create Sample Predictions
        components = ["brake_pads", "oil", "battery", "tires", "air_filter"]
        severities = [PredictionSeverity.LOW, PredictionSeverity.MEDIUM, 
                     PredictionSeverity.HIGH, PredictionSeverity.CRITICAL]
        
        for vehicle in vehicles[:5]:  # Create predictions for first 5 vehicles
            num_predictions = random.randint(1, 3)
            for _ in range(num_predictions):
                component = random.choice(components)
                severity = random.choice(severities)
                probability = random.uniform(0.3, 0.95)
                days_until = random.randint(3, 60)
                
                prediction = Prediction(
                    vehicle_id=vehicle.id,
                    component=component,
                    failure_probability=probability,
                    predicted_failure_date=datetime.utcnow() + timedelta(days=days_until),
                    days_until_failure=days_until,
                    severity=severity,
                    recommended_action=f"Schedule {component.replace('_', ' ')} maintenance",
                    estimated_cost=random.uniform(2000, 15000),
                    model_version="rule_based_v1",
                    confidence_score=random.uniform(0.7, 0.95),
                    is_active=True
                )
                db.add(prediction)
        
        db.commit()
        print(f"✅ Created sample predictions")
        
        # 6. Create Sample Suppliers
        suppliers = [
            Supplier(
                business_name="Nairobi Auto Parts Ltd",
                contact_person="David Mwangi",
                email="info@nairobiparts.co.ke",
                phone="+254720111222",
                physical_address="Industrial Area, Nairobi",
                city="Nairobi",
                mpesa_number="254720111222",
                is_verified=True,
                rating=4.5
            ),
            Supplier(
                business_name="Eldoret Spares Hub",
                contact_person="Sarah Chebet",
                email="sales@eldoretspares.com",
                phone="+254733222333",
                physical_address="Uganda Road, Eldoret",
                city="Eldoret",
                mpesa_number="254733222333",
                is_verified=True,
                rating=4.2
            ),
            Supplier(
                business_name="Coast Auto Supplies",
                contact_person="Hassan Mohamed",
                email="info@coastauto.co.ke",
                phone="+254741333444",
                physical_address="Moi Avenue, Mombasa",
                city="Mombasa",
                mpesa_number="254741333444",
                is_verified=True,
                rating=4.7
            )
        ]
        
        for supplier in suppliers:
            db.add(supplier)
        db.commit()
        print(f"✅ Created {len(suppliers)} suppliers")
        
        # 7. Create Sample Parts
        parts_data = [
            ("Brake Pads - Toyota Land Cruiser", "BP-TLC-001", "brakes", 8500, ["Toyota"], ["Land Cruiser"]),
            ("Engine Oil Filter", "OF-UNI-001", "engine", 1200, ["Toyota", "Nissan", "Mitsubishi"], ["All"]),
            ("Air Filter - Universal", "AF-UNI-001", "engine", 1500, ["Toyota", "Nissan"], ["All"]),
            ("Car Battery 12V 100Ah", "BAT-12V-100", "electrical", 15000, ["All"], ["All"]),
            ("Tire - 265/65R17", "TIRE-265-65-17", "tires", 12000, ["Toyota", "Nissan"], ["SUV Models"]),
            ("Brake Fluid DOT 4", "BF-DOT4-001", "brakes", 800, ["All"], ["All"]),
            ("Timing Belt Kit", "TB-TLC-001", "engine", 8000, ["Toyota"], ["Land Cruiser", "Hilux"]),
            ("Transmission Oil", "TO-UNI-001", "transmission", 2500, ["All"], ["All"]),
            ("Headlight Bulb H4", "HB-H4-001", "electrical", 600, ["All"], ["All"]),
            ("Wiper Blades (Pair)", "WB-UNI-001", "accessories", 1200, ["All"], ["All"]),
        ]
        
        for i, (name, part_num, category, price, makes, models) in enumerate(parts_data):
            supplier_id = (i % 3) + 1
            part = Part(
                name=name,
                part_number=part_num,
                category=category,
                description=f"High-quality {name.lower()} for {', '.join(makes)}",
                price=price,
                quantity_available=random.randint(5, 50),
                supplier_id=supplier_id,
                compatible_makes=makes,
                compatible_models=models,
                is_verified=True,
                is_genuine=True
            )
            db.add(part)
        
        db.commit()
        print(f"✅ Created {len(parts_data)} parts in marketplace")
        
        print("\n" + "="*60)
        print("✨ Database seeded successfully!")
        print("="*60)
        print("\n📋 Sample Login Credentials:")
        print("-" * 60)
        for user in users:
            print(f"Email: {user.email}")
            print(f"Password: password123")
            print(f"Role: {user.role}")
            print(f"Agency: {user.agency.name}")
            print("-" * 60)
        
        print("\n🚗 Sample Vehicles Created:")
        print(f"Total: {len(vehicles)} vehicles across {len(agencies)} agencies")
        
        print("\n🛒 Parts Marketplace:")
        print(f"Total: {len(parts_data)} parts from {len(suppliers)} verified suppliers")
        
        print("\n📊 Next Steps:")
        print("1. Start the backend: uvicorn app.main:app --reload")
        print("2. API Docs: http://localhost:8000/api/docs")
        print("3. Login with credentials above")
        print("4. Test endpoints in the docs")
        
    except Exception as e:
        print(f"❌ Error seeding database: {e}")
        db.rollback()
        raise
    
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
