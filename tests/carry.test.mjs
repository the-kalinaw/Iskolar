// A visitor's saved profile must arrive whole at the new address, and a made-up link must not bring anything else.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';

const root = join(import.meta.dirname, '..');
const out = await build({ entryPoints: [join(root, 'carry.ts')], bundle: true, format: 'esm', write: false });
const { importCarry } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`);
const store = (start = {}) => { const data = { ...start }; return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } }; };

/** Runs the real page from moved/ the way the old address will. */
function leave(saved) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(join(root, 'moved/index.html'), 'utf8'))[1];
  const old = store(saved);
  const went = [];
  vm.runInNewContext(script, { localStorage: old, location: { replace: (to) => went.push(to) }, TextEncoder, btoa, String });
  return { old: old.data, url: new URL(went[0]) };
}
const arrive = (url, start) => { const s = store(start); importCarry(url.hash, s); return s.data; };
const link = (value) => new URL(`https://x.test/#carry=${Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')}`);
const PROFILE = { name: 'Niño 🌻 "AJ"', preferredCourses: ['Medical', 'IT'], location: 'Laguna', examReady: 'No', gradesIndicator: '90-94' };

test('the whole profile arrives, stays saved at the old address, and is handed over once', () => {
  const { old, url } = leave({ iskolar_profile: JSON.stringify(PROFILE) });
  assert.equal(url.origin, 'https://iskolar.andreijeffersonarre.workers.dev');
  assert.deepEqual(JSON.parse(arrive(url).iskolar_profile), PROFILE);
  assert.equal(old.iskolar_profile, JSON.stringify(PROFILE));
  assert.equal(leave(old).url.hash, '');
  assert.equal(leave({}).url.hash, '');
});

test('a profile already on the new site wins', () => {
  assert.equal(arrive(link(PROFILE), { iskolar_profile: 'mine' }).iskolar_profile, 'mine');
});

test('unknown fields, wrong answers, broken data and very long links bring nothing more', () => {
  const got = JSON.parse(arrive(link({ preferredCourses: ['IT', '<b>', 5], name: 7, location: 'Mars', examReady: true, admin: 'yes', __proto__: { a: 1 } })).iskolar_profile);
  assert.deepEqual(got, { preferredCourses: ['IT'] });
  assert.deepEqual(JSON.parse(arrive(link({ preferredCourses: 'IT' })).iskolar_profile), { preferredCourses: [] });
  for (const bad of ['not json', 'null', '[]', '5', { ...PROFILE, pad: 'x'.repeat(20_000) }]) assert.deepEqual(arrive(link(bad)), {});
  assert.deepEqual(arrive(new URL('https://x.test/#carry=%%%')), {});
  assert.deepEqual(arrive(new URL('https://x.test/#about')), {});
});
