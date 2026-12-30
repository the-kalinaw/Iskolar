import { why } from './log';
import type { Env } from './shared';

type Keys = Map<string, CryptoKey>;
const keySets = new Map<string, Promise<Keys>>();

/** The public keys Cloudflare signs badges with. They change every few weeks, so an unknown key means: ask again. */
async function fetchKeys(team: string): Promise<Keys> {
  const response = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`The sign-in keys answered ${response.status}.`);
  const { keys } = await response.json<{ keys: (JsonWebKey & { kid: string })[] }>();
  return new Map(await Promise.all(keys.map(async (key) =>
    [key.kid, await crypto.subtle.importKey('jwk', key, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])] as const)));
}
async function keyFor(team: string, id: string): Promise<CryptoKey | undefined> {
  const known = await keySets.get(team)?.catch(() => undefined);
  if (known?.has(id)) return known.get(id);
  const fresh = fetchKeys(team);
  keySets.set(team, fresh);
  return (await fresh).get(id);
}

const bytes = (part: string) => Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));
const read = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part))) as Record<string, unknown>;

/** Checks a badge's signature, who made it, what it is for and when it ends. Gives back the email on it. */
async function emailOn(badge: string, team: string, audience: string): Promise<string> {
  const parts = badge.split('.');
  if (parts.length !== 3) throw new Error('Not a badge.');
  const { alg, kid } = read(parts[0]);
  if (alg !== 'RS256' || typeof kid !== 'string') throw new Error('Signed the wrong way.');
  const key = await keyFor(team, kid);
  if (!key) throw new Error('Signed with an unknown key.');
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), signed))) throw new Error('The signature is wrong.');
  const { iss, aud, exp, nbf, email } = read(parts[1]);
  const now = Date.now() / 1000;
  if (iss !== team) throw new Error('From another team.');
  if (![aud].flat().includes(audience)) throw new Error('For another app.');
  if (typeof exp !== 'number' || exp <= now) throw new Error('Expired.');
  if (typeof nbf === 'number' && nbf > now + 60) throw new Error('Not valid yet.');
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** Cloudflare Access already guards the admin addresses. This checks its badge again, so a wrong setting can't open them. */
export async function whoIsAdmin(request: Request, env: Env): Promise<string | null> {
  const badge = request.headers.get('Cf-Access-Jwt-Assertion');
  const audience = env.POLICY_AUD?.trim();
  const host = env.TEAM_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const allowed = (env.ADMIN_EMAILS ?? '').toLowerCase().split(',').map((email) => email.trim()).filter(Boolean);
  if (!badge || !audience || !host || !allowed.length) return null;
  try {
    const email = await emailOn(badge, `https://${host}`, audience);
    return allowed.includes(email) ? email : null;
  } catch (error) {
    console.warn('Sign-in refused:', why(error));
    return null;
  }
}
