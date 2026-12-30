// Talks to the real database, through the server in worker/admin.ts.
import { Clash, Refused, SignedOut, type Store } from './store';

async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
  // When a sign-in ends, Cloudflare sends the request to its sign-in page. "manual" stops there, so it can be noticed.
  const response = await fetch(`/api/admin/${path}`, {
    method, redirect: 'manual', cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) throw new SignedOut();
  const answer = await response.json();
  if (response.status === 409) throw new Clash(answer.theirs);
  if (!response.ok) throw new Refused(answer.error);
  return answer;
}

export const store: Store = {
  load: () => ask('GET', 'all'),
  add: (kind, data) => ask('POST', 'entries', { kind, data }),
  change: (id, data, version) => ask('PUT', `entries/${id}`, { data, version }),
  remove: async (id, version) => (await ask<{ change: number }>('DELETE', `entries/${id}`, { version })).change,
  reorder: (kind, ids) => ask('PUT', 'order', { kind, ids }),
  undo: (change) => ask<void>('POST', `changes/${change}/undo`, {}).catch((error) => {
    // There is no form to compare here, so a clash is only a message.
    throw error instanceof Clash ? new Refused('Someone changed this at the same moment. Try again.') : error;
  }),
};
