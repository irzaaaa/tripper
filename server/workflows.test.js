import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { compatibility } from './companions.js';
import { ratingCategories } from './rating-categories.js';
import { CompanionBlock, CompanionListing, CompanionMessage, CompanionReport, CompanionRequest, Session, SiteFeedback,
  TravelRanking, TravelVisit, Trip, User } from './models.js';
import { summarizeHistory } from '../src/history-summary.js';

const savedTrip = {
  destinationName: 'New York City, United States', destinationCity: 'New York City', destinationCountryCode: 'US',
  startDate: '2099-04-01', endDate: '2099-04-03', travelers: 1, budget: 150000, preferences: ['Culture', 'Food'],
};

test('compatibility prioritizes overlapping dates, budgets, shared interests and matching cities', () => {
  assert.equal(compatibility(savedTrip, savedTrip).score, 100);
  const nearby = compatibility(savedTrip, { ...savedTrip, destinationCity: 'Boston', budget: 100000 });
  const later = compatibility(savedTrip, { ...savedTrip, startDate: '2099-04-06', endDate: '2099-04-08', preferences: [] });
  assert.equal(nearby.days, 3);
  assert.equal(nearby.sameCity, false);
  assert.ok(nearby.score > later.score);
});

test('travel metrics deduplicate destination aliases and separate repeat visits from unique cities', () => {
  const data = {
    homeCountryCode: 'PK', legacyCountries: ['PK'],
    completed: [{ ...savedTrip, visitedCountryCode: 'US', visitedCity: 'New York City' }],
    manual: [
      { countryCode: 'US', city: 'NYC', visitedOn: '2099-04-01' },
      { countryCode: 'US', city: 'New York', visitedOn: '2099-05-01' },
      { countryCode: 'FR', city: 'Paris', visitedOn: '' },
    ],
  };
  const { progress, worldStateCount } = summarizeHistory(data);
  assert.deepEqual(progress, { trips: 1, foreign: 2, countries: 3, cities: 2, continents: 3, solo: 1, repeat: 2 });
  assert.equal(worldStateCount, 195);
});

