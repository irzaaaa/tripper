import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireUser } from './auth.js';
import { fail, requestBody } from './http.js';
import { CountryReview, Destination, PlaceReview, WalletExpense } from './models.js';

import { travelChat } from './travel-assistant.js';
import { countryCodes, normalizePlaceName } from './trip-destination.js';
import { worldwideCountries } from './countries.js';

export const features = Router();
const publicLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
const cache = new Map();

async function fetchJson(url, timeout = 12000) {
  const response = await fetch(url, { headers: { 'User-Agent': 'Tripper/1.0 travel-planning student project' }, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`External service returned ${response.status}`);
  return response.json();
}

// Worldwide country catalogue. Fetch once, cache in memory, then search locally.
// This is more reliable than calling the provider's name endpoint for every keystroke.
function normalizeCountry(country) {
  return {
    code: country.cca2,
    name: country.name?.common || country.name?.official || country.cca2,
    officialName: country.name?.official || country.name?.common || '',
    region: country.region || 'Not listed',
    subregion: country.subregion || '',
    capital: country.capital?.[0] || 'Not listed',
    population: country.population ?? null,
    currencies: Object.entries(country.currencies || {}).map(([code, value]) => ({
      code, name: value.name || code, symbol: value.symbol || '',
    })),
    languages: Object.values(country.languages || {}),
    flag: country.flags?.svg || country.flags?.png || '',
  };
}

const countryAliases = {
  PK: ['pak'],
  US: ['usa', 'united states of america', 'america'],
  GB: ['uk', 'great britain', 'britain', 'england'],
  AE: ['uae', 'emirates'],
  AZ: ['baku'],
  KR: ['korea', 'republic of korea'],
  KP: ['dprk'],
  RU: ['russian federation'],
  TR: ['turkiye', 'turkey'],
  CZ: ['czech republic'],
  CI: ['ivory coast', 'cote divoire'],
  NL: ['the netherlands', 'holland'],
};

const fallbackCountryRows = [
  ['PK','Pakistan','Asia','Southern Asia','Islamabad','PKR','Pakistani rupee','Urdu'],
  ['IN','India','Asia','Southern Asia','New Delhi','INR','Indian rupee','Hindi'],
  ['AE','United Arab Emirates','Asia','Western Asia','Abu Dhabi','AED','UAE dirham','Arabic'],
  ['GB','United Kingdom','Europe','Northern Europe','London','GBP','Pound sterling','English'],
  ['US','United States','Americas','North America','Washington, D.C.','USD','United States dollar','English'],
  ['CA','Canada','Americas','North America','Ottawa','CAD','Canadian dollar','English'],
  ['AU','Australia','Oceania','Australia and New Zealand','Canberra','AUD','Australian dollar','English'],
  ['MY','Malaysia','Asia','South-Eastern Asia','Kuala Lumpur','MYR','Malaysian ringgit','Malay'],
  ['AZ','Azerbaijan','Asia','Western Asia','Baku','AZN','Azerbaijani manat','Azerbaijani'],
  ['TR','Turkey','Asia','Western Asia','Ankara','TRY','Turkish lira','Turkish'],
  ['SA','Saudi Arabia','Asia','Western Asia','Riyadh','SAR','Saudi riyal','Arabic'],
  ['FR','France','Europe','Western Europe','Paris','EUR','Euro','French'],
  ['DE','Germany','Europe','Western Europe','Berlin','EUR','Euro','German'],
  ['IT','Italy','Europe','Southern Europe','Rome','EUR','Euro','Italian'],
  ['JP','Japan','Asia','Eastern Asia','Tokyo','JPY','Japanese yen','Japanese'],
  ['CN','China','Asia','Eastern Asia','Beijing','CNY','Chinese yuan','Chinese'],
  ['IE','Ireland','Europe','Northern Europe','Dublin','EUR','Euro','English'],
  ['ID','Indonesia','Asia','South-Eastern Asia','Jakarta','IDR','Indonesian rupiah','Indonesian'],
  ['TH','Thailand','Asia','South-Eastern Asia','Bangkok','THB','Thai baht','Thai'],
  ['SG','Singapore','Asia','South-Eastern Asia','Singapore','SGD','Singapore dollar','English'],
  ['QA','Qatar','Asia','Western Asia','Doha','QAR','Qatari riyal','Arabic'],
  ['OM','Oman','Asia','Western Asia','Muscat','OMR','Omani rial','Arabic'],
  ['EG','Egypt','Africa','Northern Africa','Cairo','EGP','Egyptian pound','Arabic'],
  ['NP','Nepal','Asia','Southern Asia','Kathmandu','NPR','Nepalese rupee','Nepali'],
  ['LK','Sri Lanka','Asia','Southern Asia','Sri Jayawardenepura Kotte','LKR','Sri Lankan rupee','Sinhala'],
  ['BD','Bangladesh','Asia','Southern Asia','Dhaka','BDT','Bangladeshi taka','Bengali'],
  ['MV','Maldives','Asia','Southern Asia','Malé','MVR','Maldivian rufiyaa','Dhivehi'],
  ['CH','Switzerland','Europe','Western Europe','Bern','CHF','Swiss franc','German'],
].map(([cca2,name,region,subregion,capital,currency,currencyName,language]) => ({
  cca2, name:{common:name,official:name}, region, subregion, capital:[capital],
  currencies:{[currency]:{name:currencyName}}, languages:{main:language}, flags:{}
}));

function completeCatalogue(details) {
  const rows = new Map(worldwideCountries.map(({ code, name }) => [
    code, { cca2: code, name: { common: name } },
  ]));
  for (const country of details) if (country.cca2) rows.set(country.cca2, country);
  return [...rows.values()].sort((a, b) => a.name.common.localeCompare(b.name.common));
}

let countryCataloguePromise;
let countryCatalogueAt = 0;
async function getCountryCatalogue() {
  if (countryCataloguePromise && Date.now() - countryCatalogueAt < 6 * 60 * 60 * 1000) return countryCataloguePromise;
  countryCatalogueAt = Date.now();
  countryCataloguePromise = (async () => {
    try {
      const fields = 'name,cca2,cca3,region,subregion,capital,population,currencies,languages,flags';
      const data = await fetchJson(`https://restcountries.com/v3.1/all?fields=${fields}`, 6000);
      if (!Array.isArray(data) || data.length < 150) throw new Error('Incomplete country catalogue');
      return { rows: completeCatalogue(data), source: 'REST Countries' };
    } catch {
      countryCatalogueAt = Date.now() - 5 * 60 * 60 * 1000 - 55 * 60 * 1000;
      return { rows: completeCatalogue(fallbackCountryRows), source: 'Tripper offline catalogue' };
    }
  })();
  return countryCataloguePromise;
}

function cleanSearch(value) {
  return String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/['?]/g, '').toLowerCase().trim();
}

features.get('/countries', publicLimit, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const { rows, source } = await getCountryCatalogue();
  if (!q) return res.json({ countries: rows.map(normalizeCountry), source });
  if (q.length < 2) return res.json({ countries: [], source });
  const term = cleanSearch(q);
  const countries = rows.map(country => {
    const normalized = normalizeCountry(country);
    const names = [normalized.name, normalized.officialName, ...(countryAliases[country.cca2] || [])].map(cleanSearch);
    const exact = names.includes(term) || cleanSearch(country.cca2) === term || cleanSearch(country.cca3) === term;
    const partial = names.some(name => name.includes(term));
    return { country: normalized, score: exact ? 2 : Number(partial) };
  }).filter(match => match.score).sort((a, b) => b.score - a.score).map(match => match.country);
  res.json({ countries, source, cached: source === 'REST Countries' });
});

function reviewTarget(countryCode, place) {
  if (!countryCodes.has(countryCode)) fail(400, 'Choose a valid country.');
  if (place === undefined) return { model: CountryReview, filter: { countryCode } };
  if (typeof place !== 'string' || place.trim().length < 2 || place.length > 120) fail(400, 'Enter a valid place name.');
  const placeKey = normalizePlaceName(place);
  if (placeKey.length < 2) fail(400, 'Enter a valid place name.');
  return { model: PlaceReview, filter: { countryCode, placeKey } };
}

// Reviews are public to read; only signed-in users can post. A visit declaration is required.
features.get('/reviews', publicLimit, async (req, res) => {
  const code = typeof req.query.countryCode === 'string' ? req.query.countryCode.toUpperCase() : '';
  const { model, filter } = reviewTarget(code, req.query.place);
  const reviews = await model.find(filter).sort({ createdAt: -1 }).limit(50).populate('user', 'name').lean();
  const stats = await model.aggregate([{ $match: filter }, { $group: { _id: '$countryCode', average: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  res.json({ reviews: reviews.map(r => ({ id: String(r._id), rating: r.rating, text: r.text, createdAt: r.createdAt, userName: r.user?.name || 'Tripper traveller' })), average: stats[0]?.average || 0, count: stats[0]?.count || 0 });
});
features.post('/reviews', requireUser, async (req, res) => {
  const body = requestBody(req);
  const countryCode = typeof body.countryCode === 'string' ? body.countryCode.toUpperCase() : '';
  const rating = Number(body.rating);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const { model, filter } = reviewTarget(countryCode, body.place);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'Choose a rating from 1 to 5 stars.');
  if (text.length < 15 || text.length > 1500) fail(400, 'Write a review between 15 and 1,500 characters.');
  if (body.visited !== true) fail(400, 'Please confirm that you have visited this destination.');
  const review = await model.findOneAndUpdate({ user: req.user._id, ...filter }, { $set: { rating, text }, $setOnInsert: { user: req.user._id, ...filter, createdAt: new Date() } }, { new: true, upsert: true, runValidators: true });
  res.status(201).json({ review: { id: String(review._id), rating, text, createdAt: review.createdAt, userName: req.user.name } });
});

// Visa rules are deliberately not guessed. This endpoint supplies preparation guidance and official portal references;
// it labels the actual visa decision as unverified until a government/consular provider is connected.
const officialPortals = {
  AE: { name: 'UAE Government Portal', url: 'https://u.ae/en/information-and-services/visa-and-emirates-id' },
  MY: { name: 'Malaysia Immigration Department', url: 'https://www.imi.gov.my/' },
  AZ: { name: 'Azerbaijan State Migration Service / e-Visa', url: 'https://evisa.gov.az/en/' },
  PK: { name: 'Pakistan Online Visa System', url: 'https://visa.nadra.gov.pk/' },
  GB: { name: 'UK Government – Check if you need a visa', url: 'https://www.gov.uk/check-uk-visa' },
  US: { name: 'US Department of State – Visas', url: 'https://travel.state.gov/content/travel/en/us-visas.html' },
  CA: { name: 'Government of Canada – Immigration and citizenship', url: 'https://www.canada.ca/en/services/immigration-citizenship.html' },
  AU: { name: 'Australian Department of Home Affairs', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-finder' },
};
features.get('/visa-readiness', publicLimit, async (req, res) => {
  const nationality = typeof req.query.nationality === 'string' ? req.query.nationality.toUpperCase() : '';
  const destination = typeof req.query.destination === 'string' ? req.query.destination.toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(nationality) || !/^[A-Z]{2}$/.test(destination)) fail(400, 'Select a valid nationality and destination country.');
  let names = {};
  try {
    const [a, b] = await Promise.all([fetchJson(`https://restcountries.com/v3.1/alpha/${nationality}?fields=name,cca2`), fetchJson(`https://restcountries.com/v3.1/alpha/${destination}?fields=name,cca2`)]);
    names = { nationality: a.name?.common, destination: b.name?.common };
  } catch { fail(502, 'Country details are temporarily unavailable. Please retry.'); }
  const portal = officialPortals[destination] || null;
  res.json({
    ...names, nationalityCode: nationality, destinationCode: destination,
    visaStatus: 'verification_required', visaMessage: 'Tripper has not verified a live visa decision for this passport and destination. Visa rules depend on nationality, purpose, length of stay and transit route.',
    documents: ['Passport valid for the period required by the destination authority (check the official rule)', 'Completed visa or entry application, if required', 'Recent passport photograph, if required', 'Return/onward travel evidence, if required', 'Accommodation details or invitation, if required', 'Proof of sufficient funds, if required', 'Travel insurance, if required'],
    passportReminder: 'Check the destination authority’s passport-validity rule. Some destinations require several months of validity beyond arrival or departure; do not assume a universal six-month rule.',
    preparation: ['Confirm entry rules for your exact passport nationality and travel purpose', 'Check transit visa rules for every stopover', 'Check permitted stay and entry conditions', 'Keep copies of passport, visa and bookings', 'Recheck requirements shortly before departure'],
    officialSource: portal, generatedAt: new Date().toISOString(),
    notice: 'This is a preparation checklist, not a visa decision. Requirements can change. Verify directly with the destination government, embassy or consulate before booking or travelling.',
  });
});

features.get('/exchange-rates', publicLimit, async (req, res) => {
  const base = typeof req.query.base === 'string' ? req.query.base.toUpperCase() : '';
  const symbols = typeof req.query.symbols === 'string' ? req.query.symbols.toUpperCase().split(',').slice(0, 13) : [];
  if (!/^[A-Z]{3}$/.test(base) || !symbols.length || symbols.some(s => !/^[A-Z]{3}$/.test(s))) fail(400, 'Choose valid three-letter currency codes.');
  try {
    const data = await fetchJson(`https://open.er-api.com/v6/latest/${base}`);
    if (data.result !== 'success') throw new Error('Exchange-rate provider unavailable');
    const rates = Object.fromEntries(symbols.map(code => [code, data.rates?.[code]]).filter(([, rate]) => Number.isFinite(rate)));
    res.json({ base, rates, provider: 'open.er-api.com', updatedAt: data.time_last_update_utc, nextUpdate: data.time_next_update_utc });
  } catch { res.status(502).json({ message: 'Live exchange rates are unavailable. Retry later; do not rely on stale rates.' }); }
});

features.get('/wallet/expenses', requireUser, async (req, res) => {
  const expenses = await WalletExpense.find({ user: req.user._id }).sort({ spentAt: -1 }).limit(200).lean();
  res.json({ expenses });
});
features.post('/wallet/expenses', requireUser, async (req, res) => {
  const body = requestBody(req);
  const amount = Number(body.amount);
  const currency = typeof body.currency === 'string' ? body.currency.toUpperCase() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) fail(400, 'Enter a valid expense amount.');
  if (!/^[A-Z]{3}$/.test(currency)) fail(400, 'Choose a valid currency.');
  if (description.length < 2 || description.length > 100) fail(400, 'Enter an expense description.');
  const expense = await WalletExpense.create({ user: req.user._id, amount, currency, description, category: String(body.category || 'Other').slice(0, 40), spentAt: body.spentAt ? new Date(body.spentAt) : new Date() });
  res.status(201).json({ expense });
});
features.delete('/wallet/expenses/:id', requireUser, async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f\d]{24}$/i.test(id)) fail(400, 'Invalid expense ID.');
  const deleted = await WalletExpense.findOneAndDelete({ _id: id, user: req.user._id });
  if (!deleted) fail(404, 'Expense not found.');
  res.status(204).end();
});

