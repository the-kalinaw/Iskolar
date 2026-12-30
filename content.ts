// The lists on the site. They come from the database, through /api/content.
// If it can't be reached, the site shows the copy saved in content.json.
import saved from './content.json';
import { KINDS, type Content } from './kinds';

/** How long to wait for the database before showing the saved copy, in milliseconds. */
const PATIENCE = 4000;

export let content = saved as Content;

export async function loadContent() {
  try {
    const response = await fetch('/api/content', { signal: AbortSignal.timeout(PATIENCE) });
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    const fresh = await response.json();
    if (!KINDS.every((kind) => Array.isArray(fresh[kind]))) throw new Error('A list is missing.');
    // An empty database is one that was never filled, so the saved copy is better.
    if (KINDS.every((kind) => fresh[kind].length === 0)) throw new Error('The database is empty.');
    content = fresh;
  } catch (error) {
    console.warn('Showing the saved copy.', error);
  }
}

export const linkTo = (key: string) => content.link.find((link) => link.key === key)?.url;
export const tipsFor = (group: string) => content.tip.filter((tip) => tip.group === group).map((tip) => tip.text);