const uri = process.env.TRIPCRAFT_TEST_MONGODB_URI;
test('MongoDB workflows preserve private travel history, companion requests and support threads', { skip: !uri }, async () => {
  const dbName = 'tripcraft_workflow_test_' + randomUUID().replaceAll('-', '');
  const previousKey = process.env.CLOUDFLARE_AI_TOKEN;
  delete process.env.CLOUDFLARE_AI_TOKEN;
  const models = [User, Session, Trip, TravelVisit, TravelRanking, CompanionRequest, CompanionMessage,
    CompanionBlock, CompanionListing, CompanionReport, SiteFeedback];
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  let server;
  let base;
  async function start() {
    server = createApp().listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  }

  async function request(path, options = {}) {
    const { cookie, method = 'GET', body, status = 200 } = options;
    const response = await fetch(base + path, {
      method, headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }) },
      body: body && JSON.stringify(body),
    });
    const result = response.status === 204 ? {} : await response.json();
    assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(result));
    return { ...result, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }

  function account(name) {
    return { name, email: name.toLowerCase().replaceAll(' ', '.') + '@example.test', password: 'integration-test-only' };
  }

  async function register(name) {
    return (await request('/auth/register', { method: 'POST', body: account(name), status: 201 })).cookie;
  }

  const save = async (cookie, additions) => (await request('/trips', {
    cookie, method: 'POST', status: 201,
    body: { ...savedTrip, ...additions, travelMode: 'match',
      costs: { accommodation: 10000, food: 2000, transportation: 2000 },
      days: [{ date: '2099-04-01', activities: [] }, { date: '2099-04-02', activities: [] }, { date: '2099-04-03', activities: [] }],
    },
  })).trip;

  try {
    await Promise.all(models.map(model => model.init()));
    await start();
    const alice = await register('Alice');
    const bob = await register('Bob');
    const admin = await register('Support');
    await User.updateOne({ email: 'support@example.test' }, { role: 'admin' });
    await request('/auth/register', { method: 'POST', body: account('Alice'), status: 409 });
    const mine = await save(alice);
    const theirs = await save(bob, { destinationName: 'Boston, United States', destinationCity: 'Boston' });

    const path = '/trips/' + mine._id + '/matches';
    const matches = (await request(path, { cookie: alice })).matches;
    assert.equal(matches.length, 1);
    assert.equal(matches[0].name, 'Bob');
    assert.equal(matches[0].destinationCity, 'Boston');
    assert.equal(matches[0].compatibility.score, 90);
    assert.ok(!('email' in matches[0]));
    assert.equal((await request('/trips/' + theirs._id + '/matches', { cookie: bob })).matches[0].name, 'Alice');
    await request(path, { status: 401 });
    await Trip.updateOne({ _id: theirs._id }, { endDate: '2000-04-03' });
    assert.deepEqual((await request(path, { cookie: alice })).matches, []);
    await Trip.updateOne({ _id: theirs._id }, { endDate: savedTrip.endDate });
    await request('/trips/' + theirs._id + '/completion', {
      method: 'PATCH', cookie: bob, body: { completed: true, countryCode: 'US', city: 'Boston' },
    });
    assert.deepEqual((await request(path, { cookie: alice })).matches, []);
    await request('/trips/' + theirs._id + '/completion', { method: 'PATCH', cookie: bob, body: { completed: false } });

    const invitation = { ownTripId: mine._id, matchTripId: theirs._id };
    async function send() {
      return request('/companions/requests', { method: 'POST', cookie: alice, body: invitation, status: 201 });
    }
    const rejected = await send();
    assert.equal((await request('/companions/notifications', { cookie: bob })).unread, 1);
    await request('/companions/requests/' + rejected.id, { method: 'PATCH', cookie: bob, body: { action: 'reject' } });
    assert.equal((await request('/companions/notifications', { cookie: bob })).unread, 0);
    assert.equal((await request('/companions/notifications', { cookie: alice })).unread, 1);
    await request('/companions/requests', { method: 'POST', cookie: alice, body: invitation, status: 429 });
    await request('/companions/requests/' + rejected.id + '/seen', { method: 'POST', cookie: alice, body: { status: 'rejected' }, status: 204 });
    assert.equal((await request('/companions/notifications', { cookie: alice })).unread, 0);
    await CompanionRequest.updateOne({ _id: rejected.id }, { decisionAt: new Date(Date.now() - 25 * 60 * 60 * 1000) });
    const cancelled = await send();
    await request('/companions/requests/' + cancelled.id, { method: 'PATCH', cookie: alice, body: { action: 'cancel' } });
    const accepted = await send();
    const thread = '/companions/requests/' + accepted.id;
    await request('/companions/requests', { method: 'POST', cookie: alice, body: invitation, status: 409 });
    await request(thread, { cookie: alice, method: 'PATCH', body: { action: 'accept' }, status: 409 });
    await request(thread + '/messages', { cookie: alice, status: 403 });
    assert.ok((await request('/companions/requests', { cookie: bob })).requests.some(item => item.id === accepted.id && item.incoming));
    await request(thread, { cookie: bob, method: 'PATCH', body: { action: 'accept' } });
    await request(thread + '/messages', { cookie: alice, method: 'POST', body: { text: 'Could we share transport costs?' }, status: 201 });
    await request(thread + '/messages', { cookie: bob, method: 'POST', body: { text: 'Yes, let’s discuss the route.' }, status: 201 });
    await request(thread + '/messages', { cookie: admin, status: 404 });
    assert.equal((await request(thread + '/messages', { cookie: bob })).messages.length, 2);
    await request('/companions/safety', { method: 'POST', cookie: bob, body: { requestId: accepted.id, action: 'report', reason: 'Test moderation case' } });
    assert.equal((await request('/companions/reports', { cookie: admin })).reports.length, 1);
    await request('/companions/safety', { method: 'POST', cookie: bob, body: { requestId: accepted.id, action: 'block' } });
    assert.equal((await request(path, { cookie: alice })).matches.length, 0);
    await request(thread + '/messages', { method: 'POST', cookie: alice, body: { text: 'Blocked message' }, status: 403 });

    const complete = '/trips/' + mine._id + '/completion';
    await request(complete, { method: 'PATCH', cookie: alice, body: { completed: true, countryCode: 'US', city: 'New York City' } });
    await request('/history/home-country', { method: 'PUT', cookie: alice, body: { countryCode: 'PK' } });
    await request('/history/visits', { method: 'POST', cookie: alice, body: { countryCode: 'FR', city: 'Paris' }, status: 201 });
    const scores = Object.fromEntries(Object.keys(ratingCategories).map(key => [key, 8]));
    await request('/history/ratings', { method: 'PUT', cookie: alice, body: { countryCode: 'US', scores } });
    await request('/history/ratings', { method: 'PUT', cookie: alice, body: { countryCode: 'US', cityKey: 'new york city', scores } });
    await request('/history/ratings', { method: 'PUT', cookie: alice, body: {
      countryCode: 'US', cityKey: 'new york city', scores: { ...scores, food: 10 },
    } });
    const before = await request('/history', { cookie: alice });
    assert.equal(before.rankings.find(row => row.cityKey).scores.food, 10);
    assert.equal(summarizeHistory(before).progress.foreign, 2);
    assert.equal((await request('/history', { cookie: bob })).rankings.length, 0);
    await request('/history/visits/' + before.manual[0]._id, { method: 'DELETE', cookie: bob, status: 404 });
    await request(complete, { method: 'PATCH', cookie: alice, body: { completed: true, countryCode: 'US', city: 'Boston' } });
    assert.equal(summarizeHistory(await request('/history', { cookie: alice })).cities.has('US:boston'), true);

    const form = {
      topic: 'Complaint', rating: 2, features: ['planner'], featureRatings: { planner: 2 },
      answers: { itinerary: 'No', budget: 'Partly' }, message: 'The itinerary did not fit my budget.',
      reaction: 'The plans need better estimates.',
    };
    await request('/feedback', { method: 'POST', cookie: alice, status: 400, body: { ...form, featureRatings: { planner: 6 } } });
    const sent = await request('/feedback', { method: 'POST', cookie: alice, status: 201, body: form });
    assert.match(sent.trackingId, /^TC-[A-F0-9]{14}$/);
    assert.ok(sent.linked);
    const anonymous = await request('/feedback', { method: 'POST', cookie: alice, status: 201, body: {
      topic: 'General feedback', rating: 5, anonymous: true,
    } });
    assert.notEqual(sent.trackingId, anonymous.trackingId);
    assert.equal(anonymous.linked, false);
    const list = await request('/feedback/mine', { cookie: alice });
    assert.equal(list.entries.length, 1);
    const id = list.entries[0].id;
    assert.equal(list.entries[0].featureRatings.planner, 2);
    assert.deepEqual((await request('/feedback/mine', { cookie: bob })).entries, []);
    await request('/feedback/mine/' + id + '/reply', { method: 'POST', cookie: bob, status: 404, body: { text: 'Forbidden' } });
    await request('/feedback/admin', { cookie: alice, status: 403 });
    const metrics = await request('/feedback/analytics?feature=planner&topic=Complaint', { cookie: admin });
    assert.equal(metrics.total, 1);
    assert.equal(metrics.average, 2);
    assert.equal(metrics.pending, 1);
    assert.equal(metrics.featureAverages.find(row => row.key === 'planner').average, 2);
    assert.equal((await request('/feedback/analysis', { cookie: admin })).mode, 'Rule-based summary');
    await request('/feedback/admin/' + id, { method: 'PATCH', cookie: admin, body: { status: 'In progress', text: 'Please send the trip dates.' } });
    assert.equal((await request('/feedback/notifications', { cookie: alice })).unread, 1);
    assert.equal((await request('/feedback/notifications', { cookie: bob })).unread, 0);
    await request('/feedback/mine/' + id + '/reply', { method: 'POST', cookie: alice, body: { text: 'The trip was April 1–3.' } });
    await request('/feedback/admin/' + id, { method: 'PATCH', cookie: admin, body: { status: 'Resolved', text: 'Thank you for helping us improve.' } });
    const resolved = (await request('/feedback/mine', { cookie: alice })).entries[0];
    assert.equal(resolved.events.length, 3);
    assert.equal(resolved.status, 'Resolved');
    await request('/feedback/mine/' + id + '/seen', { method: 'POST', cookie: alice, body: { version: resolved.notificationVersion } });
    assert.equal((await request('/feedback/notifications', { cookie: alice })).unread, 0);
    assert.equal((await request('/feedback/analytics?status=Resolved', { cookie: admin })).resolutionRate, 100);

    await request('/auth/logout', { method: 'POST', cookie: alice, status: 204 });
    await request('/history', { cookie: alice, status: 401 });
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
    await start();
    const session = (await request('/auth/login', { method: 'POST', body: account('Alice') })).cookie;
    assert.equal((await request('/feedback/mine', { cookie: session })).entries[0].status, 'Resolved');
    assert.equal((await request(thread + '/messages', { cookie: session })).messages.length, 2);
    assert.equal((await request('/history', { cookie: session })).rankings.length, 2);
    await request('/trips/' + mine._id, { method: 'DELETE', cookie: session, status: 204 });
    await request('/history/visits/' + before.manual[0]._id, { method: 'DELETE', cookie: session });
    assert.equal(summarizeHistory(await request('/history', { cookie: session })).progress.countries, 0);
    await request('/trips/' + theirs._id + '/withdraw', { method: 'PATCH', cookie: bob });
    assert.equal((await request('/trips/' + theirs._id, { cookie: bob })).trip.travelMode, 'private');

    const first = await register('Listing Alice');
    const second = await register('Listing Bob');
    const plan = { ...savedTrip, destinationCountryCode: 'CA', destinationCity: 'Toronto' };
    const otherPlan = { ...plan, destinationCity: 'Ottawa' };
    const search = (cookie, body = plan) => request('/companions/search', { cookie, method: 'POST', body });
    const publish = (cookie, body = plan) => request('/companions/listing', { cookie, method: 'PUT', body });
    assert.deepEqual((await search(first)).matches, []);
    assert.equal(await CompanionListing.countDocuments({}), 0);
    assert.equal((await request('/trips', { cookie: first })).trips.length, 0);
    const publication = (await publish(second, otherPlan)).listing;
    const listingMatch = (await search(first)).matches[0];
    assert.equal(listingMatch.id, publication._id);
    assert.equal(listingMatch.source, 'listing');
    assert.equal(listingMatch.countryCode, 'CA');
    assert.equal(listingMatch.destinationCity, 'Ottawa');
    assert.ok(!('email' in listingMatch));
    assert.deepEqual((await search(second, otherPlan)).matches, []);

    const target = { id: publication._id, source: 'listing' };
    const requestCompanion = (cookie, options) => request('/companions/requests', {
      cookie, method: 'POST', body: { plan, target }, ...options,
    });
    await requestCompanion(second, { status: 404 });
    const community = await request('/companions/browse?countryCode=CA', { cookie: first });
    assert.deepEqual(community.listings.map(row => row.name), ['Listing Bob']);
    assert.equal((await request('/companions/browse?countryCode=US', { cookie: first })).listings.length, 0);
    const standaloneRequest = await request('/companions/requests', {
      cookie: first, method: 'POST', body: { target, join: true }, status: 201,
    });
    const standaloneThread = '/companions/requests/' + standaloneRequest.id;
    assert.equal((await request('/companions/listing', { cookie: first })).listing, null);
    const incoming = (await request('/companions/requests', { cookie: second })).requests.find(row => row.id === standaloneRequest.id);
    assert.equal(incoming.kind, 'join');
    assert.equal(incoming.notification, 'incoming');
    assert.equal(incoming.senderPlan.destinationCity, 'Ottawa');
    await request(standaloneThread, { cookie: second, method: 'PATCH', body: { action: 'accept' } });
    assert.equal((await request('/companions/notifications', { cookie: first })).unread, 1);
    await request(standaloneThread + '/messages', {
      cookie: first, method: 'POST', status: 201, body: { text: 'Would you like to share a train ride?' },
    });
    assert.equal((await request(standaloneThread + '/messages', { cookie: second })).messages[0].text,
      'Would you like to share a train ride?');

    await publish(first);
    assert.deepEqual((await search(second, otherPlan)).matches.map(row => row.name), ['Listing Alice']);
    const edited = (await publish(second, plan)).listing;
    assert.equal(edited._id, publication._id);
    assert.equal((await search(first)).matches[0].compatibility.score, 100);
    assert.equal((await request('/companions/listing', { cookie: second })).listing.destinationCity, 'Toronto');
    assert.equal((await request('/trips', { cookie: first })).trips.length, 0);
    assert.equal((await request('/trips', { cookie: second })).trips.length, 0);
    await request('/companions/listing', { cookie: second, method: 'DELETE' });
    assert.deepEqual((await search(first)).matches, []);
    assert.equal((await request(standaloneThread + '/messages', { cookie: second })).messages.length, 1);

  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (previousKey !== undefined) process.env.CLOUDFLARE_AI_TOKEN = previousKey;
  }
});