features.post('/optimize', async (req, res) => {
  const body = requestBody(req);
  const days = Array.isArray(body.days) ? body.days.slice(0, 21) : [];
  if (!days.length || days.some(day => !Array.isArray(day.activities))) fail(400, 'Provide a valid itinerary to optimize.');
  const suggestions = [];
  const destination = typeof body.destinationId === 'string' && /^[a-f\d]{24}$/i.test(body.destinationId)
    ? await Destination.findById(body.destinationId).lean() : null;
  const optimizedDays = days.map((day, index) => {
    const activities = day.activities.slice(0, 30);
    const located = activities.filter(a => Number.isFinite(a.location?.lat) && Number.isFinite(a.location?.lon));
    if (located.length > 1) {
      const distance = (a, b) => { const rad = n => n * Math.PI / 180; const dLat = rad(b.location.lat-a.location.lat); const dLon = rad(b.location.lon-a.location.lon); const x = Math.sin(dLat/2)**2 + Math.cos(rad(a.location.lat))*Math.cos(rad(b.location.lat))*Math.sin(dLon/2)**2; return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x)); };
      let current = located[0]; const remaining = located.slice(1); const ordered = [current];
      while (remaining.length) { let best = 0; for (let i=1;i<remaining.length;i++) if (distance(current,remaining[i]) < distance(current,remaining[best])) best=i; current=remaining.splice(best,1)[0]; ordered.push(current); }
      const originalKm = located.slice(1).reduce((sum, place, i) => sum + distance(located[i], place), 0);
      const optimizedKm = ordered.slice(1).reduce((sum, place, i) => sum + distance(ordered[i], place), 0);
      if (originalKm > optimizedKm + 1) suggestions.push({ type: 'route', day: index + 1, message: `Reordering mapped stops may reduce straight-line travel by about ${Math.round(originalKm-optimizedKm)} km.`, estimatedKmSaved: Math.round(originalKm-optimizedKm) });
      const orderMap = new Map(ordered.map((a, i) => [a.name, i]));
      activities.sort((a,b) => (orderMap.get(a.name) ?? 999) - (orderMap.get(b.name) ?? 999));
    }
    if (destination?.activities?.length) {
      for (const activity of activities) {
        const alternatives = destination.activities.filter(candidate => candidate.category === activity.category && candidate.name !== activity.name && Number(candidate.cost) < Number(activity.cost));
        const cheaper = alternatives.sort((a,b) => Number(a.cost)-Number(b.cost))[0];
        if (cheaper) suggestions.push({ type: 'cost', day: index + 1, replace: activity.name, alternative: cheaper.name, estimatedSavingPKR: Number(activity.cost)-Number(cheaper.cost), message: `Consider ${cheaper.name} instead of ${activity.name}; the catalogue estimate is PKR ${Number(activity.cost)-Number(cheaper.cost)} less per traveller.` });
      }
    }
    return { ...day, activities };
  });
  const total = optimizedDays.reduce((sum, day) => sum + day.activities.reduce((s,a)=>s+(Number(a.cost)||0),0),0);
  res.json({ days: optimizedDays, suggestions, activityCostPKR: total, note: 'Route savings are based on straight-line coordinates, not live road or transit routing. Cost alternatives are available only when the selected curated destination contains comparable activity prices. Confirm actual transport times and venue prices.' });
});

features.post('/assistant/chat', publicLimit, async (req, res) => {
  const body = requestBody(req);
  const history = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
  if (history.at(-1)?.role !== 'user' || history.some(message =>
    !message || !['user', 'assistant'].includes(message.role) ||
    typeof message.content !== 'string' || !message.content.trim() ||
    message.content.length > (message.role === 'user' ? 1200 : 8000))) {
    fail(400, 'Send a valid chat message.');
  }

  try {
    res.json(await travelChat(history));
  } catch {
    res.status(503).json({ message: 'Tripper?s travel assistant is temporarily unavailable. Please try again shortly.' });
  }
});
