// Who can change the lists, what they can save, and whether undo puts everything back.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { badge, makeKeys, startServer } from '../scripts/engine.mjs';

const AJ = 'aj@example.com';
const MATE = 'groupmate@example.com';
const EMAILS = ' AJ@Example.com, groupmate@example.com ,';
const HOME = 'https://site.test';
let server;
const tokens = {};

const send = async (token, method, path, body, { origin = HOME, type = 'application/json', to = server } = {}) => {
  const response = await to.fetch(`${HOME}/api/admin/${path}`, {
    method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    headers: { ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}), ...(origin ? { Origin: origin } : {}), ...(type ? { 'Content-Type': type } : {}) },
  });
  return { status: response.status, data: await response.json() };
};
const as = (who) => (method, path, body, more) => send(tokens[who], method, path, body, more);
const aj = (...all) => as(AJ)(...all);
const mate = (...all) => as(MATE)(...all);
const all = async () => (await aj('GET', 'all')).data;
const list = async (kind) => (await all()).entries.filter((entry) => entry.kind === kind);
const site = async () => (await server.fetch(`${HOME}/api/content`)).json();
const ok = (answer) => { assert.ok(answer.status < 300, JSON.stringify(answer)); return answer.data; };

before(async () => {
  server = await startServer({ emails: EMAILS });
  for (const who of [AJ, MATE]) tokens[who] = await badge(who);
});
after(() => server.stop());
beforeEach(() => server.fill());

const FAQ = { question: 'Bago?', answer: 'Oo.' };
const ADDRESSES = [['GET', 'all'], ['POST', 'entries', { kind: 'faq', data: FAQ }], ['PUT', 'entries/1', { data: {}, version: 1 }], ['DELETE', 'entries/1', { version: 1 }],
  ['PUT', 'order', { kind: 'faq', ids: [1] }], ['POST', 'changes/1/undo', {}], ['GET', 'anything']];

test('without a true, current sign-in for someone on the list, everything is closed', async () => {
  const other = await makeKeys();
  const real = tokens[AJ];
  const [head, , sign] = real.split('.');
  const past = Math.floor(Date.now() / 1000) - 5;
  const wrong = {
    'no sign-in': null, 'not a badge': 'hello', 'three dots of nothing': '..',
    'signed by someone else': await badge(AJ, { signWith: other.privateKey }),
    'words changed after signing': `${head}.${Buffer.from(JSON.stringify({ email: AJ, iss: 'https://laptop.cloudflareaccess.com', aud: ['iskolar'], exp: past + 9999 })).toString('base64url')}.${sign}`,
    'no signature': `${real.split('.').slice(0, 2).join('.')}.`,
    'says it needs no signature': await badge(AJ, { head: { alg: 'none' } }),
    'unknown key': await badge(AJ, { head: { kid: 'other' } }),
    expired: await badge(AJ, { body: { exp: past } }),
    'never ends': await badge(AJ, { body: { exp: undefined } }),
    'not valid yet': await badge(AJ, { body: { nbf: past + 9999 } }),
    'for another app': await badge(AJ, { body: { aud: ['other'] } }),
    'from another team': await badge(AJ, { body: { iss: 'https://evil.cloudflareaccess.com' } }),
    'not on the list': await badge('stranger@example.com'),
    'part of an email on the list': await badge('mate@example.com'),
    'no email': await badge(undefined), 'empty email': await badge(''),
  };
  const before = await all();
  for (const [name, token] of Object.entries(wrong)) for (const [method, path, body] of ADDRESSES) assert.equal((await send(token, method, path, body)).status, 403, `${name}: ${method} ${path}`);
  assert.deepEqual(await all(), before);
});

test('everyone on the list can sign in, whatever capitals the list or the badge uses', async () => {
  assert.equal(ok(await aj('GET', 'all')).me, AJ);
  assert.equal(ok(await mate('GET', 'all')).me, MATE);
  assert.equal(ok(await send(await badge('Groupmate@Example.com'), 'GET', 'all')).me, MATE);
});

test('a missing setting, or sign-in keys that can’t be fetched, close the door instead of opening it', async () => {
  const doors = [{ vars: { TEAM_DOMAIN: '' } }, { vars: { POLICY_AUD: '' } }, { vars: { ADMIN_EMAILS: ' , ' } }, { certsAnswer: () => { throw new Error('down'); } }];
  await Promise.all(doors.map(async (door) => {
    const other = await startServer({ emails: EMAILS, ...door });
    try { assert.equal((await send(tokens[AJ], 'GET', 'all', undefined, { to: other })).status, 403, JSON.stringify(door)); } finally { await other.stop(); }
  }));
});

