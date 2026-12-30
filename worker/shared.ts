export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  // Typed by AJ in the Cloudflare dashboard, never kept in this repo:
  TEAM_DOMAIN?: string;
  POLICY_AUD?: string;
  /** Everyone who can use the admin page, separated by commas. */
  ADMIN_EMAILS?: string;
}

/** An error whose message is safe to show to the person using the site. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public more: object = {}) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** Reads a JSON body. Asking for the JSON type also stops other websites from posting here through a visitor. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('Content-Type')?.includes('application/json')) throw new HttpError(415, 'Send this as JSON.');
  const text = await request.text();
  if (text.length > 200_000) throw new HttpError(413, 'That is too long to save.');
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new HttpError(400, 'That request could not be read.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'That request could not be read.');
  return body as Record<string, unknown>;
}
