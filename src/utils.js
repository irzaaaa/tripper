export { categories } from '../server/travel.js';

const currency = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function money(amount) {
  return currency.format(amount);
}

const apiOrigin = (import.meta.env?.VITE_API_ORIGIN || '').replace(/\/$/, '');

export const apiUrl = path => apiOrigin + '/api' + path;

export async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(apiUrl(path), {
    method,
    signal,
    credentials: apiOrigin ? 'include' : 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || 'The request could not be completed.');
  if (data === null) throw new Error('The server did not return a response.');
  return data;
}