test('another website can’t save through someone who is signed in', async () => {
  const before = await all();
  for (const origin of ['https://evil.example', null, 'null']) assert.equal((await aj('POST', 'entries', { kind: 'faq', data: FAQ }, { origin })).status, 403);
  assert.equal((await aj('POST', 'entries', { kind: 'faq', data: FAQ }, { type: 'text/plain' })).status, 415);
  assert.deepEqual(await all(), before);
});

test('everything on the site today can be saved again unchanged', async () => {
  const before = await site();
  for (const { id, data, version } of (await all()).entries) ok(await aj('PUT', `entries/${id}`, { data, version }));
  assert.deepEqual(await site(), before);
});

test('bad items are refused and nothing changes', async () => {
  const before = await all();
  const school = { name: 'X', type: 'Private', categories: ['IT'] };
  const bad = [
    ['faq', { question: 'Walang sagot' }], ['faq', { ...FAQ, question: 5 }], ['faq', { ...FAQ, answer: 'a'.repeat(5001) }], ['faq', []], ['faq', 'text'], ['faq', null],
    ['school', { ...school, type: 'Fake' }], ['school', { ...school, categories: [] }], ['school', { ...school, categories: ['Fake'] }], ['school', { ...school, requirements: [1] }],
    ['school', { ...school, requirements: 'one' }], ['school', { ...school, requirements: Array(101).fill('x') }], ['school', { ...school, offersScholarship: 'yes' }],
    ['school', { ...school, link: 'javascript:alert(1)' }], ['school', { ...school, link: 'data:text/html,hi' }], ['reviewer', { channel: 'A', about: 'B', url: 'ftp://a.b' }],
    ['member', { name: 'A', role: 'B', email: 'not an email', developer: false }], ['link', { url: 'https://a.example' }], ['nothing', FAQ], ['__proto__', FAQ], [undefined, FAQ],
  ];
  for (const [kind, data] of bad) assert.equal((await aj('POST', 'entries', { kind, data })).status, 400, `${kind} ${JSON.stringify(data)?.slice(0, 80)}`);
  for (const body of ['{', '[]', '5', 'null']) assert.equal((await aj('POST', 'entries', body)).status, 400);
  assert.equal((await aj('POST', 'entries', { kind: 'faq', data: { ...FAQ, more: 'a'.repeat(200_001) } })).status, 413);
  assert.deepEqual(await all(), before);
});

test('extra fields are dropped, and what the form doesn’t show is kept', async () => {
  ok(await aj('POST', 'entries', { kind: 'faq', data: { ...FAQ, hidden: 'x' } }));
  assert.deepEqual((await site()).faq.at(-1), FAQ);
  const [video] = await list('link');
  ok(await aj('PUT', `entries/${video.id}`, { data: { key: 'hacked', url: 'https://bago.example/v' }, version: 1 }));
  assert.deepEqual((await site()).link[0], { key: video.data.key, url: 'https://bago.example/v' });
});

test('add, change and delete reach the site and History, with who did it', async () => {
  const words = { question: 'Ñandú 🎓 "quotes" \'at\' <b>', answer: 'Una.\nIkalawa; DROP TABLE entries; --' };
  ok(await mate('POST', 'entries', { kind: 'faq', data: words }));
  const added = (await list('faq')).at(-1);
  assert.deepEqual(added.data, words);
  ok(await aj('PUT', `entries/${added.id}`, { data: FAQ, version: added.version }));
  assert.deepEqual((await site()).faq.at(-1), FAQ);
  const { change } = ok(await mate('DELETE', `entries/${added.id}`, { version: added.version + 1 }));
  assert.ok(!(await site()).faq.some((one) => one.question === FAQ.question));
  const { changes } = await all();
  assert.equal(changes[0].id, change);
  assert.deepEqual(changes.map(({ action, who, before, after, entry }) => ({ action, who, before, after, entry })), [
    { action: 'deleted', who: MATE, before: FAQ, after: null, entry: added.id },
    { action: 'changed', who: AJ, before: words, after: FAQ, entry: added.id },
    { action: 'added', who: MATE, before: null, after: words, entry: added.id },
  ]);
  assert.ok(Math.abs(Date.now() - Date.parse(changes[0].when)) < 60_000);
});

test('two people editing the same item: the second one is told, and sees the first one’s words', async () => {
  const [one] = await list('faq');
  ok(await aj('PUT', `entries/${one.id}`, { data: FAQ, version: one.version }));
  const late = await mate('PUT', `entries/${one.id}`, { data: { question: 'Huli', answer: 'Na' }, version: one.version });
  assert.equal(late.status, 409);
  assert.deepEqual(late.data.theirs, { ...one, data: FAQ, version: 2 });
  assert.equal((await mate('DELETE', `entries/${one.id}`, { version: one.version })).status, 409);
  ok(await aj('DELETE', `entries/${one.id}`, { version: 2 }));
  const gone = await mate('PUT', `entries/${one.id}`, { data: FAQ, version: 2 });
  assert.deepEqual([gone.status, gone.data.theirs], [409, null]);
  assert.equal((await all()).changes.length, 2);
});

