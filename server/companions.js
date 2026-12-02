import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAdmin, requireUser } from './auth.js';
import { fail, objectId, requestBody } from './http.js';
import { CompanionBlock, CompanionListing, CompanionMessage, CompanionReport, CompanionRequest, Trip } from './models.js';
import { normalizeTravelDetails } from './travel.js';
import { countryCodes, destinationCityName, normalizePlaceName, visitedCityKey } from './trip-destination.js';

export const companions = Router();
companions.use(requireUser);
const limited = rateLimit({ windowMs: 60_000, limit: 45, message: { message: 'Please wait a minute before trying again.' } });
const pairOf = (a, b) => [String(a), String(b)].sort().join(':');
const today = () => new Date().toISOString().slice(0, 10);
const retryDelay = 24 * 60 * 60 * 1000;
const cooldownThreshold = () => new Date(Date.now() - retryDelay);
const decisionTime = row => new Date(row.decisionAt || row.updatedAt).getTime();
const retryTime = row => new Date(decisionTime(row) + retryDelay);
const recentRejection = () => ({
  status: 'rejected',
  $or: [{ decisionAt: { $gt: cooldownThreshold() } }, { decisionAt: null, updatedAt: { $gt: cooldownThreshold() } }],
});
const activeDates = () => ({ endDate: { $gte: today() } });
const activeQuery = () => ({ travelMode: 'match', completedAt: null, ...activeDates() });
const activeListing = () => ({ withdrawnAt: null, ...activeDates() });
const cityOf = trip => trip.destinationCity || destinationCityName(trip.destinationName, trip.destinationCountryCode);
const same = (a, b) => String(a) === String(b);
const publicPlanFields = 'destinationCountryCode destinationCity startDate endDate travelers budget preferences';

function readPlan(input) {
  const { destinationCountryCode, destinationCity: rawCity } = input ?? {};
  const city = typeof rawCity === 'string' ? rawCity.trim() : '';
  if (!countryCodes.has(destinationCountryCode) || !normalizePlaceName(city) || city.length > 100) {
    fail(400, 'Choose a country and enter a destination city.');
  }
  const { startDate, endDate, travelers, budget, preferences } = normalizeTravelDetails({
    startDate: input.startDate, endDate: input.endDate, travelers: input.travelers,
    budget: input.budget, preferences: input.preferences, destinationName: city,
  });
  if (endDate < today()) fail(400, 'Choose travel dates that have not ended.');
  const destinationCity = destinationCountryCode === 'US' && visitedCityKey('US', city) === 'new york city' ? 'New York City' : city;
  return { destinationCountryCode, destinationCity, startDate, endDate, travelers, budget, preferences };
}

companions.get('/listing', async (req, res) => {
  const listing = await CompanionListing.findOne({ owner: req.user._id })
    .select(publicPlanFields + ' withdrawnAt').lean();
  res.json({ listing });
});

companions.put('/listing', limited, async (req, res) => {
  const plan = readPlan(requestBody(req));
  const filter = { owner: req.user._id };
  const update = { $set: { ...plan, withdrawnAt: null } };
  let listing;
  const options = { new: true };
  try {
    listing = await CompanionListing.findOneAndUpdate(filter, update, { ...options, upsert: true })
      .select(publicPlanFields + ' withdrawnAt').lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    listing = await CompanionListing.findOneAndUpdate(filter, update, options).select(publicPlanFields + ' withdrawnAt').lean();
  }
  res.json({ listing });
});

companions.delete('/listing', limited, async (req, res) => {
  const listing = await CompanionListing.findOneAndUpdate(
    { owner: req.user._id }, { withdrawnAt: new Date() }, { new: true },
  ).select(publicPlanFields + ' withdrawnAt').lean();
  if (!listing) fail(404, 'Your travel listing could not be found.');
  res.json({ listing });
});

