import { ratingCategories } from './rating-categories.js';
import { Router } from 'express';
import { requireUser } from './auth.js';
import { fail, objectId, requestBody } from './http.js';
import { TravelVisit, TravelRanking, Trip, User } from './models.js';
import { completedCity, countryCodes, normalizePlaceName, visitedCityKey } from './trip-destination.js';

export const travelHistory = Router();
travelHistory.use(requireUser);

async function history(user) {
  const [manual, completed, rankings] = await Promise.all([
    TravelVisit.find({ user: user._id }).sort({ visitedOn: -1, createdAt: -1 }).select('-user').lean(),
    Trip.find({ owner: user._id, completedAt: { $ne: null } }).sort({ endDate: -1 })
      .select('title startDate endDate travelers visitedCountryCode visitedCity destinationName destinationCity').lean(),
    TravelRanking.find({ user: user._id }).select('countryCode cityKey scores -_id').lean(),
  ]);
  return { manual, completed, rankings, legacyCountries: user.visitedCountries, homeCountryCode: user.homeCountryCode };
}

travelHistory.get('/', async (req, res) => res.json(await history(req.user)));

travelHistory.put('/home-country', async (req, res) => {
  const { countryCode } = requestBody(req);
  if (countryCode !== '' && !countryCodes.has(countryCode)) fail(400, 'Choose a valid home country.');
  await User.updateOne({ _id: req.user._id }, { homeCountryCode: countryCode });
  res.json({ homeCountryCode: countryCode });
});

travelHistory.post('/visits', async (req, res) => {
  const { countryCode, city: rawCity = '', visitedOn = '' } = requestBody(req);
  const city = typeof rawCity === 'string' ? rawCity.trim() : '';
  if (!countryCodes.has(countryCode) || typeof rawCity !== 'string' || city.length > 100 ||
      (city && !normalizePlaceName(city))) fail(400, 'Choose a country and enter a valid city.');
  if (visitedOn !== '') {
    if (typeof visitedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(visitedOn) ||
        Number.isNaN(Date.parse(visitedOn)) || new Date(visitedOn).toISOString().slice(0, 10) !== visitedOn ||
        visitedOn > new Date().toISOString().slice(0, 10)) fail(400, 'Enter a valid past visit date.');
  }
  const key = { user: req.user._id, countryCode, cityKey: visitedCityKey(countryCode, city), visitedOn };
  try {
    await TravelVisit.updateOne(key, { $setOnInsert: { city } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  res.status(201).json(await history(req.user));
});

travelHistory.delete('/visits/:id', async (req, res) => {
  const deletion = await TravelVisit.deleteOne({ user: req.user._id, _id: objectId(req.params.id) });
  if (!deletion.deletedCount) fail(404, 'Visit not found.');
  res.json(await history(req.user));
});

travelHistory.put('/ratings', async (req, res) => {
  const { countryCode, cityKey = '', scores } = requestBody(req);
  if (!countryCodes.has(countryCode) || typeof cityKey !== 'string' || cityKey.length > 100 ||
      !scores || typeof scores !== 'object' || Array.isArray(scores)) fail(400, 'Choose a visited destination.');
  const data = await history(req.user);
  const items = data.manual.filter(item => item.countryCode === countryCode).map(item => item.cityKey);
  for (const trip of data.completed.filter(item => item.visitedCountryCode === countryCode)) {
    items.push(visitedCityKey(countryCode, completedCity(trip)));
  }
  if (cityKey ? !items.includes(cityKey) : !items.length && !data.legacyCountries.includes(countryCode)) {
    fail(400, 'Add a visit before rating this destination.');
  }
  const entries = Object.keys(ratingCategories).map(key => [key, scores[key]]);
  if (entries.some(([, score]) => !Number.isInteger(score) || score < 1 || score > 10)) {
    fail(400, 'Rate each category from 1 to 10.');
  }
  const filter = { user: req.user._id, countryCode, cityKey };
  const savedScores = Object.fromEntries(entries);
  try {
    await TravelRanking.updateOne(filter, { scores: savedScores }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await TravelRanking.updateOne(filter, { scores: savedScores });
  }
  res.json(await history(req.user));
});