test('twelve saves at the very same moment: one wins, and History has one line', async () => {
  const [one] = await list('faq');
  const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? aj : mate)('PUT', `entries/${one.id}`, { data: { question: `Q${i}`, answer: 'A' }, version: 1 })));
  assert.equal(answers.filter((one) => one.status === 200).length, 1);
  assert.equal(answers.filter((one) => one.status === 409).length, 11);
  const { changes } = await all();
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].after, (await list('faq'))[0].data);
});

test('arranging: the site follows, new items are not lost, and undo puts the order back', async () => {
  const before = (await site()).step;
  const ids = (await list('step')).map((entry) => entry.id);
  ok(await mate('POST', 'entries', { kind: 'step', data: { text: 'Kakadagdag lang' } }));
  ok(await aj('PUT', 'order', { kind: 'step', ids: [...ids].reverse() }));
  assert.deepEqual((await site()).step, [...before].reverse().concat({ text: 'Kakadagdag lang' }));
  assert.equal((await site()).faq.length, 7);
  const [{ id, action }] = (await all()).changes;
  assert.equal(action, 'reordered');
  ok(await aj('POST', `changes/${id}/undo`, {}));
  assert.deepEqual((await site()).step, [...before, { text: 'Kakadagdag lang' }]);
  const school = (await list('school'))[0].id;
  ok(await aj('PUT', 'order', { kind: 'step', ids: [school, 999999, ...ids] }));
  assert.equal((await site()).school.length, 53);
  for (const wrong of [[], [ids[0], ids[0]], ['1'], [1.5], 'x', undefined]) assert.equal((await aj('PUT', 'order', { kind: 'step', ids: wrong })).status, 400);
  assert.equal((await aj('PUT', 'order', { kind: 'link', ids: [1] })).status, 400);
});

test('undo works for every kind of change, and undo can be undone', async () => {
  const before = await site();
  const [first, second] = await list('faq');
  const newest = async () => (await all()).changes[0].id;
  const undo = async (id) => ok(await aj('POST', `changes/${id}/undo`, {}));

  ok(await aj('PUT', `entries/${first.id}`, { data: FAQ, version: 1 }));
  const changed = await newest();
  await undo(changed); assert.deepEqual(await site(), before);
  await undo(await newest()); assert.deepEqual((await site()).faq[0], FAQ);
  await undo(await newest()); assert.deepEqual(await site(), before);

  const { change } = ok(await aj('DELETE', `entries/${second.id}`, { version: 1 }));
  await undo(change); assert.deepEqual(await site(), before, 'back in its old place');
  assert.equal((await list('faq'))[1].id, second.id);
  assert.equal((await mate('PUT', `entries/${second.id}`, { data: FAQ, version: 1 })).status, 409, 'a form opened before the delete');
  await undo(await newest()); assert.equal((await site()).faq.length, before.faq.length - 1);
  await undo(change); await undo(change); assert.deepEqual(await site(), before, 'undoing twice makes no copy');

  ok(await aj('POST', 'entries', { kind: 'faq', data: FAQ }));
  const added = await newest();
  await undo(added); assert.deepEqual(await site(), before);
  const lines = (await all()).changes.length;
  await undo(added); assert.equal((await all()).changes.length, lines, 'already gone: nothing to do');
  assert.equal((await aj('POST', 'changes/999999/undo', {})).status, 404);
});

test('links can be changed but not added or deleted, and strange addresses are not found', async () => {
  const [video] = await list('link');
  assert.equal((await aj('DELETE', `entries/${video.id}`, { version: 1 })).status, 400);
  assert.equal((await list('link')).length, 3);
  for (const [method, path] of [['PUT', 'entries/abc'], ['PUT', 'entries/-1'], ['POST', 'changes/1/undo/more'], ['POST', 'changes/1/redo'], ['PATCH', 'entries/1'], ['GET', 'entries']])
    assert.equal((await aj(method, path, method === 'GET' ? undefined : { version: 1, data: {} })).status, 404, `${method} ${path}`);
});

test('the laptop copy keeps what was saved after it is closed and opened again', async () => {
  const keepIn = mkdtempSync(join(tmpdir(), 'iskolar-'));
  try {
    const first = await startServer({ emails: EMAILS, keepIn });
    ok(await send(tokens[AJ], 'POST', 'entries', { kind: 'faq', data: FAQ }, { to: first }));
    await first.stop();
    const second = await startServer({ emails: EMAILS, keepIn });
    const { entries, changes } = ok(await send(tokens[AJ], 'GET', 'all', undefined, { to: second }));
    await second.stop();
    assert.deepEqual([entries.map((entry) => entry.data), changes.length], [[FAQ], 1]);
  } finally { rmSync(keepIn, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
