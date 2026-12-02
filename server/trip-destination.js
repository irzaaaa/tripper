import { worldwideCountries } from './countries.js';

export const countryCodes = new Set(worldwideCountries.map(country => country.code));
export const normalizePlaceName = value => value.normalize('NFKD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const countryNames = new Map(worldwideCountries.map(country => [normalizePlaceName(country.name), country.code]));
countryNames.set('usa', 'US');
countryNames.set('uk', 'GB');
countryNames.set('uae', 'AE');

export function countryCodeForName(value) {
  return countryNames.get(normalizePlaceName(value)) || '';
}

export function tripDestinationKey(name, countryCode = '') {
  const parts = name.split(',').map(normalizePlaceName).filter(Boolean);
  const city = parts[0];
  const country = countryNames.get(parts.at(-1)) || countryCode;
  if ((!country || country === 'US') && ['nyc', 'new york city', 'new york'].includes(city)) return 'new york:US';
  return country ? city + ':' + country : parts.join(',');
}

export function destinationCityName(name, countryCode) {
  const city = name.split(',')[0].trim();
  const key = normalizePlaceName(city);
  if (countryNames.has(key)) return '';
  if (countryCode === 'US' && ['nyc', 'new york', 'new york city'].includes(key)) return 'New York City';
  return city;
}

export function visitedCityKey(countryCode, city) {
  const key = normalizePlaceName(city);
  return countryCode === 'US' && ['nyc', 'new york', 'new york city'].includes(key) ? 'new york city' : key;
}

export function completedCity(trip) {
  return trip.visitedCity ?? (trip.destinationCity || destinationCityName(trip.destinationName, trip.visitedCountryCode));
}