export function compatibility(a, b) {
  const start = [a.startDate, b.startDate].sort().at(-1);
  const end = [a.endDate, b.endDate].sort()[0];
  const days = start <= end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1 : 0;
  const shorter = Math.min(Date.parse(a.endDate) - Date.parse(a.startDate), Date.parse(b.endDate) - Date.parse(b.startDate)) / 86400000 + 1;
  const aBudget = a.budget / a.travelers;
  const bBudget = b.budget / b.travelers;
  const topBudget = Math.max(aBudget, bBudget);
  const budget = topBudget ? Math.min(aBudget, bBudget) / topBudget : 1;
  const interests = [...new Set(a.preferences)].filter(item => b.preferences.includes(item));
  const totalInterests = new Set([...a.preferences, ...b.preferences]).size;
  const city = visitedCityKey(a.destinationCountryCode, cityOf(a));
  const sameCity = Boolean(city) && city === visitedCityKey(b.destinationCountryCode, cityOf(b));
  const score = Math.round(45 * days / shorter + 25 * budget + 20 * (totalInterests ? interests.length / totalInterests : 0) + (sameCity ? 10 : 0));
  return { score, days, budgetSimilarity: Math.round(budget * 100), interests, sameCity };
}

async function availablePair(user, ownId, otherId, newRequest = false) {
  const [own, other] = await Promise.all([
    Trip.findOne({ _id: objectId(ownId), owner: user, ...activeQuery() }).lean(),
    Trip.findOne({ _id: objectId(otherId), owner: { $ne: user }, ...activeQuery() }).lean(),
  ]);
  if (!own || !other || !own.destinationCountryCode || own.destinationCountryCode !== other.destinationCountryCode ||
      (newRequest && await CompanionListing.exists({ owner: other.owner })) ||
      await CompanionBlock.exists({ pair: pairOf(user, other.owner) })) fail(404, 'Matching listing is unavailable.');
  return [own, other];
}

async function relations(self) {
  const [blocks, requests, rejections] = await Promise.all([
    CompanionBlock.find({ $or: [{ blocker: self }, { blocked: self }] }).select('blocker blocked').lean(),
    CompanionRequest.find({ $or: [{ sender: self }, { recipient: self }], status: { $in: ['pending', 'accepted'] } }).select('pair status').lean(),
    CompanionRequest.find({ sender: self, ...recentRejection() }).select('recipient decisionAt updatedAt').lean(),
  ]);
  const retries = new Map();
  for (const row of rejections) {
    const owner = String(row.recipient);
    const retryAt = retryTime(row);
    if (!retries.has(owner) || retryAt > retries.get(owner)) retries.set(owner, retryAt);
  }
  return {
    excluded: [self, ...blocks.map(item => same(item.blocker, self) ? item.blocked : item.blocker)],
    requests: new Map(requests.map(item => [item.pair, item.status])),
    retries,
  };
}

function publicListing(item, source, self, relationships) {
  return {
    id: item._id, source, userId: item.owner._id, name: item.owner.name, destinationCity: cityOf(item),
    countryCode: item.destinationCountryCode, startDate: item.startDate, endDate: item.endDate,
    budget: item.budget, travelers: item.travelers, preferences: item.preferences,
    requestStatus: relationships.requests.get(pairOf(self, item.owner._id)),
    retryAt: relationships.retries.get(String(item.owner._id)),
  };
}

