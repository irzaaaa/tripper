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

export async function handler(event, context) {
  if (!process.env.SUPABASE_DATABASE_URL) {
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ message: 'Tripper database is not configured.' }),
    };
  }

  try {
    ready ??= initializeDatabase({ bootstrap: false }).catch(error => {
      ready = undefined;
      throw error;
    });
    await ready;
    handle ??= serverless(createApp({ serveFrontend: false }));
    const http = event.requestContext?.http;
    const normalized = {
      ...event,
      path: apiPath(event.path),
      rawPath: apiPath(event.rawPath),
      ...(http && { requestContext: { ...event.requestContext, http: { ...http, path: apiPath(http.path) } } }),
    };
    return await handle(normalized, context);
  } catch (error) {
    console.error('Tripper API initialization failed.', error.code || error.name);
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ message: 'Tripper is temporarily unavailable. Please try again shortly.' }),
    };
  }
}
