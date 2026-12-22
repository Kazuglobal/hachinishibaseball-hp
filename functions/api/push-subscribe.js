const BODY_LIMIT = 4096;

function json(status, body) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function readJson(request) {
  const length = request.headers.get('Content-Length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > BODY_LIMIT)) {
    return { error: 413 };
  }
  try {
    const text = await request.text();
    if (text.length > BODY_LIMIT) return { error: 413 };
    return { data: JSON.parse(text) };
  } catch {
    return { error: 400 };
  }
}

function isValidEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length < 16 || endpoint.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (request.method !== 'POST' && request.method !== 'DELETE') {
    const res = json(405, { error: 'method_not_allowed' });
    res.headers.set('Allow', 'POST, DELETE');
    return res;
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return json(403, { error: 'origin_not_allowed' });
  }

  const db = env.PUSH_SUBSCRIPTIONS_DB;
  if (!db) {
    return json(503, { error: 'push_unavailable' });
  }

  const { data, error } = await readJson(request);
  if (error) return json(error, { error: 'invalid_body' });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return json(400, { error: 'invalid_payload' });
  }

  try {
    if (request.method === 'DELETE') {
      const endpoint = data.endpoint;
      if (!isValidEndpoint(endpoint)) {
        return json(400, { error: 'invalid_endpoint' });
      }
      await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
      return json(200, { ok: true });
    }

    const endpoint = data.endpoint;
    const p256dh = data?.keys?.p256dh;
    const auth = data?.keys?.auth;

    if (
      !isValidEndpoint(endpoint) ||
      typeof p256dh !== 'string' ||
      p256dh.length < 20 ||
      p256dh.length > 256 ||
      typeof auth !== 'string' ||
      auth.length < 10 ||
      auth.length > 128
    ) {
      return json(400, { error: 'invalid_subscription' });
    }

    const now = Date.now();
    await db
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           updated_at = excluded.updated_at`
      )
      .bind(endpoint, p256dh, auth, now, now)
      .run();

    return json(200, { ok: true });
  } catch (err) {
    console.error('push-subscribe error:', err);
    return json(500, { error: 'internal_error' });
  }
}
