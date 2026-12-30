import { accept } from '../admin/check';
import { LISTS, type Item, type ListSettings } from '../admin/fields';
import { whoIsAdmin } from './access';
import { HttpError, json, readBody, type Env } from './shared';

/** How many changes History shows, newest first. Older ones stay in the database. */
const HISTORY = 300;

interface Row { id: number; kind: string; data: string; version: number }
interface ChangeRow { id: number; kind: string; entry: number | null; action: string; who: string; at: string; before: string | null; after: string | null; places: string | null }

export async function adminApi(request: Request, env: Env, url: URL): Promise<Response> {
  const who = await whoIsAdmin(request, env);
  if (!who) throw new HttpError(403, 'Please sign in again.');
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new HttpError(403, 'That change came from another website.');

  const [what, id, extra, ...rest] = url.pathname.split('/').slice(3);
  const address = `${request.method} ${what}${id === undefined ? '' : '/:id'}${extra === undefined ? '' : `/${extra}`}${rest.length ? '/more' : ''}`;
  const save = new Saver(env.DB, who);
  switch (address) {
    case 'GET all': return json(await all(env, who));
    case 'POST entries': return json(await save.add(await readBody(request)), 201);
    case 'PUT entries/:id': return json(await save.change(number(id), await readBody(request)));
    case 'DELETE entries/:id': return json(await save.remove(number(id), await readBody(request)));
    case 'PUT order': return json(await save.reorder(await readBody(request)));
    case 'POST changes/:id/undo': return json(await save.undo(number(id)));
    default: throw new HttpError(404, 'Not found.');
  }
}

async function all({ DB }: Env, me: string) {
  const [entries, changes] = await DB.batch([
    DB.prepare('SELECT id, kind, data, version FROM entries ORDER BY kind, position, id'),
    DB.prepare('SELECT id, kind, entry, action, who, at, before, after FROM changes ORDER BY id DESC LIMIT ?').bind(HISTORY),
  ]);
  return {
    me,
    entries: (entries.results as Row[]).map((row) => ({ ...row, data: JSON.parse(row.data) })),
    changes: (changes.results as ChangeRow[]).map(({ at, before, after, ...row }) => ({ ...row, when: at, before: before && JSON.parse(before), after: after && JSON.parse(after) })),
  };
}

function number(text: string): number {
  if (!/^\d{1,15}$/.test(text)) throw new HttpError(404, 'That is not here.');
  return Number(text);
}
function listFor(kind: unknown): ListSettings {
  const list = LISTS.find((one) => one.kind === kind);
  if (!list) throw new HttpError(400, 'There is no list like that.');
  return list;
}
function checked(list: ListSettings, saved: Item, sent: unknown): string {
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) throw new HttpError(400, 'There is nothing to save.');
  const item = accept(list, saved, sent as Item);
  if (typeof item === 'string') throw new HttpError(400, item);
  return JSON.stringify(item);
}

/**
 * Every change to the lists. A save and its line in History go in one batch: both happen, or neither does.
 * "changes() = 1" writes the History line only if the save right before it really changed a row.
 */
class Saver {
  private now = new Date().toISOString();
  constructor(private db: D1Database, private who: string) {}

  async add({ kind, data }: Record<string, unknown>) {
    const list = listFor(kind);
    if (list.fixed) throw new HttpError(400, `${list.name} can't be added to.`);
    const item = checked(list, {}, data);
    await this.db.batch([
      this.db.prepare('INSERT INTO entries (kind, position, data, updated_at) SELECT ?1, COALESCE(MAX(position), 0) + 1, ?2, ?3 FROM entries WHERE kind = ?1').bind(list.kind, item, this.now),
      this.db.prepare("INSERT INTO changes (kind, entry, action, who, at, after) VALUES (?, last_insert_rowid(), 'added', ?, ?, ?)").bind(list.kind, this.who, this.now, item),
    ]);
    return { saved: true };
  }

  async change(id: number, { data, version }: Record<string, unknown>) {
    const old = await this.find(id, version);
    await this.write(old, checked(listFor(old.kind), JSON.parse(old.data), data));
    return { saved: true };
  }

  async remove(id: number, { version }: Record<string, unknown>) {
    const old = await this.find(id, version);
    const list = listFor(old.kind);
    if (list.fixed) throw new HttpError(400, `${list.name} can't be deleted.`);
    return { change: await this.erase(old) };
  }

