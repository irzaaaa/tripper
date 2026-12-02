import { useEffect, useState } from 'react';
import TravelAssistant from './TravelAssistant.jsx';
import { Link } from 'react-router-dom';
import { api } from './utils.js';

function CountryPicker({ label, value, onChange }) {
  const [query, setQuery] = useState(value?.name || '');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setQuery(value?.name || ''); }, [value?.code]);
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2 || term === value?.name) { setItems([]); setBusy(false); setError(''); return; }
    let active = true;
    const timer = setTimeout(() => {
      setBusy(true); setError('');
      api('/features/countries?q=' + encodeURIComponent(term))
        .then(data => { if (active) setItems(data.countries || []); })
        .catch(e => { if (active) { setItems([]); setError(e.message || 'Country search failed.'); } })
        .finally(() => { if (active) setBusy(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, value?.name]);
  return <div className="position-relative">
    <label className="form-label">{label}</label>
    <input className="form-control" value={query} placeholder="Type a country, e.g. Pakistan, Malaysia, UAE…" autoComplete="off" onChange={e => { setQuery(e.target.value); onChange(null); }} />
    {busy && <small className="text-secondary">Searching worldwide countries…</small>}
    {error && <small className="text-danger">{error}</small>}
    {items.length > 0 && <div className="list-group position-absolute w-100 shadow" style={{zIndex:4,maxHeight:240,overflowY:'auto'}}>{items.map(c => <button type="button" className="list-group-item list-group-item-action" key={c.code} onClick={() => { onChange(c); setQuery(c.name); setItems([]); }}>{c.flag ? <img src={c.flag} alt="" width="24" className="me-2"/> : null}<strong>{c.name}</strong><small className="text-secondary ms-2">{c.region}</small></button>)}</div>}
    {query.length >= 2 && !busy && !error && !items.length && !value && <small className="text-secondary">No matching country found. Check the spelling.</small>}
    {value && <small className="text-success">Selected: {value.name} ({value.code})</small>}
  </div>;
}

function VisaChecker() {
  const [nationality,setNationality]=useState(null); const [destination,setDestination]=useState(null); const [result,setResult]=useState(null); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  async function check(e){e.preventDefault();if(!nationality||!destination)return;setBusy(true);setError('');setResult(null);try{setResult(await api(`/features/visa-readiness?nationality=${nationality.code}&destination=${destination.code}`));}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <section className="surface p-3 p-md-4 mb-4"><span className="eyebrow">BEFORE YOU DEPART</span><h2 className="h2 mt-2">Visa & travel readiness</h2><p className="text-secondary">Choose your passport nationality and destination for a preparation checklist and official immigration reference.</p>
    <form onSubmit={check}><div className="row g-3"><div className="col-md-6"><CountryPicker label="Your nationality / passport" value={nationality} onChange={setNationality}/></div><div className="col-md-6"><CountryPicker label="Destination country" value={destination} onChange={setDestination}/></div></div><button className="btn btn-primary mt-3" disabled={busy||!nationality||!destination}>{busy?'Checking…':'Check travel readiness'}</button></form>
    {error&&<div className="alert alert-warning mt-3">{error}</div>}{result&&<div className="mt-4"><div className="alert alert-warning"><strong>Visa status: Verification required</strong><br/>{result.visaMessage}</div><div className="row g-3"><div className="col-md-6"><h3 className="h5">Documents to prepare</h3><ul>{result.documents.map(x=><li key={x}>{x}</li>)}</ul></div><div className="col-md-6"><h3 className="h5">Travel preparation</h3><ul>{result.preparation.map(x=><li key={x}>{x}</li>)}</ul><h3 className="h5">Passport validity</h3><p>{result.passportReminder}</p></div></div>{result.officialSource?<p>Official reference: <a href={result.officialSource.url} target="_blank" rel="noreferrer">{result.officialSource.name}</a></p>:<p>No destination-specific official portal is configured in this checker. Find the immigration authority through the destination country's official government website.</p>}<small className="text-secondary">Checklist generated {new Date(result.generatedAt).toLocaleString()} · {result.notice}</small></div>}
  </section>;
}

export default function AdvancedTravel(){return <section className="site-container page-section"><header className="page-intro"><span className="eyebrow">TRIPPER TRAVEL GUIDE</span><h1>Travel with<br/><em>more confidence.</em></h1><p>Personalised destination suggestions, travel readiness for your next trip.</p></header><TravelAssistant/><VisaChecker/><Link to="/reviews" className="btn btn-outline-primary">Read community reviews</Link></section>}
