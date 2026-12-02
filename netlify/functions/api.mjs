import { isIP } from 'node:net';
import serverless from 'serverless-http';
import { createApp } from '../../server/app.js';
import { initializeDatabase } from '../../server/setup.js';

let ready;
let handle;

function apiPath(path) {
  const prefix = '/.netlify/functions/api';
  if (path === prefix) return '/api';
  return path?.startsWith(prefix + '/') ? '/api' + path.slice(prefix.length) : path;
}

function unavailable(message) {
  return Response.json({ message }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

export default async function handler(request, context) {
  if (!process.env.SUPABASE_DATABASE_URL) {
    return unavailable('Tripper database is not configured.');
  }

  try {
    ready ??= initializeDatabase({ bootstrap: false }).catch(error => {
      ready = undefined;
      throw error;
    });
    await ready;
    handle ??= serverless(createApp({ serveFrontend: false }));
    const url = new URL(request.url);
    const path = apiPath(url.pathname);
    const headers = new Headers(request.headers);
    headers.delete('forwarded');
    headers.delete('x-forwarded-for');
    const result = await handle({
      version: '2.0',
      rawPath: path,
      rawQueryString: url.search.slice(1),
      headers: Object.fromEntries(headers),
      body: request.body ? Buffer.from(await request.arrayBuffer()) : '',
      requestContext: {
        http: { method: request.method, path, sourceIp: isIP(context.ip) ? context.ip : '0.0.0.0' },
      },
    }, context);
    const responseHeaders = new Headers(result.headers);
    for (const cookie of result.cookies || []) responseHeaders.append('Set-Cookie', cookie);
    const noBody = request.method === 'HEAD' || [204, 205, 304].includes(result.statusCode);
    const body = noBody ? null : result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body;
    return new Response(body, { status: result.statusCode, headers: responseHeaders });
  } catch (error) {
    console.error('Tripper API initialization failed.', error.code || error.name);
    return unavailable('Tripper is temporarily unavailable. Please try again shortly.');
  }
}
