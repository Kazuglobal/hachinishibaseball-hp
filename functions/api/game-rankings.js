const games = new Set(['homerun', 'pitching', 'catch']);
const topLimit = 10;
const bodyLimit = 1024;
const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const nicknamePattern = /^[\p{L}\p{N}\p{M} _・ー‐-]+$/u;
const dateFormat = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo' });

function response(status, body) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function top(db, game) {
  const result = await db.prepare(
    'SELECT run_id, nickname, score, created_at FROM game_rankings WHERE game = ? ORDER BY score DESC, id ASC LIMIT ?'
  ).bind(game, topLimit).all();
  if (!result.success) throw new Error('Board read failed');
  return result.results;
}

function publicBoard(rows) {
  return rows.map(row => ({ nickname: row.nickname, score: row.score, date: dateFormat.format(row.created_at) }));
}

async function readBody(request) {
  const length = request.headers.get('Content-Length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > bodyLimit)) {
    return { error: 413 };
  }
  if (!request.body) return { error: 400 };
  const reader = request.body.getReader();
  const buffer = new Uint8Array(bodyLimit);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > bodyLimit) {
        void reader.cancel().catch(() => {});
        return { error: 413 };
      }
      buffer.set(value, size);
      size += value.length;
    }
    return { data: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size))) };
  } catch {
    return { error: 400 };
  }
}

export async function onRequest({ request, env }) {
  const path = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'POST') {
    const answer = response(405, { error: 'method_not_allowed' });
    answer.headers.set('Allow', 'GET, POST');
    return answer;
  }
  const db = env.GAME_RANKINGS_DB;
  if (!db) return response(503, { error: 'rankings_unavailable' });

  try {
    if (request.method === 'GET') {
      const game = path.searchParams.get('game');
      if (!games.has(game)) return response(400, { error: 'invalid_game' });
      return response(200, { entries: publicBoard(await top(db, game)) });
    }

    if (request.headers.get('Origin') !== path.origin) return response(403, { error: 'origin' });
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return response(415, { error: 'json_required' });
    }
    const { data, error } = await readBody(request);
    if (error) return response(error, { error: 'invalid_body' });
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return response(400, { error: 'invalid_score' });
    }
    const { game, nickname, score, runId } = data;
    const name = typeof nickname === 'string' ? nickname.trim().normalize('NFC') : '';
    if (!games.has(game) || !nicknamePattern.test(name) || [...name].length > 20 ||
        !Number.isSafeInteger(score) || score < 0 || score > 100000 ||
        typeof runId !== 'string' || !runIdPattern.test(runId)) {
      return response(400, { error: 'invalid_score' });
    }

    const write = await db.prepare(
      'INSERT INTO game_rankings (run_id, game, nickname, score, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(run_id) DO NOTHING'
    ).bind(runId, game, name, score, Date.now()).run();
    if (!write.success) throw new Error('Score write failed');
    if (write.meta.changes === 0) {
      const existing = await db.prepare(
        'SELECT game, nickname, score FROM game_rankings WHERE run_id = ?'
      ).bind(runId).first();
      if (!existing || existing.game !== game || existing.nickname !== name || existing.score !== score) {
        return response(409, { error: 'run_already_registered' });
      }
    }
    const rows = await top(db, game);
    return response(write.meta.changes === 0 ? 200 : 201, {
      rank: rows.findIndex(row => row.run_id === runId) + 1,
      entries: publicBoard(rows),
    });
  } catch {
    return response(503, { error: 'rankings_unavailable' });
  }
}
