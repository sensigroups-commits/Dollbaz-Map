// Run with `npm test` (Node 22.5+, no dependencies).
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker, { verifyInitData } from '../src/worker.js';

const TOKEN = '123456:TEST';
const sign = (fields, token = TOKEN) => {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
};
const now = Math.floor(Date.now() / 1000);
const good = sign({ auth_date: String(now), user: JSON.stringify({ id: 7 }), signature: 'x' });

assert.equal((await verifyInitData(good, TOKEN)).id, 7);
assert.equal(await verifyInitData(good, 'other:token'), null);
assert.equal(await verifyInitData(good.replace('%22id%22%3A7', '%22id%22%3A8'), TOKEN), null);
assert.equal(await verifyInitData(sign({ auth_date: String(now - 90000), user: '{"id":7}' }), TOKEN), null);

// Minimal D1 shim over real SQLite, using the bot's own users table.
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, size REAL DEFAULT 1, plan TEXT DEFAULT 'free')");
for (const [id, name, size, plan] of [[1, 'a', 80, 'vip'], [7, 'b', 12, 'free'], [9, 'c', -3, 'free']]) {
  db.prepare('INSERT INTO users VALUES (?,?,?,?)').run(id, name, size, plan);
}
const DB = {
  prepare(sql) {
    const stmt = db.prepare(sql);
    const run = (args) => ({ all: async () => ({ results: stmt.all(...args) }), first: async () => stmt.get(...args) ?? null });
    return { ...run([]), bind: (...args) => run(args) };
  },
};
const env = { BOT_TOKEN: TOKEN, DB, SHOW_SIZES: 'false' };
const call = (auth) => worker.fetch(new Request('https://x/api/map', { headers: auth ? { authorization: auth } : {} }), env);

assert.equal((await call()).status, 401);
const res = await call(`tma ${good}`);
assert.equal(res.status, 200);
const body = await res.json();
assert.equal(body.total, 3);
assert.deepEqual(body.players.map((p) => p.district), ['dolbazan', 'dudulestan', 'chucholestan']);
assert.deepEqual(body.players.map((p) => p.size), [null, 12, null]); // hidden except own
assert.ok(body.players.every((p) => !('id' in p)));
console.log('all worker tests passed');
