// What the page asks for, and what it gets back. server.ts answers it from the database.
import type { Item, Kind } from './fields';

export interface Entry { id: number; kind: Kind; data: Item; version: number }
export interface Change {
  id: number; kind: Kind; entry: number | null; action: 'added' | 'changed' | 'deleted' | 'reordered';
  who: string; when: string; before: Item | null; after: Item | null;
}
export interface Store {
  load(): Promise<{ me: string; entries: Entry[]; changes: Change[] }>;
  add(kind: Kind, data: Item): Promise<void>;
  /** version is the one the form opened with. If someone saved after that, this fails with a Clash. */
  change(id: number, data: Item, version: number): Promise<void>;
  /** Gives back the number of this change in History, so it can be undone. */
  remove(id: number, version: number): Promise<number>;
  reorder(kind: Kind, ids: number[]): Promise<void>;
  undo(change: number): Promise<void>;
}
export class Clash extends Error { constructor(public theirs: Entry | null) { super('Someone else changed this while you were editing.'); } }
/** The server said no, and said why. */
export class Refused extends Error {}
export class SignedOut extends Error { constructor() { super('Please sign in again.'); } }
