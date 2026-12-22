/**
 * Dol Baz Mini App — API worker.
 * One read-only endpoint. Every request must carry Telegram's signed initData.
 */

const MAX_PLAYERS = 4000;
const MAX_AUTH_AGE_S = 24 * 60 * 60;
const CACHE_MS = 30_000;

const enc = new TextEncoder();
let cache = { at: 0, rows: null }; // per-isolate, spares D1 under bursts

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/map') {
      return pathname.startsWith('/api/') ? json({ error: 'not_found' }, 404) : env.ASSETS.fetch(request);
    }
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    if (!env.BOT_TOKEN) return json({ error: 'server_not_configured' }, 500);

    const auth = request.headers.get('authorization') ?? '';
    const user = auth.startsWith('tma ') ? await verifyInitData(auth.slice(4), env.BOT_TOKEN) : null;
    if (!user) return json({ error: 'unauthorized' }, 401);

    try {
      return json(await buildMap(env, user.id));
    } catch (err) {
      console.error('map query failed', err);
      return json({ error: 'server_error' }, 500);
    }
  },
};

/** HMAC check as described in Telegram's "Validating data received via the Mini App". */
export async function verifyInitData(initData, botToken, nowS = Date.now() / 1000) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const checkString = [...params]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('\n');

  const secret = await hmac(enc.encode('WebAppData'), botToken);
  const expected = hex(await hmac(secret, checkString));
  if (!safeEqual(expected, hash)) return null;

  const authDate = Number(params.get('auth_date'));
  if (!authDate || nowS - authDate > MAX_AUTH_AGE_S) return null;

  try {
    const user = JSON.parse(params.get('user'));
    return Number.isSafeInteger(user?.id) ? user : null;
  } catch {
    return null;
  }
}

async function buildMap(env, viewerId) {
  if (!cache.rows || Date.now() - cache.at > CACHE_MS) {
    const { results } = await env.DB.prepare(
      'SELECT id, username, size, plan FROM users ORDER BY size DESC, id ASC LIMIT ?',
    ).bind(MAX_PLAYERS).all();

    // Telegram ids never leave the server: the client gets an opaque, stable key.
    const keyBase = await crypto.subtle.importKey(
      'raw', enc.encode(env.BOT_TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    );
    const rows = await Promise.all(results.map(async (row, i) => ({
      id: row.id,
      key: hex(await crypto.subtle.sign('HMAC', keyBase, enc.encode(`map:${row.id}`))).slice(0, 16),
      name: row.username,
      size: Number(row.size) || 0,
      vip: Boolean(row.plan) && row.plan !== 'free',
      rank: i + 1,
    })));
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    cache = { at: Date.now(), rows, total: count?.n ?? rows.length };
  }

  let mine = cache.rows.find((r) => r.id === viewerId);

  // The viewer may sit below the cap; fetch them so "find me" always works.
  if (!mine) {
    const row = await env.DB.prepare('SELECT id, username, size, plan FROM users WHERE id = ?').bind(viewerId).first();
    if (row) {
      const above = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE size > ?').bind(row.size ?? 0).first();
      mine = {
        id: viewerId, key: 'me', name: row.username, size: Number(row.size) || 0,
        vip: Boolean(row.plan) && row.plan !== 'free', rank: (above?.n ?? 0) + 1,
      };
    }
  }

  const showSizes = env.SHOW_SIZES !== 'false';
  const list = mine && !cache.rows.includes(mine) ? [...cache.rows, mine] : cache.rows;

  return {
    total: cache.total,
    registered: Boolean(mine),
    players: list.map(({ id, size, ...p }) => {
      const me = id === viewerId;
      // District is decided here so hiding sizes does not break the map.
      return { ...p, me, district: districtOf(size), size: showSizes || me ? size : null };
    }),
  };
}

/** Which of the three signs a player lives under. Edit the thresholds freely. */
export function districtOf(size) {
  if (size >= 100) return 'chucholestan';
  if (size >= 50) return 'dudulestan';
  return 'dolbazan'; // under 50 cm, including brand-new players
}

async function hmac(key, message) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(message));
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
