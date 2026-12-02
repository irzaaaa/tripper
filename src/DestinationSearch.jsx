import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { api } from './utils.js';

import { countryCodeForName } from '../server/trip-destination.js';
import { worldwideCountries } from '../server/countries.js';

const countries = worldwideCountries.map(({ name, code }) => ({ name, label: name, countryCode: code, kind: 'Country' }));
export const localCities = [
  'Amsterdam, Netherlands', 'Bangkok, Thailand', 'Barcelona, Spain', 'Berlin, Germany',
  'Boston, United States', 'Cairo, Egypt', 'Dubai, United Arab Emirates', 'Hunza Valley, Pakistan', 'Islamabad, Pakistan',
  'Istanbul, Türkiye', 'Karachi, Pakistan', 'Kuala Lumpur, Malaysia', 'Lagos, Nigeria',
  'Lahore, Pakistan', 'Las Vegas, United States', 'Leeds, United Kingdom', 'Lima, Peru',
  'Lisbon, Portugal', 'Liverpool, United Kingdom', 'London, United Kingdom',
  'Los Angeles, United States', 'Lyon, France', 'Madrid, Spain', 'New York, United States',
  'Paris, France', 'Rome, Italy', 'Singapore, Singapore', 'Skardu, Pakistan',
  'Swat, Pakistan', 'Sydney, Australia', 'Tokyo, Japan', 'Toronto, Canada',
].map(label => {
  const [name, countryName] = label.split(', ');
  const countryCode = countryCodeForName(countryName);
  return { name, label, kind: 'City', countryCode };
});
const places = [...countries, ...localCities].sort((a, b) => a.name.localeCompare(b.name));
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function DestinationSearch({ value, onChange, onSelect, id = 'destination-search', required = false, mode = 'all', countryCode = '', suggestions = [], disabled = false }) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [remote, setRemote] = useState({ query: '', suggestions: [] });
  const list = useRef(null);
  const query = value.trim();
  const scope = mode === 'city' ? countryCode : '';
  const live = remote.query === query && remote.scope === scope && mode !== 'country' ? remote.suggestions : [];
  const localSource = mode === 'country' ? countries : mode === 'city'
    ? [...suggestions, ...localCities].filter(place => place.countryCode === scope) : places;
  const alias = mode === 'country' ? countryCodeForName(query) : '';
  const seen = new Set(live.map(place => normalize(mode === 'city' ? place.name : place.label)));
  const local = query || mode !== 'all' ? localSource.filter(place => {
    const key = normalize(place.label);
    const matches = !query || key.startsWith(normalize(query)) ||
      (alias && alias === place.countryCode) || (query.toLowerCase() === 'nyc' && place.name === 'New York');
    const identity = mode === 'city' ? normalize(place.name) : key;
    if (!matches || seen.has(identity)) return false;
    seen.add(identity);
    return true;
  }).slice(0, 30) : [];
  const options = [...live, ...local];
  const expanded = open && options.length > 0;
  const listId = id + '-options';

  useEffect(() => {
    if (!open || query.length < 2 || mode === 'country' || disabled) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, ...(scope && { countryCode: scope }) });
        const data = await api('/discovery/suggestions?' + params, { signal: request.signal });
        if (!request.signal.aborted) {
          setRemote({ query, scope, suggestions: scope
            ? data.suggestions.filter(place => place.kind === 'City' && place.countryCode === scope) : data.suggestions });
          setHighlight(-1);
        }
      } catch {
        // Local matches are available immediately while the live service is offline.
      }
    }, 270);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [open, query, scope, mode, disabled]);

  useEffect(() => {
    if (expanded && highlight >= 0) list.current?.children[highlight]?.scrollIntoView({ block: 'nearest' });
  }, [expanded, highlight]);

  function choose(place) {
    onSelect(place);
    setOpen(false);
    setHighlight(-1);
  }

  function handleKeys(event) {
    if (event.key === 'Escape') {
      if (open) event.preventDefault();
      setOpen(false);
      setHighlight(-1);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      const next = event.key === 'ArrowDown' ? highlight + 1 : highlight < 0 ? options.length - 1 : highlight - 1;
      setHighlight((next + options.length) % options.length);
    }
    if (event.key === 'Enter' && expanded) {
      const option = options[highlight] || (mode === 'country' && options.length === 1 ? options[0] : undefined);
      if (option) {
        event.preventDefault();
        choose(option);
      }
    }
  }

  return (
    <div className="search-control destination-picker">
      <MapPin size={18} aria-hidden="true" />
      <input className="form-control" id={id} value={value} maxLength={100} required={required} disabled={disabled}
        role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && highlight >= 0 ? listId + '-' + highlight : undefined}
        placeholder={mode === 'country' ? 'Search countries' : mode === 'city' ? 'Search cities' : 'Search any city or country'} onChange={event => {
          onChange(event.target.value);
          setHighlight(-1);
          setOpen(true);
        }} onFocus={() => setOpen(true)} onBlur={() => {
          setOpen(false);
          setHighlight(-1);
        }} onKeyDown={handleKeys} />
      {expanded && (
        <div className="destination-menu">
          <ul id={listId} ref={list} role="listbox" aria-label="Matching destinations">
            {options.map((place, index) => (
              <li key={place.id || place.label} id={listId + '-' + index} role="option"
                aria-selected={index === highlight} className={place.id ? 'maps-option' : undefined}
                onMouseDown={event => event.preventDefault()} onClick={() => choose(place)}>
                <span>{place.label}</span><small>{place.kind}</small>
              </li>
            ))}
          </ul>
          {live.length > 0 && <div className="maps-credit"><span translate="no">Google Maps</span>
            {[...new Set(live.flatMap(place => (place.attributions || []).map(item => item.provider)))].filter(Boolean).map(provider =>
              <span key={provider}>{' ? ' + provider}</span>)}
          </div>}
        </div>
      )}
    </div>
  );
}
