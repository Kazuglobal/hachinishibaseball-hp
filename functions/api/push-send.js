import { sendWebPushNotification, timingSafeEqual } from '../../lib/webpush.js';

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

function sanitizeUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '/';
  const trimmed = value.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // ignore invalid URL
  }
  return '/';
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    const res = json(405, { error: 'method_not_allowed' });
    res.headers.set('Allow', 'POST');
    return res;
  }

  const adminToken = typeof env.PUSH_ADMIN_TOKEN === 'string' ? env.PUSH_ADMIN_TOKEN.trim() : '';
  const publicKey = typeof env.VAPID_PUBLIC_KEY === 'string' ? env.VAPID_PUBLIC_KEY.trim() : '';
  const privateKey = typeof env.VAPID_PRIVATE_KEY === 'string' ? env.VAPID_PRIVATE_KEY.trim() : '';
  const subject =
    typeof env.VAPID_SUBJECT === 'string' && env.VAPID_SUBJECT.trim()
      ? env.VAPID_SUBJECT.trim()
      : 'https://hachinohenishibaseball.com';
  const db = env.PUSH_SUBSCRIPTIONS_DB;

  if (!adminToken || !publicKey || !privateKey || !db) {
    return json(503, { error: 'push_not_configured' });
  }

  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !timingSafeEqual(match[1].trim(), adminToken)) {
    return json(401, { error: 'unauthorized' });
  }

  let data;
  try {
    const text = await request.text();
    if (text.length > BODY_LIMIT) return json(413, { error: 'payload_too_large' });
    data = JSON.parse(text);
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const title = typeof data?.title === 'string' ? data.title.trim().slice(0, 80) : '';
  const body = typeof data?.body === 'string' ? data.body.trim().slice(0, 240) : '';
  const targetUrl = sanitizeUrl(data?.url);
  const tag =
    typeof data?.tag === 'string' && data.tag.trim()
      ? data.tag.trim().slice(0, 64)
      : 'hachinishi-ob-news';

  if (!title || !body) {
    return json(400, { error: 'title_and_body_required' });
  }

  const result = await db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions')
    .all();

  if (!result.success) {
    return json(500, { error: 'db_read_failed' });
  }

  const subscriptions = result.results || [];
  const payload = { title, body, url: targetUrl, tag };
  const vapid = { subject, publicKey, privateKey };

  let sent = 0;
  let failed = 0;
  const goneIds = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        const res = await sendWebPushNotification(sub, payload, vapid);
        if (res.ok) {
          sent++;
        } else if (res.gone) {
          goneIds.push(sub.id);
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    })
  );

  for (const id of goneIds) {
    await db.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(id).run();
  }

  return json(200, {
    ok: true,
    total: subscriptions.length,
    sent,
    failed,
    removed: goneIds.length,
  });
}