companions.get('/browse', limited, async (req, res) => {
  const countryCode = typeof req.query.countryCode === 'string' ? req.query.countryCode : '';
  if (countryCode && !countryCodes.has(countryCode)) fail(400, 'Choose a valid country.');
  const self = req.user._id;
  const relationships = await relations(self);
  const filter = {
    ...activeListing(), owner: { $nin: relationships.excluded },
    ...(countryCode && { destinationCountryCode: countryCode }),
  };
  const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
  const pageSize = 18;
  const rows = await CompanionListing.find(filter).select('owner ' + publicPlanFields)
    .sort({ startDate: 1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize + 1).populate('owner', 'name').lean();
  res.json({
    listings: rows.slice(0, pageSize).filter(row => row.owner).map(row => publicListing(row, 'listing', self, relationships)),
    page, hasMore: rows.length > pageSize,
  });
});

async function matchingTravellers(self, own, includeListings) {
  const relationships = await relations(self);
  const match = { owner: { $nin: relationships.excluded }, destinationCountryCode: own.destinationCountryCode };
  const [trips, listings] = await Promise.all([
    Trip.find({ ...activeQuery(), ...match }).select('owner destinationName ' + publicPlanFields).populate('owner', 'name').lean(),
    includeListings ? CompanionListing.find({ ...activeListing(), ...match }).select('owner ' + publicPlanFields).populate('owner', 'name').lean() : [],
  ]);
  const legacyOwners = trips.filter(trip => trip.owner).map(trip => trip.owner._id);
  const moved = legacyOwners.length
    ? await CompanionListing.distinct('owner', { owner: { $in: legacyOwners } }) : [];
  const replaced = new Set(moved.map(String));
  const candidates = [
    ...listings.map(item => ({ item, source: 'listing' })),
    ...trips.filter(trip => trip.owner && !replaced.has(String(trip.owner._id))).map(item => ({ item, source: 'trip' })),
  ];
  const ranked = candidates.filter(({ item }) => item.owner).map(({ item, source }) => ({
    ...publicListing(item, source, self, relationships),
    compatibility: compatibility(own, item),
  })).sort((a, b) => b.compatibility.score - a.compatibility.score || a.startDate.localeCompare(b.startDate));
  const shown = new Set();
  return ranked.filter(item => {
    const id = String(item.userId);
    if (shown.has(id)) return false;
    shown.add(id);
    return true;
  }).slice(0, 50);
}

companions.post('/search', limited, async (req, res) => {
  const plan = readPlan(requestBody(req));
  res.json({ matches: await matchingTravellers(req.user._id, plan, true) });
});

export async function listMatches(req, res) {
  const self = req.user._id;
  const own = await Trip.findOne({ _id: objectId(req.params.id), owner: self, ...activeQuery() }).lean();
  res.json({ matches: own?.destinationCountryCode ? await matchingTravellers(self, own, false) : [] });
}

async function matchingTarget(self, plan, target) {
  if (!target || !['listing', 'trip'].includes(target.source)) fail(400, 'Choose a matching traveller.');
  const standalone = target.source === 'listing';
  const match = {
    _id: objectId(target.id), owner: { $ne: self },
    ...(plan && { destinationCountryCode: plan.destinationCountryCode }),
    ...(standalone ? activeListing() : activeQuery()),
  };
  const item = await (standalone ? CompanionListing : Trip).findOne(match).lean();
  if (!item || await CompanionBlock.exists({ pair: pairOf(self, item.owner) }) ||
      (!standalone && await CompanionListing.exists({ owner: item.owner }))) {
    fail(404, 'Matching listing is unavailable.');
  }
  return item;
}

function noticeFor(row, self) {
  if (same(row.recipient?._id ?? row.recipient, self) && row.status === 'pending' &&
      new Date(row.createdAt).getTime() > new Date(row.recipientSeenAt || 0).getTime()) return 'incoming';
  if (same(row.sender?._id ?? row.sender, self) && ['accepted', 'rejected'].includes(row.status) &&
      decisionTime(row) > new Date(row.senderSeenAt || 0).getTime()) return row.status;
  return null;
}

companions.get('/notifications', async (req, res) => {
  const self = req.user._id;
  const rows = await CompanionRequest.find({
    $or: [{ recipient: self, status: 'pending' }, { sender: self, status: { $in: ['accepted', 'rejected'] } }],
  }).select('sender recipient status createdAt updatedAt decisionAt senderSeenAt recipientSeenAt').lean();
  res.json({ unread: rows.filter(row => noticeFor(row, self)).length });
});

async function participant(req) {
  const user = req.user._id;
  const filter = { _id: objectId(req.params.id), $or: [{ sender: user }, { recipient: user }] };
  const request = await CompanionRequest.findOne(filter).lean();
  if (!request) fail(404, 'Companion request not found.');
  return request;
}

companions.get('/requests', async (req, res) => {
  const self = req.user._id;
  const [rows, blocks] = await Promise.all([
    CompanionRequest.find({ $or: [{ sender: self }, { recipient: self }] })
      .sort({ updatedAt: -1 }).populate('sender recipient', 'name').lean(),
    CompanionBlock.find({ $or: [{ blocker: self }, { blocked: self }] }).select('pair blocker').lean(),
  ]);
  const blocked = new Set(blocks.map(block => block.pair));
  res.json({ requests: rows.map(row => ({
    id: row._id, status: row.status, countryCode: row.countryCode, updatedAt: row.updatedAt,
    incoming: !same(row.sender?._id, self), blocked: blocked.has(row.pair), hadConversation: Boolean(row.acceptedAt),
    other: same(row.sender?._id, self) ? row.recipient : row.sender,
    senderPlan: row.senderPlan, kind: row.kind || 'companion', notification: noticeFor(row, self),
    retryAt: same(row.sender?._id, self) && row.status === 'rejected' && retryTime(row).getTime() > Date.now()
      ? retryTime(row) : null,
  })) });
});

companions.post('/requests', limited, async (req, res) => {
  const { ownTripId, matchTripId, plan: rawPlan, target, join } = requestBody(req);
  const self = req.user._id;
  let recipient, countryCode, links;
  if (join === true) {
    if (target?.source !== 'listing') fail(400, 'Choose a published trip.');
    const candidate = await matchingTarget(self, null, target);
    const senderPlan = readPlan(candidate);
    recipient = candidate.owner;
    countryCode = senderPlan.destinationCountryCode;
    links = { senderPlan, recipientListing: candidate._id, kind: 'join' };
  } else if (target !== undefined) {
    const senderPlan = readPlan(rawPlan);
    const candidate = await matchingTarget(self, senderPlan, target);
    recipient = candidate.owner;
    countryCode = senderPlan.destinationCountryCode;
    links = { senderPlan, [target.source === 'listing' ? 'recipientListing' : 'recipientTrip']: candidate._id };
  } else {
    const [own, other] = await availablePair(self, ownTripId, matchTripId, true);
    recipient = other.owner;
    countryCode = own.destinationCountryCode;
    links = { senderTrip: own._id, recipientTrip: other._id };
  }
  const pair = pairOf(self, recipient);
  const recent = await CompanionRequest.findOne({ sender: self, recipient, ...recentRejection() })
    .sort({ decisionAt: -1, updatedAt: -1 }).lean();
  if (recent) fail(429, 'This traveller declined your request. You can try again after ' +
    retryTime(recent).toISOString().replace('T', ' ').slice(0, 16) + ' UTC.');
  // Keep the pending pair lock through rejection so concurrent sends cannot skip the cooldown.
  // A rejection from the other direction does not prevent that user from initiating a request.
  await CompanionRequest.updateOne({
    activeKey: pair, status: 'rejected',
    $or: [{ recipient: self }, { decisionAt: { $lte: cooldownThreshold() } }],
  }, { $unset: { activeKey: 1 } }, { timestamps: false });
  try {
    const row = await CompanionRequest.create({ sender: self, recipient, countryCode, pair, activeKey: pair, ...links });
    res.status(201).json({ id: row._id, status: row.status });
  } catch (error) {
    if (error.code === 11000) fail(409, 'You already have an active request with this traveller.');
    throw error;
  }
});

companions.patch('/requests/:id', limited, async (req, res) => {
  const row = await participant(req);
  const { action } = requestBody(req);
  const incoming = same(row.recipient, req.user._id);
  const permitted = row.status === 'pending' && (incoming ? ['accept', 'reject'] : ['cancel']).includes(action);
  if (!permitted && !(row.status === 'accepted' && action === 'cancel')) fail(409, 'This request cannot be changed that way.');
  if (action === 'accept') {
    if (row.senderPlan) {
      if (row.senderPlan.endDate < today()) fail(409, 'The proposed travel dates have ended.');
      await matchingTarget(row.sender, row.senderPlan, row.recipientListing
        ? { source: 'listing', id: String(row.recipientListing) } : { source: 'trip', id: String(row.recipientTrip) });
    } else {
      await availablePair(row.sender, String(row.senderTrip), String(row.recipientTrip));
    }
  }
  const status = { accept: 'accepted', reject: 'rejected', cancel: 'cancelled' }[action];
  const decisionAt = new Date();
  const update = status === 'accepted' ? { status, acceptedAt: decisionAt, decisionAt, recipientSeenAt: decisionAt }
    : status === 'rejected' ? { status, decisionAt, recipientSeenAt: decisionAt }
      : { $set: { status }, $unset: { activeKey: 1 } };
  const changed = await CompanionRequest.updateOne({ _id: row._id, status: row.status }, update);
  if (!changed.modifiedCount) fail(409, 'This request changed. Reload and try again.');
  res.json({ status });
});

companions.post('/requests/:id/seen', async (req, res) => {
  const row = await participant(req);
  const { status } = requestBody(req);
  if (status !== row.status) {
    res.status(204).end();
    return;
  }
  const self = req.user._id;
  const field = same(row.recipient, self) ? 'recipientSeenAt' : 'senderSeenAt';
  if (noticeFor(row, self)) {
    await CompanionRequest.updateOne({ _id: row._id, status }, { [field]: new Date() }, { timestamps: false });
  }
  res.status(204).end();
});

companions.get('/requests/:id/messages', async (req, res) => {
  const row = await participant(req);
  if (row.status !== 'accepted' && !(row.status === 'cancelled' && row.acceptedAt)) fail(403, 'Accept the request to open its conversation.');
  const query = { request: row._id };
  if (req.query.before) query._id = { $lt: objectId(req.query.before) };
  const messages = await CompanionMessage.find(query).sort({ _id: -1 }).limit(51).lean();
  res.json({
    messages: messages.slice(0, 50).reverse().map(message => ({
      id: message._id, mine: same(message.sender, req.user._id), text: message.text, sentAt: message.createdAt,
    })),
    hasMore: messages.length > 50,
  });
});

companions.post('/requests/:id/messages', limited, async (req, res) => {
  const row = await participant(req);
  if (row.status !== 'accepted' || await CompanionBlock.exists({ pair: row.pair })) fail(403, 'This conversation is closed.');
  const raw = requestBody(req).text;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text.length > 1500) fail(400, 'Write a message between 1 and 1,500 characters.');
  const message = await CompanionMessage.create({ request: row._id, sender: req.user._id, text });
  res.status(201).json({ id: message._id, mine: true, text, sentAt: message.createdAt });
});

