import { Router } from 'express';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { worldwideCountries } from './countries.js';
import { countryCodes, normalizePlaceName } from './trip-destination.js';
import { fail } from './http.js';

export const destinationTools = Router();
const require = createRequire(join(process.env.LAMBDA_TASK_ROOT || process.cwd(), 'package.json'));
const limit = rateLimit({
  windowMs: 60_000, limit: 20, message: { message: 'Too many lookups. Try again in a minute.' },
});

async function getJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Provider unavailable');
  return response.json();
}

async function weatherLocation(input) {
  const [city, ...qualifiers] = input.split(',').map(part => part.trim());
  const params = new URLSearchParams({ name: city, language: 'en', count: '12' });
  const { results = [] } = await getJson('https://geocoding-api.open-meteo.com/v1/search?' + params);
  const match = results.find(item => qualifiers.every(part =>
    [item.country, item.country_code, item.admin1, item.admin2].some(value => value && normalizePlaceName(value) === normalizePlaceName(part))));
  return match && { lat: match.latitude, lon: match.longitude, label: [match.name, match.country].filter(Boolean).join(', ') };
}

destinationTools.get('/weather-fit', limit, async (req, res) => {
  const { place, month: rawMonth, preferred } = req.query;
  const month = Number(rawMonth);
  if (typeof place !== 'string' || place.trim().length < 2 || place.length > 100 ||
      !Number.isInteger(month) || month < 1 || month > 12 || !['rain', 'sun', 'warm', 'snow'].includes(preferred)) {
    fail(400, 'Enter a city, travel month and preferred condition.');
  }
  let location;
  try {
    location = ['new york', 'new york city', 'nyc'].includes(normalizePlaceName(place.split(',')[0]))
      ? { lat: 40.7128, lon: -74.006, label: 'New York City, United States' }
      : await weatherLocation(place.trim());
  } catch {
    fail(503, 'The destination lookup is temporarily unavailable.');
  }
  if (!location) fail(404, 'City not found. Try including the country.');

  const endYear = new Date().getUTCFullYear() - 1;
  const startYear = endYear - 4;
  const params = new URLSearchParams({
    latitude: location.lat, longitude: location.lon, start_date: startYear + '-01-01',
    end_date: endYear + '-12-31', timezone: 'auto', models: 'era5',
    daily: 'rain_sum,snowfall_sum,weather_code,temperature_2m_max',
  });
  let daily;
  try {
    ({ daily } = await getJson('https://archive-api.open-meteo.com/v1/archive?' + params));
  } catch {
    fail(503, 'Historical weather data is temporarily unavailable. Try again later.');
  }
  const days = daily?.time?.flatMap((date, index) => {
    if (Number(date.slice(5, 7)) !== month) return [];
    const values = [daily.rain_sum?.[index], daily.snowfall_sum?.[index], daily.weather_code?.[index], daily.temperature_2m_max?.[index]];
    return values.every(Number.isFinite) ? [values] : [];
  }) || [];
  if (!days.length) fail(503, 'There is insufficient data to compare weather for this destination.');
  const share = predicate => Math.round(100 * days.filter(predicate).length / days.length);
  const conditions = {
    rain: share(([rain]) => rain >= 1),
    sun: share(([, , code]) => code === 0 || code === 1),
    warm: share(([, , , high]) => high >= 25),
    snow: share(([, snow]) => snow >= 1),
  };
  const averageHigh = Math.round(days.reduce((sum, day) => sum + day[3], 0) / days.length);
  res.json({ location: location.label, month, preferred, conditions, averageHigh, startYear, endYear });
});

destinationTools.get('/flag/:code', (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!countryCodes.has(code)) fail(404, 'Country not found.');
  const directory = dirname(require.resolve('flag-icons/package.json'));
  const file = name => join(directory, 'flags', '4x3', name + '.svg');
  const path = file(code.toLowerCase());
  res.set('Cache-Control', 'public, max-age=86400');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.sendFile(existsSync(path) ? path : file('xx'));
});

const localPhotos = { PK: 'pakistan-hunza.webp', AE: 'dubai.webp', AZ: 'baku.webp', MY: 'malaysia-kl.webp' };
const cachedPhotos = new Map();
destinationTools.get('/country-photo/:code', limit, async (req, res) => {
  const country = worldwideCountries.find(item => item.code === req.params.code.toUpperCase());
  if (!country) fail(404, 'Country not found.');
  if (localPhotos[country.code]) return res.json({ url: '/images/' + localPhotos[country.code] });
  if (cachedPhotos.has(country.code)) return res.json(cachedPhotos.get(country.code));
  try {
    const params = new URLSearchParams({
      action: 'query', prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '700', pilicense: 'free',
      titles: country.code === 'GE' ? 'Georgia (country)' : country.name, redirects: '1', format: 'json', formatversion: '2',
    });
    const headers = { 'User-Agent': 'Tripper/1.0 (country comparison student project)' };
    const { query } = await getJson('https://en.wikipedia.org/w/api.php?' + params, { headers });
    const page = query?.pages?.[0];
    if (!page?.thumbnail?.source?.startsWith('https://upload.wikimedia.org/') || !page.pageimage) return res.json({});
    const photo = { url: page.thumbnail.source, credit: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.pageimage) };
    cachedPhotos.set(country.code, photo);
    res.json(photo);
  } catch {
    res.json({});
  }
});

destinationTools.get('/place-reviews', limit, async (req, res) => {
  const { q } = req.query;
  if (typeof q !== 'string' || q.trim().length < 2 || q.length > 150) fail(400, 'Enter a particular place to look up.');
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return res.json({ available: false });
  try {
    const data = await getJson('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.reviews,places.googleMapsUri,places.attributions',
      },
      body: JSON.stringify({ textQuery: q.trim(), pageSize: 1 }),
    });
    res.json({ available: true, place: data.places?.[0] || null });
  } catch {
    fail(503, 'Google Maps reviews are temporarily unavailable.');
  }
});

destinationTools.get('/city-photo', limit, async (req, res) => {
  const { city, countryCode } = req.query;
  const country = worldwideCountries.find(item => item.code === countryCode);
  if (!country || typeof city !== 'string' || !city.trim() || city.length > 100) fail(400, 'Choose a valid city.');
  const key = countryCode + ':' + normalizePlaceName(city);
  if (cachedPhotos.has(key)) return res.json(cachedPhotos.get(key));
  try {
    const titles = [city.trim() + ', ' + country.name, city.trim()].map(title => title.replace(/[|]/g, ' '));
    const params = new URLSearchParams({
      action: 'query', prop: 'pageimages|pageprops', piprop: 'thumbnail|name', pithumbsize: '700', pilicense: 'free',
      titles: titles.join('|'), redirects: '1', format: 'json', formatversion: '2',
    });
    const headers = { 'User-Agent': 'Tripper/1.0 (travel rankings student project)' };
    const { query } = await getJson('https://en.wikipedia.org/w/api.php?' + params, { headers });
    const page = query?.pages?.find(row => row.pageprops?.disambiguation === undefined &&
      row.pageimage && row.thumbnail?.source?.startsWith('https://upload.wikimedia.org/'));
    if (!page) return res.json({});
    const photo = { url: page.thumbnail.source, credit: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.pageimage) };
    if (cachedPhotos.size >= 500) cachedPhotos.delete(cachedPhotos.keys().next().value);
    cachedPhotos.set(key, photo);
    res.json(photo);
  } catch {
    res.json({});
  }
});

