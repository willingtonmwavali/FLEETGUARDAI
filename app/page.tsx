'use client';

import { useEffect, useState } from 'react';

export default function Dashboard() {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [predictions, setPredictions] = useState({});
  const [sending, setSending] = useState(false);
  const [newVehicle, setNewVehicle] = useState({ reg: '', make: '', model: '', mileage: 0 });

  const API_URL = 'http://localhost:8001';

  function loadVehicles() {
    fetch(API_URL + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test', password: 'test' })
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      const token = data.access_token;
      return fetch(API_URL + '/api/v1/vehicles/', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      setVehicles(data);
      setLoading(false);
    })
    .catch(function(err) {
      console.error('Error:', err);
      setLoading(false);
    });
  }

  function loadPredictions(vehicleId) {
    fetch(API_URL + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test', password: 'test' })
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      const token = data.access_token;
      return fetch(API_URL + '/api/v1/vehicles/' + vehicleId + '/predict', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token }
      });
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      const newPredictions = {};
      Object.assign(newPredictions, predictions);
      newPredictions[vehicleId] = data;
      setPredictions(newPredictions);
      setSelectedVehicleId(vehicleId);
    })
    .catch(function(err) {
      console.error('Error:', err);
    });
  }

  function addVehicle() {
    if (!newVehicle.reg || !newVehicle.make || !newVehicle.model) {
      alert('Please fill all fields');
      return;
    }
    
    fetch(API_URL + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test', password: 'test' })
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      const token = data.access_token;
      return fetch(API_URL + '/api/v1/vehicles/', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token 
        },
        body: JSON.stringify(newVehicle)
      });
    })
    .then(function() {
      setShowAddForm(false);
      setNewVehicle({ reg: '', make: '', model: '', mileage: 0 });
      loadVehicles();
      alert('Vehicle added successfully!');
    })
    .catch(function(err) {
      alert('Error adding vehicle: ' + err.message);
    });
  }

  function sendWhatsAppAlert(vehicle, component, days, cost) {
    const phone = prompt('Enter phone number (e.g., 254712345678):');
    if (!phone) return;
    
    setSending(true);
    fetch(API_URL + '/api/v1/send-whatsapp-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: phone,
        vehicle: vehicle.make + ' ' + vehicle.model + ' (' + vehicle.reg + ')',
        component: component,
        days: days,
        cost: cost
      })
    })
    .then(function(res) { return res.json(); })
    .then(function(result) {
      if (result.success) {
        alert('WhatsApp alert sent successfully!');
      } else {
        alert('Failed: ' + result.error);
      }
      setSending(false);
    })
    .catch(function(err) {
      alert('Error: ' + err.message);
      setSending(false);
    });
  }

  function getActiveAlertsCount() {
    let count = 0;
    for (const key in predictions) {
      const preds = predictions[key];
      if (Array.isArray(preds)) {
        for (let i = 0; i < preds.length; i++) {
          if (preds[i] && preds[i].probability > 0.7) {
            count++;
          }
        }
      }
    }
    return count;
  }

  function getAverageHealth() {
    if (vehicles.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < vehicles.length; i++) {
      sum = sum + (vehicles[i].health || 80);
    }
    return Math.round(sum / vehicles.length);
  }

  useEffect(function() {
    loadVehicles();
  }, []);

  if (loading) {
    return (
      <div style={{ 
        background: '#0f172a', 
        minHeight: '100vh', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        color: 'white'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '24px', marginBottom: '16px' }}>Loading FleetGuard AI...</div>
          <div style={{ color: '#06b6d4' }}>Connecting to your fleet</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: '#0f172a', minHeight: '100vh', color: 'white', padding: '24px' }}>
      {/* Header */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        marginBottom: '32px',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <h1 style={{ fontSize: '32px', fontWeight: 'bold' }}>FleetGuard AI</h1>
          <p style={{ color: '#94a3b8', marginTop: '4px' }}>Predictive Maintenance Dashboard</p>
        </div>
        <button 
          onClick={function() { setShowAddForm(true); }}
          style={{
            background: '#22c55e',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '12px',
            color: 'white',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '16px'
          }}
        >
          + Add Vehicle
        </button>
      </div>

      {/* Stats Cards */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
        gap: '20px', 
        marginBottom: '32px' 
      }}>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '16px' }}>
          <div style={{ fontSize: '14px', color: '#94a3b8' }}>Total Vehicles</div>
          <div style={{ fontSize: '36px', fontWeight: 'bold' }}>{vehicles.length}</div>
        </div>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '16px' }}>
          <div style={{ fontSize: '14px', color: '#94a3b8' }}>Avg Health Score</div>
          <div style={{ fontSize: '36px', fontWeight: 'bold' }}>{getAverageHealth()}%</div>
        </div>
        <div style={{ background: '#1e293b', padding: '20px', borderRadius: '16px' }}>
          <div style={{ fontSize: '14px', color: '#94a3b8' }}>Active Alerts</div>
          <div style={{ fontSize: '36px', fontWeight: 'bold' }}>{getActiveAlertsCount()}</div>
        </div>
      </div>

      {/* Add Vehicle Modal */}
      {showAddForm && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100
        }}>
          <div style={{ background: '#1e293b', padding: '32px', borderRadius: '20px', maxWidth: '500px', width: '90%' }}>
            <h2 style={{ fontSize: '24px', marginBottom: '20px' }}>Add New Vehicle</h2>
            <input
              type="text"
              placeholder="Registration (e.g., KDA 123X)"
              value={newVehicle.reg}
              onChange={function(e) { setNewVehicle({...newVehicle, reg: e.target.value}); }}
              style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }}
            />
            <input
              type="text"
              placeholder="Make (e.g., Toyota)"
              value={newVehicle.make}
              onChange={function(e) { setNewVehicle({...newVehicle, make: e.target.value}); }}
              style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }}
            />
            <input
              type="text"
              placeholder="Model (e.g., Land Cruiser)"
              value={newVehicle.model}
              onChange={function(e) { setNewVehicle({...newVehicle, model: e.target.value}); }}
              style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }}
            />
            <input
              type="number"
              placeholder="Current Mileage (km)"
              value={newVehicle.mileage}
              onChange={function(e) { setNewVehicle({...newVehicle, mileage: parseInt(e.target.value) || 0}); }}
              style={{ width: '100%', padding: '12px', marginBottom: '20px', borderRadius: '8px', border: 'none', background: '#0f172a', color: 'white' }}
            />
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={addVehicle} style={{ flex: 1, background: '#22c55e', border: 'none', padding: '12px', borderRadius: '8px', color: 'white', cursor: 'pointer' }}>Add Vehicle</button>
              <button onClick={function() { setShowAddForm(false); }} style={{ flex: 1, background: '#ef4444', border: 'none', padding: '12px', borderRadius: '8px', color: 'white', cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Vehicles List */}
      <h2 style={{ fontSize: '24px', marginBottom: '20px' }}>Your Fleet</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {vehicles.map(function(vehicle) {
          const vehiclePredictions = predictions[vehicle.id];
          return (
            <div
              key={vehicle.id}
              onClick={function() { loadPredictions(vehicle.id); }}
              style={{
                background: selectedVehicleId === vehicle.id ? '#1e3a8a' : '#1e293b',
                padding: '20px',
                borderRadius: '16px',
                cursor: 'pointer',
                transition: 'all 0.3s',
                border: selectedVehicleId === vehicle.id ? '1px solid #06b6d4' : '1px solid #334155'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '20px', fontWeight: 'bold' }}>{vehicle.make} {vehicle.model}</h3>
                  <p style={{ color: '#94a3b8' }}>{vehicle.reg}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '14px', color: '#94a3b8' }}>Health Score</div>
                  <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#22c55e' }}>{vehicle.health}%</div>
                </div>
              </div>
              <div style={{ marginTop: '12px', display: 'flex', gap: '20px', fontSize: '14px', color: '#94a3b8' }}>
                <span>Mileage: {vehicle.mileage ? vehicle.mileage.toLocaleString() : 0} km</span>
                <span>Status: Active</span>
              </div>

              {selectedVehicleId === vehicle.id && vehiclePredictions && vehiclePredictions.length > 0 && (
                <div style={{ marginTop: '20px', paddingTop: '20px', borderTop: '1px solid #334155' }}>
                  <h4 style={{ color: '#06b6d4', marginBottom: '16px', fontSize: '18px' }}>AI Predictions</h4>
                  {vehiclePredictions.map(function(pred, idx) {
                    const riskPercent = Math.round(pred.probability * 100);
                    let riskColor = '#22c55e';
                    if (pred.probability > 0.7) riskColor = '#ef4444';
                    else if (pred.probability > 0.4) riskColor = '#eab308';
                    
                    return (
                      <div key={idx} style={{ background: '#0f172a', padding: '16px', borderRadius: '12px', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                          <strong style={{ fontSize: '16px' }}>{pred.component}</strong>
                          <span style={{ color: riskColor, fontWeight: 'bold' }}>{riskPercent}% risk</span>
                        </div>
                        <div style={{ fontSize: '14px', color: '#94a3b8', marginBottom: '4px' }}>
                          Expected in {pred.days} days
                        </div>
                        <div style={{ fontSize: '14px', color: '#f59e0b', marginBottom: '8px' }}>
                          Estimated Cost: KES {pred.cost ? pred.cost.toLocaleString() : 0}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>
                          {pred.recommended_action}
                        </div>
                        <button
                          onClick={function(e) {
                            e.stopPropagation();
                            sendWhatsAppAlert(vehicle, pred.component, pred.days, pred.cost);
                          }}
                          disabled={sending}
                          style={{
                            background: '#25D366',
                            border: 'none',
                            padding: '10px 20px',
                            borderRadius: '10px',
                            color: 'white',
                            cursor: 'pointer',
                            fontWeight: 'bold',
                            fontSize: '14px',
                            opacity: sending ? 0.6 : 1
                          }}
                        >
                          📱 {sending ? 'Sending...' : 'Send WhatsApp Alert'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Empty State */}
      {vehicles.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px', background: '#1e293b', borderRadius: '16px' }}>
          <p style={{ fontSize: '18px', marginBottom: '16px' }}>No vehicles in your fleet yet</p>
          <button 
            onClick={function() { setShowAddForm(true); }}
            style={{ background: '#22c55e', border: 'none', padding: '12px 24px', borderRadius: '12px', color: 'white', cursor: 'pointer' }}
          >
            + Add Your First Vehicle
          </button>
        </div>
      )}
    </div>
  );
}