  async reorder({ kind, ids }: Record<string, unknown>) {
    const list = listFor(kind);
    if (list.fixed) throw new HttpError(400, `${list.name} can't be arranged.`);
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) throw new HttpError(400, 'That order is not right.');
    await this.arrange(list.kind, ids);
    return { saved: true };
  }

  async undo(id: number) {
    const old = await this.db.prepare('SELECT * FROM changes WHERE id = ?').bind(id).first<ChangeRow>();
    if (!old) throw new HttpError(404, 'That change is not here.');
    if (old.action === 'reordered') { await this.arrange(old.kind, JSON.parse(old.places!)); return { saved: true }; }
    const row = await this.db.prepare('SELECT id, kind, data, version FROM entries WHERE id = ?').bind(old.entry).first<Row>();
    if (old.before === null) { if (row) await this.erase(row); }
    else if (row) await this.write(row, old.before);
    else await this.restore(old);
    return { saved: true };
  }

  /** The item, if it is still the version the person was looking at. */
  private async find(id: number, version: unknown): Promise<Row> {
    const row = await this.db.prepare('SELECT id, kind, data, version FROM entries WHERE id = ?').bind(id).first<Row>();
    if (!row || row.version !== version) this.clash(row);
    return row!;
  }
  private clash(row: Row | null): never {
    throw new HttpError(409, 'Someone else changed this while you were editing.', { theirs: row && { ...row, data: JSON.parse(row.data) } });
  }
  /** Someone saved between our reading and our writing. Shows what they saved. */
  private async lost(id: number): Promise<never> {
    return this.clash(await this.db.prepare('SELECT id, kind, data, version FROM entries WHERE id = ?').bind(id).first<Row>());
  }

  private async write(old: Row, item: string) {
    const [saved] = await this.db.batch([
      this.db.prepare('UPDATE entries SET data = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?').bind(item, this.now, old.id, old.version),
      this.db.prepare("INSERT INTO changes (kind, entry, action, who, at, before, after) SELECT ?, ?, 'changed', ?, ?, ?, ? WHERE changes() = 1").bind(old.kind, old.id, this.who, this.now, old.data, item),
    ]);
    if (!saved.meta.changes) await this.lost(old.id);
  }

  private async erase(old: Row): Promise<number> {
    const places = JSON.stringify(await this.places(old.kind));
    const [gone, line] = await this.db.batch<{ id: number }>([
      this.db.prepare('DELETE FROM entries WHERE id = ? AND version = ?').bind(old.id, old.version),
      this.db.prepare("INSERT INTO changes (kind, entry, action, who, at, before, places) SELECT ?, ?, 'deleted', ?, ?, ?, ? WHERE changes() = 1 RETURNING id").bind(old.kind, old.id, this.who, this.now, old.data, places),
    ]);
    if (!gone.meta.changes) await this.lost(old.id);
    return line.results[0].id;
  }

  /** Brings a deleted item back with its old number, in its old place. A new version keeps old forms from overwriting it. */
  private async restore(old: ChangeRow) {
    const wanted = old.places ? JSON.parse(old.places) as number[] : [];
    await this.db.batch([
      this.db.prepare('INSERT INTO entries (id, kind, position, data, updated_at, version) VALUES (?, ?, 1000000, ?, ?, ?)').bind(old.entry, old.kind, old.before, this.now, Date.now()),
      this.db.prepare("INSERT INTO changes (kind, entry, action, who, at, after) VALUES (?, ?, 'added', ?, ?, ?)").bind(old.kind, old.entry, this.who, this.now, old.before),
      this.order(old.kind, wanted),
    ]);
  }

  private async places(kind: string): Promise<number[]> {
    const { results } = await this.db.prepare('SELECT id FROM entries WHERE kind = ? ORDER BY position, id').bind(kind).all<{ id: number }>();
    return results.map((row) => row.id);
  }
  private async arrange(kind: string, ids: number[]) {
    const before = JSON.stringify(await this.places(kind));
    await this.db.batch([
      this.order(kind, ids),
      this.db.prepare("INSERT INTO changes (kind, action, who, at, places) VALUES (?, 'reordered', ?, ?, ?)").bind(kind, this.who, this.now, before),
    ]);
  }
  /** Numbers a list 1, 2, 3 in this order. Items not named, like one a groupmate just added, go after them. */
  private order(kind: string, ids: number[]) {
    return this.db.prepare(`WITH wanted AS (SELECT value AS id, key AS place FROM json_each(?1)),
      numbered AS (SELECT e.id, ROW_NUMBER() OVER (ORDER BY w.place IS NULL, w.place, e.position, e.id) AS place FROM entries e LEFT JOIN wanted w ON w.id = e.id WHERE e.kind = ?2)
      UPDATE entries SET position = (SELECT place FROM numbered WHERE numbered.id = entries.id) WHERE kind = ?2`).bind(JSON.stringify(ids), kind);
  }
}
