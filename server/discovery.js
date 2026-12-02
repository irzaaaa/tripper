import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { categories, MAX_BUDGET } from './travel.js';
import { countryCodes } from './trip-destination.js';
import { catalogPlaces } from './places-catalog.js';
import { googleAttractions, googleDestinations, googleMapsSearch, googleSavedPlace,
  hasGooglePlaces, placeSearchTheme, validGooglePlaceId } from './google-places.js';
import { aiTripPlaces } from './travel-assistant.js';
export { aiTip } from './travel-assistant.js';

export const discovery = Router();
discovery.use(rateLimit({
  windowMs: 60_000,
  limit: 30,
  message: { message: 'Too many searches. Try again in a minute.' },
}));

export async function findPlaces(query, countryCode = '') {
  return googleDestinations(query, countryCode);
}

discovery.get('/suggestions', async (request, response) => {
  const { q: input, countryCode = '' } = request.query;
  if (countryCode && !countryCodes.has(countryCode)) return response.status(400).json({ message: 'Choose a valid country.' });
  if (!hasGooglePlaces() || typeof input !== 'string' || input.length > 100 || input.trim().length < 2) {
    return response.json({ suggestions: [] });
  }
  try {
    const suggestions = await findPlaces(input.trim(), countryCode);
    response.json({ suggestions });
  } catch {
    response.status(502).json({ message: 'Google Maps destination suggestions are temporarily unavailable.' });
  }
});

function rankedCatalog(name, category, budget) {
  return catalogPlaces(name)
    .filter(place => budget !== 0 || place.priceRank === 0)
    .sort((a, b) => (b.category === category) - (a.category === category) ||
      (budget === null ? 0 : (a.priceRank ?? 1) - (b.priceRank ?? 1)))
    .map(place => ({ ...place, mapsUrl: googleMapsSearch(place.name + ', ' + name) }));
}

async function discoverPlaces(name, category, budget, countryCode) {
  if (hasGooglePlaces() && budget !== 0) {
    try {
      const places = await googleAttractions(name, countryCode, category);
      if (places.length) return { places, source: 'google' };
    } catch {
      // Preserve the catalogue when Google Places is temporarily unreachable.
    }
  }
  const places = rankedCatalog(name, category, budget);
  return { places, source: places.length ? 'catalog' : 'search' };
}

export async function itineraryActivities(name, preferences, dailyBudget, countryCode, days = 1) {
  const requested = [...new Set(preferences.filter(item => categories.includes(item)))];
  const primary = requested[0] ?? '';
  const result = await discoverPlaces(name, primary, dailyBudget, countryCode);
  if (result.places.length) {
    return {
      source: result.source,
      activities: result.places.map(place => ({
        name: place.name.slice(0, 100), category: place.category || '', cost: 0, location: place.location,
        ...(place.googlePlaceId && { googlePlaceId: place.googlePlaceId, attributions: place.attributions }),
      })),
    };
  }
  const suggestions = await aiTripPlaces({ destination: name, days, dailyBudget, preferences: requested });
  if (suggestions.length) return { source: 'ai', activities: suggestions };
  const interests = [...new Set([...requested, 'Culture', 'Nature', 'Food', 'Relaxation'])];
  return {
    source: 'search',
    activities: interests.map(category => ({
      name: ((dailyBudget === 0 ? 'Free ' : '') + placeSearchTheme(category)).slice(0, 100),
      category, cost: 0,
    })),
  };
}

export async function hydrateGoogleStops(trip) {
  if (!trip || !hasGooglePlaces()) return trip;
  const data = typeof trip.toJSON === 'function' ? trip.toJSON() : trip;
  const ids = [...new Set(data.days.flatMap(day => day.activities.map(activity => activity.googlePlaceId)))].filter(validGooglePlaceId);
  if (!ids.length) return trip;
  const visible = new Map();
  await Promise.all(ids.slice(0, 18).map(async id => {
    try {
      const details = await googleSavedPlace(id);
      if (details) visible.set(id, details);
    } catch {
      // The saved Place ID still supports opening the stop in Google Maps.
    }
  }));
  return {
    ...data,
    days: data.days.map(day => ({
      ...day,
      activities: day.activities.map(activity => ({ ...activity, ...visible.get(activity.googlePlaceId) })),
    })),
  };
}

discovery.get('/recommendations', async (request, response) => {
  const { q, category = '', maxCost = '', placeId = '', countryCode = '' } = request.query;
  if (typeof q !== 'string' || !q.trim() || q.length > 100 ||
      (category && !categories.includes(category)) ||
      typeof placeId !== 'string' || placeId.length > 300 ||
      (countryCode && !countryCodes.has(countryCode)) ||
      typeof maxCost !== 'string' || (maxCost !== '' &&
        (!/^\d+(\.\d{1,2})?$/.test(maxCost) || Number(maxCost) > MAX_BUDGET))) {
    return response.status(400).json({ message: 'Enter a valid destination, style and daily budget.' });
  }
  const budget = maxCost === '' ? null : Number(maxCost);
  const { places, source } = await discoverPlaces(q.trim(), category, budget, countryCode);
  const fallback = source === 'search' && [{
    id: 'google-maps-search', name: 'Find ' + placeSearchTheme(category) + ' in ' + q.trim(),
    mapsUrl: googleMapsSearch(placeSearchTheme(category) + ' in ' + q.trim()),
  }];
  response.json({ recommendations: fallback || places, source, unresolved: false, economical: budget !== null && budget < 15000 });
});
