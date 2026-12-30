// Runs the real server on Cloudflare's own local engine. Used by the tests and by laptop.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export const root = join(import.meta.dirname, '..');
const TEAM = 'https://laptop.cloudflareaccess.com';
const { subtle } = crypto;

/** Miniflare comes with wrangler, which npx keeps in its own folder. */
function findMiniflare() {
  const cache = join(process.env.LOCALAPPDATA ?? '', 'npm-cache', '_npx');
  for (const folder of existsSync(cache) ? readdirSync(cache) : []) {
    const pkg = join(cache, folder, 'node_modules', 'miniflare', 'package.json');
    if (existsSync(pkg)) return createRequire(pkg).resolve('miniflare');
  }
  throw new Error('Run "npx wrangler --version" once, then try again.');
}
const loaded = await import(pathToFileURL(findMiniflare()).href);
const from = (name) => loaded[name] ?? loaded.default?.[name];

// A pretend Cloudflare sign-in. The server checks these badges exactly as it checks the real ones.
const makeKeys = () => subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const keys = await makeKeys();
const certs = { keys: [{ ...(await subtle.exportKey('jwk', keys.publicKey)), kid: 'laptop' }] };
const pack = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
export async function badge(email, { head = {}, body = {}, signWith = keys.privateKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${pack({ alg: 'RS256', kid: 'laptop', ...head })}.${pack({ email, iss: TEAM, aud: ['iskolar'], iat: now, exp: now + 3600, ...body })}`;
  return `${text}.${Buffer.from(await subtle.sign('RSASSA-PKCS1-v1_5', signWith, new TextEncoder().encode(text))).toString('base64url')}`;
}
export { makeKeys };

let code;
const bundle = () => (code ??= build({ entryPoints: [join(root, 'worker/index.ts')], bundle: true, format: 'esm', target: 'es2022', write: false, logLevel: 'error' }).then((made) => made.outputFiles[0].text));
const statements = (file) => readFileSync(join(root, file), 'utf8').replace(/^\s*--.*$/gm, '').split(/;\s*$/m).map((one) => one.trim()).filter(Boolean);

/** keepIn: a folder that keeps the database between runs. Without it, the database is empty and in memory only. */
export async function startServer({ emails = '', vars = {}, keepIn, certsAnswer = () => from('Response').json(certs) } = {}) {
  const options = {
    modules: true, script: await bundle(), compatibilityDate: '2026-10-06', d1Databases: { DB: 'iskolar' },
    ...(keepIn ? { resourcePersistencePath: keepIn } : {}),
    bindings: { TEAM_DOMAIN: TEAM, POLICY_AUD: 'iskolar', ADMIN_EMAILS: emails, ...vars },
    // Every call the server makes to another site ends here, so nothing reaches the internet.
    outboundService: (request) => (request.url === `${TEAM}/cdn-cgi/access/certs` ? certsAnswer() : new (from('Response'))('no', { status: 404 })),
  };
  const translate = from('convertV4MiniflareOptions');
  const mf = new (from('Miniflare'))(translate ? translate(options) : options);
  const db = await mf.getD1Database('DB');
  if (!(await db.prepare("SELECT name FROM sqlite_master WHERE name = 'entries'").first())) {
    for (const file of readdirSync(join(root, 'migrations')).sort()) for (const one of statements(`migrations/${file}`)) await db.prepare(one).run();
  }
  return {
    db,
    fetch: (address, init) => mf.dispatchFetch(address, { redirect: 'manual', ...init }),
    /** Empties the database and fills it with content.json. */
    async fill() {
      const content = JSON.parse(readFileSync(join(root, 'content.json'), 'utf8'));
      const add = db.prepare('INSERT INTO entries (kind, position, data, updated_at) VALUES (?, ?, ?, ?)');
      await db.batch([db.prepare('DELETE FROM changes'), db.prepare('DELETE FROM entries'),
        ...Object.entries(content).flatMap(([kind, items]) => items.map((item, i) => add.bind(kind, i + 1, JSON.stringify(item), new Date().toISOString())))]);
    },
    stop: () => mf.dispose(),
  };
}
