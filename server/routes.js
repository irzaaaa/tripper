import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAdmin, requireUser } from "./auth.js";
import { fail, objectId, requestBody } from "./http.js";
import { Destination, Trip, User } from "./models.js";
import { categories, generateTrip, normalizeDestination, normalizeTrip } from "./travel.js";
import { aiTip, hydrateGoogleStops, itineraryActivities } from "./discovery.js";
import { aiTripPace } from "./travel-assistant.js";
import { listMatches } from "./companions.js";
import { countryCodes, destinationCityName, normalizePlaceName, tripDestinationKey } from "./trip-destination.js";

function filterText(value, name, limit) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > limit) {
    fail(400, "Enter a valid " + name + ".");
  }
  return value.trim();
}

async function findDestination(id) {
  const destination = await Destination.findById(objectId(id, "Choose a valid destination.")).lean();
  if (!destination) fail(404, "Destination could not be found.");
  return destination;
}

export const destinations = Router();

destinations.get("/", async (request, response) => {
  const text = filterText(request.query.q, "search term", 100);
  const category = filterText(request.query.category, "category", 50);
  const maxCost = filterText(request.query.maxCost, "maximum cost", 20);
  const filter = {};

  if (text) {
    filter.$and = text.split(/\s+/).map((word) => {
      const match = new RegExp(word.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&"), "i");
      return {
        $or: [
          { name: match }, { region: match }, { description: match },
          { categories: match }, { "activities.name": match },
        ],
      };
    });
  }
  if (category) {
    const match = categories.find((item) => item.toLowerCase() === category.toLowerCase());
    if (!match) fail(400, "Choose a valid destination category.");
    filter.categories = match;
  }
  if (maxCost) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(maxCost) || !Number.isFinite(Number(maxCost))) {
      fail(400, "Enter a valid maximum cost.");
    }
    filter.estimatedCost = { $lte: Number(maxCost) };
  }

  const items = await Destination.find(filter).sort({ name: 1 }).lean();
  response.json({ destinations: items });
});

destinations.get("/:id", async (request, response) => {
  const destination = await findDestination(request.params.id);
  response.json({ destination });
});

destinations.post("/", requireUser, requireAdmin, async (request, response) => {
  const destination = await Destination.create(normalizeDestination(requestBody(request)));
  response.status(201).json({ destination });
});

destinations.put("/:id", requireUser, requireAdmin, async (request, response) => {
  const id = objectId(request.params.id);
  const input = normalizeDestination(requestBody(request));
  const destination = await Destination.findByIdAndUpdate(id, input, { new: true, runValidators: true });
  if (!destination) fail(404, "Destination could not be found.");
  response.json({ destination });
});

destinations.delete("/:id", requireUser, requireAdmin, async (request, response) => {
  const destination = await Destination.findByIdAndDelete(objectId(request.params.id));
  if (!destination) fail(404, "Destination could not be found.");
  response.status(204).end();
});

function tripSharing(input, details, previous) {
  const travelMode = input.travelMode ?? previous?.travelMode ?? 'private';
  if (!['private', 'match'].includes(travelMode)) fail(400, 'Choose a travel mode.');
  const destinationCountryCode = input.destinationCountryCode ??
    (previous?.destinationName === details.destinationName ? previous.destinationCountryCode : '') ?? '';
  if (destinationCountryCode && !countryCodes.has(destinationCountryCode)) fail(400, 'Choose a valid destination country.');
  if (travelMode === 'match' && !destinationCountryCode) {
    fail(400, 'Choose a destination country to find travel companions.');
  }
  const raw = input.destinationCity ?? (previous?.destinationName === details.destinationName ? previous.destinationCity : undefined);
  if (raw !== undefined && (typeof raw !== 'string' || raw.length > 100)) fail(400, 'Enter a valid destination city.');
  const destinationCity = raw?.trim() || destinationCityName(details.destinationName, destinationCountryCode);
  if (travelMode === 'match' && !normalizePlaceName(destinationCity)) fail(400, 'Enter a destination city for companion matching.');
  return { travelMode, destinationCountryCode, destinationCity, destinationKey: tripDestinationKey(details.destinationName, destinationCountryCode) };
}

function ownedTrip(request) {
  return { _id: objectId(request.params.id, "Invalid trip ID."), owner: request.user._id };
}

export const trips = Router();

const worldwideLimit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  message: { message: "Too many itinerary requests. Try again in a minute." },
});

