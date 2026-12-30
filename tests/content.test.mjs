// What visitors read, on Cloudflare's own local engine with a pretend database. Nothing reaches the internet.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { root, startServer } from '../scripts/engine.mjs';

const saved = JSON.parse(readFileSync(join(root, 'content.json'), 'utf8'));
let server, db;
const get = async (path, init) => {
  const response = await server.fetch(`https://site.test${path}`, init);
  return { status: response.status, data: await response.json() };
};
const add = (kind, position, data) => db.prepare('INSERT INTO entries (kind, position, data, updated_at) VALUES (?, ?, ?, ?)').bind(kind, position, JSON.stringify(data), 'now').run();

before(async () => { server = await startServer(); db = server.db; });
after(() => server.stop());
beforeEach(() => db.prepare('DELETE FROM entries').run());

test('every entry goes through the database and comes back exactly the same', async () => {
  execFileSync(process.execPath, [join(root, 'scripts/make-import.mjs')]);
  const rows = readFileSync(join(root, 'import.sql'), 'utf8').trim().split('\n');
  await db.batch(rows.map((row) => db.prepare(row)));
  const { status, data } = await get('/api/content');
  assert.equal(status, 200);
  assert.deepEqual(data, saved);
});

test('items come in their saved order, whatever order they were added in', async () => {
  await add('step', 2, { text: 'second' });
  await add('step', 1, { text: 'first' });
  assert.deepEqual((await get('/api/content')).data.step, [{ text: 'first' }, { text: 'second' }]);
});

test('an empty database gives every list, empty', async () => {
  const { data } = await get('/api/content');
  assert.deepEqual(Object.keys(data).sort(), Object.keys(saved).sort());
  assert.ok(Object.values(data).every((list) => list.length === 0));
});

test('visitors can only read, and other addresses are not found', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await get('/api/content', { method })).status, 404);
  assert.equal((await get('/api/anything')).status, 404);
});
