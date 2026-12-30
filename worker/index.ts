import { KINDS } from '../kinds';
import { adminApi } from './admin';
import { why } from './log';
import { HttpError, json, type Env } from './shared';

/** Every list, in order, the way the pages read them. */
async function content(env: Env) {
  const lists: Record<string, unknown[]> = Object.fromEntries(KINDS.map((kind) => [kind, []]));
  const { results } = await env.DB.prepare('SELECT kind, data FROM entries ORDER BY kind, position, id').all<{ kind: string; data: string }>();
  for (const row of results) lists[row.kind]?.push(JSON.parse(row.data));
  return lists;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (request.method === 'GET' && url.pathname === '/api/content') return json(await content(env));
      if (url.pathname.startsWith('/api/admin/')) return await adminApi(request, env, url);
      return json({ error: 'Not found.' }, 404);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, ...error.more }, error.status);
      console.error(why(error));
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
