import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../cloudflare/worker.js';
import { aiFeedbackSummary, aiTripPace, travelChat, workersAIAvailable } from './travel-assistant.js';

const origin = 'https://tripper-ai.test.workers.dev';
const sharedSecret = 'temporary-only-shared-secret-for-worker-tests';
const messages = [{ role: 'system', content: 'Return JSON.' }, { role: 'user', content: 'Try Dublin.' }];
const payload = { messages, max_tokens: 80 };

function request(body, options = {}) {
  return new Request(origin + '/v1/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sharedSecret, ...options.headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('the Workers AI bridge authenticates and validates requests before inference', async () => {
  let calls = 0;
  const env = {
    CLOUDFLARE_AI_WORKER_SECRET: sharedSecret,
    AI: { run: async (model, input) => {
      calls++;
      assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
      assert.deepEqual(input, { ...payload, response_format: { type: 'json_object' }, temperature: 0.2 });
      return { response: { itinerary: 'Dublin' } };
    } },
  };

  assert.equal((await worker.fetch(new Request(origin + '/other'), env)).status, 404);
  assert.equal((await worker.fetch(new Request(origin + '/v1/chat'), env)).status, 405);
  assert.equal((await worker.fetch(request(payload, { headers: { Authorization: '' } }), env)).status, 401);
  assert.equal((await worker.fetch(request(payload, { headers: {
    Authorization: 'Bearer ' + sharedSecret.replace('temporary', 'different'),
  } }), env)).status, 401);
  assert.equal((await worker.fetch(request(payload), { ...env, CLOUDFLARE_AI_WORKER_SECRET: 'short' })).status, 401);
  assert.equal((await worker.fetch(request(payload, { headers: { 'Content-Type': 'text/plain' } }), env)).status, 415);
  assert.equal((await worker.fetch(request('{"unterminated"'), env)).status, 400);
  assert.equal((await worker.fetch(request({ ...payload, max_tokens: 9999 }), env)).status, 400);
  assert.equal((await worker.fetch(request({ ...payload, messages: [{ role: 'user', content: 'Hello' }] }), env)).status, 400);
  assert.equal((await worker.fetch(request(' '.repeat(81 * 1024)), env)).status, 413);
  assert.equal(calls, 0);

  const response = await worker.fetch(request({ ...payload, model: 'ignored', temperature: 5 }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { result: { itinerary: 'Dublin' } });
  assert.equal(calls, 1);

  assert.equal((await worker.fetch(request(payload), { ...env, AI: { run: async () => ({ response: 'not JSON' }) } })).status, 502);
});

test('the Tripper server uses the Worker with no REST credential and keeps the chat travel-only', async () => {
  const values = {
    CLOUDFLARE_ACCOUNT_ID: undefined, CLOUDFLARE_AI_TOKEN: undefined,
    CLOUDFLARE_AI_WORKER_URL: origin, CLOUDFLARE_AI_WORKER_SECRET: sharedSecret,
  };
  const original = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  const restore = env => {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  restore(values);

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, origin + '/v1/chat');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + sharedSecret);
    return worker.fetch(new Request(url, options), {
      CLOUDFLARE_AI_WORKER_SECRET: sharedSecret,
      AI: { run: async (_model, input) => {
        calls++;
        assert.equal(input.response_format.type, 'json_object');
        const system = input.messages[0].content;
        if (system.includes('aggregate Tripper survey statistics')) {
          assert.deepEqual(JSON.parse(input.messages[1].content), {
            total: 1, average: 5, pending: 0, resolved: 1, problems: [],
            appreciated: [{ name: 'Map quality', count: 1, average: 5 }],
          });
          return { response: { summary: 'There is one survey response.' } };
        }
        const pace = system.includes('pace of a trip');
        const question = input.messages.at(-1).content;
        if (question === 'Who walked on the Moon first?') {
          return { response: { scope: ['outside'], reply: ['Discard this answer.'] } };
        }
        if (question === 'Malformed answer') {
          return { response: { scope: ['travel', 'outside'], reply: 'Discard this answer.' } };
        }
        return { response: JSON.stringify(pace ? { stopsPerDay: 2, priority: 'Food' }
          : { scope: ['travel'], reply: ['Visit museums in Dublin.', 'Explore the city centre.'], mapQuery: 'Dublin museums' }) };
      } },
    });
  };
  try {
    assert.equal(workersAIAvailable(), true);
    assert.equal((await travelChat([{ role: 'user', content: 'How to make brownies' }])).mode, 'redirect');
    assert.equal(calls, 0);
    assert.deepEqual(await travelChat([{ role: 'user', content: 'What to do in Dublin?' }]), {
      mode: 'ai', reply: 'Visit museums in Dublin.\nExplore the city centre.', mapQuery: 'Dublin museums',
    });
    const outside = await travelChat([{ role: 'user', content: 'Who walked on the Moon first?' }]);
    assert.equal(outside.mode, 'redirect');
    assert.doesNotMatch(outside.reply, /Discard/);
    await assert.rejects(() => travelChat([{ role: 'user', content: 'Malformed answer' }]), /invalid response/);
    assert.deepEqual(await aiTripPace({ destination: 'Dublin', days: 2, travelers: 1, budget: 20000, preferences: ['Food'] }),
      { stopsPerDay: 2, priority: 'Food' });
    assert.equal(calls, 4);
    assert.equal(await aiFeedbackSummary({
      total: 1, average: 5, pending: 0, resolved: 1, problems: [],
      appreciated: [{ name: 'Map quality', count: 1, average: 5, email: 'private@example.test' }],
      entries: [{ email: 'private@example.test', userName: 'Private user' }],
    }), 'There is one survey response.');
    assert.equal(calls, 5);
    process.env.CLOUDFLARE_AI_WORKER_URL = 'http://tripper-ai.test.workers.dev';
    assert.equal(workersAIAvailable(), false);
    await assert.rejects(() => travelChat([{ role: 'user', content: 'What to do in Dublin?' }]), /not configured/);
    assert.equal(calls, 5);
  } finally {
    globalThis.fetch = originalFetch;
    restore(original);
  }
});