trips.post("/generate", worldwideLimit, async (request, response) => {
  const input = requestBody(request);
  const destination = input.destinationId ? await findDestination(input.destinationId) : { _id: null, name: input.destinationName };
  const draft = generateTrip(input, destination);
  const dailyBudget = draft.budget / draft.travelers / draft.days.length;
  const curated = draft.days.some(day => day.activities.length > 0);
  const [pace, results] = await Promise.all([
    aiTripPace({ destination: draft.destinationName, days: draft.days.length, travelers: draft.travelers, budget: draft.budget, preferences: draft.preferences }),
    curated ? null : itineraryActivities(draft.destinationName, draft.preferences, dailyBudget,
      countryCodes.has(input.destinationCountryCode) ? input.destinationCountryCode : '', draft.days.length),
  ]);
  const source = results?.source || 'catalog';
  const notes = {
    search: 'This itinerary includes Google Maps searches for each activity. Open a search to choose a place and verify hours and costs.',
    ai: 'Cloudflare Workers AI suggested these places. Open each Google Maps link to verify the location, hours, costs and reservation requirements before you go.',
  };
  const note = notes[source] || 'Times are suggested. Verify opening hours, reservation requirements and admission costs.';
  if (results) destination.activities = results.activities;
  response.json({ trip: generateTrip(input, destination, pace ?? {}), note, source, aiPlanned: Boolean(pace) });
});

trips.post("/advice", worldwideLimit, async (request, response) => {
  const trip = normalizeTrip(requestBody(request));
  response.json({ tip: trip.days.some(day => day.activities.length) ? await aiTip(trip) : "" });
});

trips.use(requireUser);

trips.get("/", async (request, response) => {
  const items = await Trip.find({ owner: request.user._id }).sort({ updatedAt: -1 });
  response.json({ trips: items });
});

trips.get('/passport', async (request, response) => {
  response.json({ countries: request.user.visitedCountries });
});

trips.put('/passport/:code', async (request, response) => {
  const code = request.params.code.toUpperCase();
  const { visited } = requestBody(request);
  if (!countryCodes.has(code) || typeof visited !== 'boolean') fail(400, 'Choose a valid visited country.');
  const update = visited ? { $addToSet: { visitedCountries: code } } : { $pull: { visitedCountries: code } };
  const user = await User.findByIdAndUpdate(request.user._id, update, { new: true }).select('visitedCountries').lean();
  response.json({ countries: user.visitedCountries });
});

trips.patch('/:id/completion', async (request, response) => {
  const { completed, countryCode, city = "" } = requestBody(request);
  if (typeof completed !== 'boolean' || (completed && (!countryCodes.has(countryCode) ||
      typeof city !== 'string' || city.trim().length > 100))) {
    fail(400, 'Choose the country you visited.');
  }
  const trip = await Trip.findOneAndUpdate(ownedTrip(request), {
    completedAt: completed ? new Date() : null,
    visitedCountryCode: completed ? countryCode : '',
    visitedCity: completed ? city.trim() : '',
  }, { new: true });
  if (!trip) fail(404, 'Trip could not be found.');
  response.json({ trip });
});

const matchLimit = rateLimit({
  windowMs: 60_000, limit: 20, message: { message: 'Too many companion searches. Try again in a minute.' },
});

trips.get('/:id/matches', matchLimit, listMatches);

trips.patch('/:id/withdraw', async (request, response) => {
  const trip = await Trip.findOneAndUpdate(ownedTrip(request), { travelMode: 'private' }, { new: true });
  if (!trip) fail(404, 'Trip could not be found.');
  response.json({ trip });
});

trips.get("/:id", async (request, response) => {
  const trip = await Trip.findOne(ownedTrip(request));
  if (!trip) fail(404, "Trip could not be found.");
  response.json({ trip: await hydrateGoogleStops(trip) });
});

trips.post("/", async (request, response) => {
  const input = requestBody(request);
  const destination = input.destinationId ? await findDestination(input.destinationId) : undefined;
  const details = normalizeTrip(input, destination);
  const trip = await Trip.create({ ...details, ...tripSharing(input, details), owner: request.user._id });
  response.status(201).json({ trip });
});

trips.put("/:id", async (request, response) => {
  const filter = ownedTrip(request);
  const previous = await Trip.findOne(filter).select("destinationId destinationName travelMode destinationCountryCode destinationCity").lean();
  if (!previous) fail(404, "Trip could not be found.");

  const input = requestBody(request);
  let destination;
  if (input.destinationId) {
    const destinationId = objectId(input.destinationId, "Choose a valid destination.");
    destination = await Destination.findById(destinationId).lean();
    if (!destination && destinationId === String(previous.destinationId)) {
      destination = { _id: previous.destinationId, name: previous.destinationName };
    }
    if (!destination) fail(404, "Destination could not be found.");
  }

  const details = normalizeTrip(input, destination);
  const trip = await Trip.findOneAndUpdate(filter, { ...details, ...tripSharing(input, details, previous) }, { new: true, runValidators: true });
  if (!trip) fail(404, "Trip could not be found.");
  response.json({ trip: await hydrateGoogleStops(trip) });
});

trips.delete("/:id", async (request, response) => {
  const trip = await Trip.findOneAndDelete(ownedTrip(request));
  if (!trip) fail(404, "Trip could not be found.");
  response.status(204).end();
});
