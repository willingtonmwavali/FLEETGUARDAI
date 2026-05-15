'use client';

import { useEffect, useState } from 'react';

export default function Dashboard() {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [newVehicle, setNewVehicle] = useState({ reg: '', make: '', model: '', mileage: 0 });

  const API_URL = 'http://localhost:8001';

  const loadVehicles = async () => {
    try {
      const loginRes = await fetch(API_URL + '/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test', password: 'test' })
      });
      const data = await loginRes.json();
      const token = data.access_token;
      
      const vehiclesRes = await fetch(API_URL + '/api/v1/vehicles/', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const vehiclesData = await vehiclesRes.json();
      setVehicles(vehiclesData);
      setLoading(false);
    } catch (err) {
      console.error('Error:', err);
      setLoading(false);
    }
  };

  const loadPredictions = async (vehicleId) => {
    try {
      const loginRes = await fetch(API_URL + '/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test', password: 'test' })
      });
      const data = await loginRes.json();
      const token = data.access_token;
      
      const predRes = await fetch(API_URL + '/api/v1/vehicles/' + vehicleId + '/predict', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const predData = await predRes.json();
      setPredictions(predData);
      setSelectedVehicleId(vehicleId);
    } catch (err) {
      console.error('Error loading predictions:', err);
    }
  };

  const addVehicle = async () => {
    try {
      const loginRes = await fetch(API_URL + '/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test', password: 'test' })
      });
      const data = await loginRes.json();
      const token = data.access_token;
      
      await fetch(API_URL + '/api/v1/vehicles/', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token 
        },
        body: JSON.stringify(newVehicle)
      });
      
      setShowAddForm(false);
      setNewVehicle({ reg: '', make: '', model: '', mileage: 0 });
      loadVehicles();
    } catch (err) {
      alert('Error adding vehicle: ' + err.message);
    }
  };

  useEffect(() => {
    loadVehicles();
  }, []);

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Loading FleetGuard AI...</div>;
  }

  return (
    <div style={{ background: '#0f172a', minHeight: '100vh', color: 'white', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <h1 style={{ fontSize: '28px' }}>FleetGuard AI - Dashboard</h1>
        <button 
          onClick={() => setShowAddForm(true)}
          style={{ background: '#22c55e', border: 'none', padding: '10px 20px', borderRadius: '8px', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}
        >
          + Add Vehicle
        </button>
      </div>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '30px' }}>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '12px' }}>
          <div>Total Vehicles</div>
          <div style={{ fontSize: '32px', fontWeight: 'bold' }}>{vehicles.length}</div>
        </div>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '12px' }}>
          <div>Avg Health Score</div>
          <div style={{ fontSize: '32px', fontWeight: 'bold' }}>
            {vehicles.length > 0 ? Math.round(vehicles.reduce((sum, v) => sum + (v.health || 80), 0) / vehicles.length) : 0}%
          </div>
        </div>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '12px' }}>
          <div>Active Alerts</div>
          <div style={{ fontSize: '32px', fontWeight: 'bold' }}>{predictions.filter(p => p.probability > 0.7).length}</div>
        </div>
      </div>

      {showAddForm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20 }}>
          <div style={{ background: '#1e293b', padding: '32px', borderRadius: '16px', maxWidth: '500px', width: '90%' }}>
            <h2 style={{ marginBottom: '20px' }}>Add New Vehicle</h2>
            <input type="text" placeholder="Registration (e.g., KDA 123X)" value={newVehicle.reg} onChange={(e) => setNewVehicle({...newVehicle, reg: e.target.value})} style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }} />
            <input type="text" placeholder="Make (e.g., Toyota)" value={newVehicle.make} onChange={(e) => setNewVehicle({...newVehicle, make: e.target.value})} style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }} />
            <input type="text" placeholder="Model (e.g., Land Cruiser)" value={newVehicle.model} onChange={(e) => setNewVehicle({...newVehicle, model: e.target.value})} style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }} />
            <input type="number" placeholder="Current Mileage (km)" value={newVehicle.mileage} onChange={(e) => setNewVehicle({...newVehicle, mileage: parseInt(e.target.value)})} style={{ width: '100%', padding: '12px', marginBottom: '20px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }} />
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={addVehicle} style={{ flex: 1, background: '#22c55e', border: 'none', padding: '12px', borderRadius: '8px', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>Add Vehicle</button>
              <button onClick={() => setShowAddForm(false)} style={{ flex: 1, background: '#ef4444', border: 'none', padding: '12px', borderRadius: '8px', color: 'white', cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <h2 style={{ marginBottom: '16px' }}>Your Fleet (Click any card to see AI predictions)</h2>
      {vehicles.map(vehicle => (
        <div 
          key={vehicle.id} 
          onClick={() => loadPredictions(vehicle.id)}
          style={{ 
            background: selectedVehicleId === vehicle.id ? '#1e3a8a' : '#1e293b', 
            padding: '20px', 
            borderRadius: '12px', 
            marginBottom: '16px',
            cursor: 'pointer',
            transition: 'all 0.3s',
            border: selectedVehicleId === vehicle.id ? '1px solid #3b82f6' : '1px solid #334155'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 'bold' }}>{vehicle.make} {vehicle.model}</h3>
              <p style={{ color: '#94a3b8' }}>{vehicle.reg}</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '14px', color: '#94a3b8' }}>Health Score</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#22c55e' }}>{vehicle.health || 80}%</div>
            </div>
          </div>
          <div style={{ marginTop: '12px', fontSize: '14px', color: '#94a3b8' }}>
            Mileage: {vehicle.mileage?.toLocaleString()} km
          </div>
          
          {selectedVehicleId === vehicle.id && predictions.length > 0 && (
            <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #334155' }}>
              <h4 style={{ color: '#06b6d4', marginBottom: '12px' }}>🤖 AI Predictions</h4>
              {predictions.map((pred, idx) => (
                <div key={idx} style={{ background: '#0f172a', padding: '12px', borderRadius: '8px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <strong>{pred.component.replace('_', ' ')}</strong>
                    <span style={{ color: pred.probability > 0.7 ? '#ef4444' : pred.probability > 0.4 ? '#eab308' : '#22c55e' }}>
                      {(pred.probability * 100).toFixed(0)}% risk
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', color: '#94a3b8', marginTop: '4px' }}>
                    ⏰ {pred.days} days until expected failure
                  </div>
                  <div style={{ fontSize: '14px', color: '#f59e0b', marginTop: '4px' }}>
                    💰 Estimated Cost: KES {pred.cost?.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                    🔧 {pred.recommended_action}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}