import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { SelectMenu } from './TripControls.jsx';

const embedKey = import.meta.env.VITE_GOOGLE_MAPS_EMBED_KEY || '';
const locationText = location => Number.isFinite(location?.lat) && Number.isFinite(location?.lon)
  ? location.lat + ',' + location.lon : '';

export function mapSearch(query, location, googlePlaceId) {
  const params = new URLSearchParams({ api: '1', query: googlePlaceId ? query : locationText(location) || query });
  if (googlePlaceId) params.set('query_place_id', googlePlaceId);
  return 'https://www.google.com/maps/search/?' + params;
}

function stopQuery(stop, destination) {
  return stop ? stop.name + ', ' + destination : destination;
}

function embedPoint(stop, destination) {
  return stop.googlePlaceId ? 'place_id:' + stop.googlePlaceId
    : locationText(stop.location) || stopQuery(stop, destination);
}

function embedUrl(selected, dayStops, destination) {
  if (!embedKey) return '';
  const params = new URLSearchParams({ key: embedKey });
  if (!selected && dayStops.length >= 2) {
    const route = dayStops.slice(0, 12);
    params.set('origin', embedPoint(route[0], destination));
    params.set('destination', embedPoint(route.at(-1), destination));
    if (route.length > 2) params.set('waypoints', route.slice(1, -1).map(stop => embedPoint(stop, destination)).join('|'));
    return 'https://www.google.com/maps/embed/v1/directions?' + params;
  }
  const point = selected || dayStops[0];
  params.set('q', point ? embedPoint(point, destination) : destination);
  const mode = point && !point.googlePlaceId && !locationText(point.location) ? 'search' : 'place';
  return 'https://www.google.com/maps/embed/v1/' + mode + '?' + params;
}

function routeLink(points, destination) {
  const route = points.slice(0, 5);
  const first = route[0];
  const last = route.at(-1);
  const middle = route.slice(1, -1);
  const params = new URLSearchParams({
    api: '1', origin: locationText(first.location) || stopQuery(first, destination),
    destination: locationText(last.location) || stopQuery(last, destination),
  });
  if (first.googlePlaceId) params.set('origin_place_id', first.googlePlaceId);
  if (last.googlePlaceId) params.set('destination_place_id', last.googlePlaceId);
  if (middle.length) {
    params.set('waypoints', middle.map(stop => locationText(stop.location) || stopQuery(stop, destination)).join('|'));
    if (middle.every(stop => stop.googlePlaceId)) params.set('waypoint_place_ids', middle.map(stop => stop.googlePlaceId).join('|'));
  }
  return 'https://www.google.com/maps/dir/?' + params;
}

export default function PlacesMap({ stops, destination }) {
  const [selection, setSelection] = useState('');
  const [day, setDay] = useState('');
  const usableStops = stops.filter(stop => stop.name?.trim());
  const selected = usableStops.find(stop => String(stop.id) === selection);
  const days = [...new Set(usableStops.map(stop => stop.day))];
  const currentDay = days.includes(day) ? day : days[0];
  const dayStops = usableStops.filter(stop => stop.day === currentDay);
  const routeStops = dayStops.filter(stop => stop.googlePlaceId || locationText(stop.location));
  const activeStop = selected || (routeStops.length === 1 ? routeStops[0] : null);
  const embed = embedUrl(selected, routeStops, destination);
  const directions = selected || routeStops.length < 2
    ? mapSearch(stopQuery(activeStop, destination), activeStop?.location, activeStop?.googlePlaceId)
    : routeLink(routeStops, destination);

  return (
    <section className="surface places-map" aria-label="Trip map">
      <h3><MapPin size={20} aria-hidden="true" /> Google Maps</h3>
      {days.length > 1 && <div className="mb-3">
        <label className="form-label" htmlFor="map-day">Itinerary day</label>
        <SelectMenu id="map-day" value={currentDay}
          options={days.map(value => ({ value, label: 'Day ' + value }))} onChange={value => { setDay(value); setSelection(''); }} />
      </div>}
      {dayStops.length > 0 && <div className="mb-3">
        <label className="form-label" htmlFor="map-stop">Show on map</label>
        <SelectMenu id="map-stop" value={selected ? selection : ''}
          options={[{ value: '', label: routeStops.length >= 2 ? 'Day route' : 'Destination overview' },
            ...dayStops.map(stop => ({ value: String(stop.id), label: stop.name }))]} onChange={setSelection} />
      </div>}
      {embed && <iframe className="interactive-trip-map" title="Google Maps trip route" loading="lazy" src={embed}
        referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
      <a className="btn btn-outline-primary" href={directions} target="_blank" rel="noreferrer">
        {selected ? 'Open stop in Google Maps' : routeStops.length >= 2 ? 'Open route in Google Maps' : 'Open destination in Google Maps'}
      </a>
      {!embed && dayStops.length > 0 && <ul className="mt-3 mb-0">
        {dayStops.map(stop => <li key={stop.id}>
          <a href={mapSearch(stopQuery(stop, destination), stop.location, stop.googlePlaceId)} target="_blank" rel="noreferrer">{stop.name}</a>
        </li>)}
      </ul>}
    </section>
  );
}
