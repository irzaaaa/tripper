import { useState } from 'react';
import { api } from './utils.js';

const labels = { rain: 'Rainy', sun: 'Clear or mostly clear', warm: 'Warm (25°C or higher)', snow: 'Snowy' };
const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index, 1))));

export default function WeatherFit() {
  const [place, setPlace] = useState('');
  const [month, setMonth] = useState('');
  const [preferred, setPreferred] = useState('rain');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function check(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    setError('');
    try {
      setResult(await api('/features/weather-fit?' + new URLSearchParams({ place: place.trim(), month, preferred })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const mostCommon = result && Object.keys(labels).filter(key => key !== 'warm')
    .sort((a, b) => result.conditions[b] - result.conditions[a])[0];

  return <section className="surface p-3 p-md-4 mb-4">
    <h2>When to go</h2>
    <p>Check how often your preferred weather occurred in your destination during the month you plan to visit.</p>
    <form onSubmit={check}>
      <fieldset className="row g-3" disabled={busy}>
        <div className="col-md-4"><label className="form-label" htmlFor="weather-city">City</label>
          <input className="form-control" id="weather-city" placeholder="e.g. New York City" value={place}
            onChange={e => setPlace(e.target.value)} minLength={2} maxLength={100} required /></div>
        <div className="col-md-4"><label className="form-label" htmlFor="weather-month">Travel month</label>
          <select className="form-select" id="weather-month" value={month} onChange={e => setMonth(e.target.value)} required>
            <option value="">Choose a month</option>
            {months.map((name, index) => <option value={index + 1} key={name}>{name}</option>)}
          </select></div>
        <div className="col-md-4"><label className="form-label" htmlFor="weather-choice">Preferred weather</label>
          <select className="form-select" id="weather-choice" value={preferred} onChange={e => setPreferred(e.target.value)}>
            {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></div>
        <div><button className="btn btn-primary">{busy ? 'Checking…' : 'Check seasonal weather'}</button></div>
      </fieldset>
    </form>
    {error && <p className="text-danger mt-3" role="alert">{error}</p>}
    {result && <div className="mt-4" role="status">
      <h3 className="h5">{result.location} in {months[result.month - 1]}</h3>
      <p><strong>{labels[result.preferred]}</strong> matched {result.conditions[result.preferred]}% of past days
        {result.conditions[result.preferred] < 35 ? ' and was relatively uncommon.' : '.'}
        {result.preferred !== 'warm' && result.conditions[mostCommon] > result.conditions[result.preferred] &&
          <> {labels[mostCommon]} days were more common.</>}</p>
      <p className="mb-1">Clear or mostly clear {result.conditions.sun}% · Rainy {result.conditions.rain}% · Snowy {result.conditions.snow}% · Average daily high {result.averageHigh}°C</p>
      <small>Historical conditions from {result.startYear}–{result.endYear}, supplied by <a href="https://open-meteo.com/en/docs/historical-weather-api"
        target="_blank" rel="noreferrer">Open-Meteo</a>. Check the forecast closer to departure.</small>
    </div>}
  </section>;
}
