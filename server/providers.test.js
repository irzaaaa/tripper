import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from './app.js';
import { normalizeTrip } from './travel.js';
import { hydrateGoogleStops } from './discovery.js';

function place(id, name, country, types) {
  return {
    id, displayName: { text: name }, location: { latitude: 53, longitude: -6 },
    addressComponents: [{ shortText: country, types: ['country'] }], types,
  };
}

test('lookup and planner use Google places, and Workers AI stays on travel topics', async () => {
  const environment = {
    GOOGLE_PLACES_API_KEY: 'test-maps', CLOUDFLARE_AI_TOKEN: 'test-ai', CLOUDFLARE_ACCOUNT_ID: 'test-account',
  };
  const bridgeKeys = ['CLOUDFLARE_AI_WORKER_URL', 'CLOUDFLARE_AI_WORKER_SECRET'];
  const originals = Object.fromEntries([...Object.keys(environment), ...bridgeKeys].map(key => [key, process.env[key]]));
  for (const key of bridgeKeys) delete process.env[key];
  Object.assign(process.env, environment);
  const actual = globalThis.fetch;
  let cloudCalls = 0;
  let suggestionCalls = 0;
  globalThis.fetch = async (url, options) => {
    const hostname = new URL(url).hostname;
    if (hostname === 'api.cloudflare.com') {
      cloudCalls++;
      const request = JSON.parse(options.body);
      assert.equal(options.headers.Authorization, 'Bearer test-ai');
      assert.equal(request.response_format.type, 'json_object');
      assert.doesNotMatch(options.body, /Google-supplied gallery/);
      const system = request.messages[0].content;
      const latest = request.messages.at(-1).content;
      if (system.includes('Recommend named real attractions')) {
        suggestionCalls++;
        const places = latest.includes('Dingle') ? [] : [
          { name: 'Sligo Abbey', category: 'Culture' },
          { name: 'Sligo abbey', category: 'Culture' },
          { name: 'https://maps.example/invalid', category: 'Culture' },
          { name: 'Doorly Park', category: 'Nature' },
        ];
        return Response.json({ choices: [{ message: { content: JSON.stringify({ places }) } }] });
      }
      const response = system.includes('pace of a trip') ? { stopsPerDay: 1, priority: 'Culture' }
        : system.includes('tip string') ? { tip: 'Group visits in the same neighbourhood.' }
        : latest.includes('JavaScript') ? { scope: 'outside', reply: 'Do not show this' }
        : { scope: 'travel', reply: 'Try a two-day itinerary in Dublin.', mapQuery: 'Dublin museums' };
      return Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] });
    }
    if (hostname === 'places.googleapis.com') {
      assert.equal(options.headers['X-Goog-Api-Key'], 'test-maps');
      assert.ok(options.headers['X-Goog-FieldMask']);
      if (options.method === 'GET') return Response.json(place('Gallery123', 'Google-supplied gallery', 'IE', ['museum']));
      const request = JSON.parse(options.body);
      if (request.textQuery.startsWith('Dublin')) {
        return Response.json({ places: [
          place('DublinIE', 'Dublin', 'IE', ['locality']),
          place('DublinUS', 'Dublin', 'US', ['locality']),
        ] });
      }
      assert.match(request.textQuery, /museums.*Dublin/);
      return Response.json({ places: [
        place('Gallery123', 'Google-supplied gallery', 'IE', ['museum']),
        place('Gallery456', 'Another gallery', 'IE', ['museum']),
        place('GalleryUS', 'A museum abroad', 'US', ['museum']),
      ] });
    }
    return actual(url, options);
  };
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const request = async (path, body) => {
      const response = await actual(origin + '/api' + path, body && {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    };
    const suggestions = await request('/discovery/suggestions?q=Dublin&countryCode=IE');
    assert.deepEqual(suggestions.data.suggestions.map(item => item.id), ['google:DublinIE']);

    const details = {
      destinationName: 'Dublin, Ireland', destinationCountryCode: 'IE', travelers: 1,
      budget: 70000, startDate: '2099-05-12', endDate: '2099-05-12', preferences: ['Culture'],
    };
    const result = await request('/trips/generate', details);
    assert.equal(result.status, 200);
    assert.equal(result.data.source, 'google');
    assert.equal(result.data.aiPlanned, true);
    assert.equal(suggestionCalls, 0);
    assert.deepEqual(result.data.trip.days[0].activities.map(item => item.googlePlaceId), ['Gallery123']);
    const saved = normalizeTrip(result.data.trip);
    assert.deepEqual(saved.days[0].activities[0], {
      name: 'Google Maps stop', category: 'Culture', cost: 0, time: '09:30', googlePlaceId: 'Gallery123',
    });
    assert.equal((await hydrateGoogleStops(saved)).days[0].activities[0].name, 'Google-supplied gallery');
    assert.match((await request('/trips/advice', result.data.trip)).data.tip, /Group visits/);

    const chat = text => request('/features/assistant/chat', { messages: [{ role: 'user', content: text }] });
    const calls = cloudCalls;
    assert.equal((await chat('How to make brownies')).data.mode, 'redirect');
    assert.equal(cloudCalls, calls);
    assert.equal((await chat('What is JavaScript?')).data.mode, 'redirect');
    assert.equal((await chat('Trip to Dublin')).data.mapQuery, 'Dublin museums');

    delete process.env.GOOGLE_PLACES_API_KEY;
    const ai = await request('/trips/generate', { ...details, destinationName: 'Sligo, Ireland', endDate: '2099-05-13' });
    assert.equal(ai.status, 200);
    assert.equal(ai.data.source, 'ai');
    assert.match(ai.data.note, /Google Maps link to verify/);
    const activities = ai.data.trip.days.flatMap(day => day.activities);
    assert.deepEqual(activities.map(({ name }) => name), ['Sligo Abbey', 'Doorly Park']);
    assert.ok(activities.every(activity => activity.aiSuggested && !activity.googlePlaceId && !activity.location));
    assert.ok(normalizeTrip(ai.data.trip).days.every(day => day.activities.every(activity => activity.aiSuggested)));
    const rejectedSuggestions = await request('/trips/generate', { ...details, destinationName: 'Dingle, Ireland' });
    assert.equal(rejectedSuggestions.data.source, 'search');
    assert.equal(suggestionCalls, 2);

    delete process.env.CLOUDFLARE_AI_TOKEN;
    const fallback = await request('/trips/generate', { ...details, destinationName: 'Sligo, Ireland' });
    assert.equal(fallback.data.source, 'search');
    assert.ok(fallback.data.trip.days[0].activities.length > 0);
    assert.equal((await chat('Trip to Dublin')).status, 503);
  } finally {
    await new Promise(resolve => server.close(resolve));
    globalThis.fetch = actual;
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
