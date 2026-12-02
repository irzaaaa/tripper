import { worldwideCountries } from './countries.js';

const endpoint = 'https://places.googleapis.com/v1/places';
const names = new Map(worldwideCountries.map(({ code, name }) => [code, name]));
const displayFields = ['id', 'displayName', 'location', 'formattedAddress', 'addressComponents', 'types', 'attributions'];
export const hasGooglePlaces = () => Boolean(process.env.GOOGLE_PLACES_API_KEY);
export const validGooglePlaceId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);

export function googleMapsSearch(query, placeId) {
  const params = new URLSearchParams({ api: '1', query });
  if (validGooglePlaceId(placeId)) params.set('query_place_id', placeId);
  return 'https://www.google.com/maps/search/?' + params;
}

export async function googlePlaceRequest(path, fields, body) {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return null;
  const response = await fetch(endpoint + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': fields.join(','),
    },
    signal: AbortSignal.timeout(6500),
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error('Google Places is unavailable.');
  return response.json();
}

function parsePlace(place) {
  if (!validGooglePlaceId(place?.id) || !place.displayName?.text) return null;
  const { latitude: lat, longitude: lon } = place.location ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const components = place.addressComponents ?? [];
  const countryCode = components.find(item => item.types?.includes('country'))?.shortText?.toUpperCase() || '';
  const state = components.find(item => item.types?.includes('administrative_area_level_1'))?.longText;
  return {
    id: place.id, name: place.displayName.text, address: place.formattedAddress,
    countryCode, state, lat, lon, types: place.types || [],
    attributions: (place.attributions || []).map(({ provider, providerUri }) => ({ provider, providerUri })),
  };
}

export async function googleDestinations(query, countryCode) {
  const data = await googlePlaceRequest(':searchText', displayFields.map(field => 'places.' + field), {
    textQuery: countryCode && names.has(countryCode) ? query + ', ' + names.get(countryCode) : query,
    languageCode: 'en', ...(countryCode && { regionCode: countryCode.toLowerCase() }),
    pageSize: 12,
  });
  return (data?.places || []).map(parsePlace).filter(place => {
    if (!place || (countryCode && place.countryCode !== countryCode)) return false;
    const city = place.types.some(type => ['locality', 'postal_town', 'administrative_area_level_2', 'sublocality', 'neighborhood'].includes(type));
    return city || (!countryCode && place.types.includes('country'));
  }).map(place => ({
    ...place, id: 'google:' + place.id, mapsSource: 'google',
    kind: place.types.includes('country') ? 'Country' : 'City',
    label: [...new Set([place.name, place.state, names.get(place.countryCode)].filter(Boolean))].join(', '),
  }));
}

const themes = {
  Nature: 'parks and nature attractions', Adventure: 'hiking and outdoor attractions',
  Culture: 'museums and historical attractions', Food: 'food markets and local restaurants',
  Relaxation: 'gardens and relaxing tourist attractions',
};
export const placeSearchTheme = category => themes[category] || 'tourist attractions';

export async function googleAttractions(destination, countryCode, category) {
  const data = await googlePlaceRequest(':searchText', displayFields.map(field => 'places.' + field), {
    textQuery: placeSearchTheme(category) + ' in ' + destination,
    languageCode: 'en', ...(countryCode && { regionCode: countryCode.toLowerCase() }),
    pageSize: 15,
  });
  const places = (data?.places || []).map(parsePlace).filter(place =>
    place && (!countryCode || countryCode === place.countryCode) &&
      !place.types.some(type => ['country', 'locality', 'postal_town'].includes(type)));
  return places.map(place => ({
    id: place.id, googlePlaceId: place.id, name: place.name, address: place.address,
    location: { lat: place.lat, lon: place.lon }, category, priceRank: null,
    mapsUrl: googleMapsSearch(place.name + ', ' + destination, place.id), attributions: place.attributions,
  }));
}

export async function googleSavedPlace(id) {
  if (!validGooglePlaceId(id)) return null;
  const place = parsePlace(await googlePlaceRequest('/' + encodeURIComponent(id), displayFields));
  return place && { name: place.name, location: { lat: place.lat, lon: place.lon }, attributions: place.attributions };
}