companions.post('/safety', limited, async (req, res) => {
  const { requestId, ownTripId, matchTripId, plan, target, action, reason } = requestBody(req);
  const self = req.user._id;
  let other;
  let row;
  if (requestId) {
    row = await CompanionRequest.findOne({ _id: objectId(requestId), $or: [{ sender: self }, { recipient: self }] }).lean();
    if (!row) fail(404, 'Companion request not found.');
    other = same(row.sender, self) ? row.recipient : row.sender;
  } else if (target !== undefined) {
    other = (await matchingTarget(self, readPlan(plan), target)).owner;
  } else {
    const [, trip] = await availablePair(self, ownTripId, matchTripId, true);
    other = trip.owner;
  }
  if (action === 'block') {
    try {
      await CompanionBlock.updateOne({ blocker: self, blocked: other }, { $setOnInsert: { pair: pairOf(self, other) } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  } else if (action === 'report' && typeof reason === 'string' && reason.trim().length >= 5 && reason.trim().length <= 1000) {
    await CompanionReport.create({ reporter: self, reported: other, request: row?._id, reason: reason.trim() });
  } else {
    fail(400, 'Choose block or write a report between 5 and 1,000 characters.');
  }
  res.json({ saved: true });
});

companions.get('/reports', requireAdmin, async (_req, res) => {
  const reports = await CompanionReport.find().sort({ createdAt: -1 }).limit(100)
    .populate('reporter reported', 'name').lean();
  res.json({ reports });
});
