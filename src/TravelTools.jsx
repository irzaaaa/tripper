import { useEffect, useMemo, useState } from 'react';
import { api } from './utils.js';

import WeatherFit from './WeatherFit.jsx';
import CountryComparison from './CountryComparison.jsx';

const packingBase = ['Passport / national ID', 'Phone and charger', 'Power bank', 'Wallet and payment cards', 'Medication and basic first aid', 'Comfortable walking shoes', 'Weather-appropriate clothing', 'Toiletries', 'Reusable water bottle', 'Travel documents and bookings'];

export default function TravelTools() {
  const [destinations, setDestinations] = useState([]);
  const [error, setError] = useState('');
  const [packingDestination, setPackingDestination] = useState('');
  const [packed, setPacked] = useState(() => { try { return JSON.parse(localStorage.getItem('tripcraft-packing') || '{}'); } catch { return {}; } });

  useEffect(() => { api('/destinations').then(data => { const list = data.destinations || []; setDestinations(list); setPackingDestination(list[0]?._id || ''); }).catch(e => setError(e.message)); }, []);
  useEffect(() => { localStorage.setItem('tripcraft-packing', JSON.stringify(packed)); }, [packed]);

  const packingPlace = destinations.find(d => d._id === packingDestination);
  const checklist = useMemo(() => {
    const items = [...packingBase];
    const name = packingPlace?.name || '';
    if (/hunza|skardu|fairy|naran|swat|chitral|murree|neelum/i.test(name)) items.push('Warm layers and rain jacket', 'Sunscreen and sunglasses', 'Trekking shoes');
    if (/langkawi|penang|dubai|gwadar/i.test(name)) items.push('Swimwear', 'Sun protection', 'Sandals');
    return [...new Set(items)];
  }, [packingPlace]);
  return <section className="site-container page-section">
    <div className="page-intro"><span className="eyebrow">THE TRIPCRAFT TOOLKIT</span><h1>Travel smarter.<br/><em>Every step.</em></h1><p>Compare countries, check seasonal weather, and organise your packing.</p></div>
    {error && <div className="alert alert-warning">{error}</div>}
    <CountryComparison />
    <WeatherFit />
    <section className="surface p-3 p-md-4 mb-4"><span className="eyebrow">03 / PACK WITH PURPOSE</span><h2 className="h2 mt-2">Smart packing checklist</h2><label className="form-label" htmlFor="packing-destination">Destination context</label><select id="packing-destination" className="form-select mb-3" value={packingDestination} onChange={e=>setPackingDestination(e.target.value)}>{destinations.map(d=><option key={d._id} value={d._id}>{d.name}</option>)}</select><div className="row g-2">{checklist.map(item=><div className="col-md-6" key={item}><label className="form-check border rounded-3 p-3"><input className="form-check-input me-2" type="checkbox" checked={!!packed[item]} onChange={e=>setPacked(old=>({...old,[item]:e.target.checked}))}/><span className={packed[item]?'text-decoration-line-through':''}>{item}</span></label></div>)}</div><small className="text-secondary d-block mt-3">Checklist progress is saved in this browser.</small></section>
  </section>;
}
