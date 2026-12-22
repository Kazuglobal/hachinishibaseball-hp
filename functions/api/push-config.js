function json(status, body) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') {
    const res = json(405, { error: 'method_not_allowed' });
    res.headers.set('Allow', 'GET');
    return res;
  }

  const publicKey = typeof env.VAPID_PUBLIC_KEY === 'string' ? env.VAPID_PUBLIC_KEY.trim() : '';
  const hasDb = Boolean(env.PUSH_SUBSCRIPTIONS_DB);
  const enabled = Boolean(publicKey && hasDb);

  return json(200, {
    enabled,
    publicKey: enabled ? publicKey : null,
  });
}
