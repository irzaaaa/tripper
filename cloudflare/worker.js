const model = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const secretPattern = /^[A-Za-z0-9_-]{43,128}$/;
const maxBodyBytes = 80 * 1024;
const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function authorized(header, secret) {
  const candidate = /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(header ?? '')?.[1];
  if (!candidate || !secretPattern.test(secret ?? '')) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode(secret));
  return crypto.subtle.verify('HMAC', key, expected, encoder.encode(candidate));
}

async function readJson(body) {
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        throw new RangeError('Request too large');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function modelInput(payload) {
  const { messages, max_tokens: maxTokens } = payload ?? {};
  if (!Array.isArray(messages) || messages.length < 2 || messages.length > 11 ||
      !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 550 ||
      messages[0]?.role !== 'system' || messages.at(-1)?.role !== 'user') return null;
  const valid = messages.every((message, index) => (
    typeof message?.content === 'string' && message.content.trim() &&
    message.content.length <= 2500 &&
    (index === 0 || ['user', 'assistant'].includes(message.role))
  ));
  if (!valid || messages.reduce((length, message) => length + message.content.length, 0) > 16000) return null;
  return {
    messages: messages.map(({ role, content }) => ({ role, content })),
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
    temperature: 0.2,
  };
}

async function complete(ai, input) {
  let timer;
  try {
    const result = await Promise.race([
      ai.run(model, input),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Inference timed out')), 8000); }),
    ]);
    const reply = typeof result?.response === 'string' ? JSON.parse(result.response) : result?.response;
    if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw new Error('Invalid model reply');
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/v1/chat') return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
    if (!await authorized(request.headers.get('Authorization'), env.CLOUDFLARE_AI_WORKER_SECRET)) {
      return json({ error: 'Unauthorized' }, 401);
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: 'Expected JSON' }, 415);
    }
    if (Number(request.headers.get('Content-Length')) > maxBodyBytes) return json({ error: 'Request too large' }, 413);
    let input;
    try {
      input = modelInput(await readJson(request.body));
    } catch (error) {
      if (error instanceof RangeError) return json({ error: 'Request too large' }, 413);
      return json({ error: 'Invalid JSON' }, 400);
    }
    if (!input) return json({ error: 'Invalid chat request' }, 400);
    try {
      return json({ result: await complete(env.AI, input) });
    } catch {
      return json({ error: 'Workers AI is unavailable' }, 502);
    }
  },
};
