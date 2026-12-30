// Brings over the profile a visitor's browser saved at the old address, so nobody answers the questions again.
// The old page (moved/index.html) puts it after the "#" of the link, which browsers never send to a server.
// Anyone can write such a link, so nothing here is trusted: only the known answers get through.
import { COURSE_CATEGORIES, ONBOARDING_QUESTIONS } from './constants';

const KEY = 'iskolar_profile';
const MARK = '#carry=';
const LIMIT = 20_000;
const LONGEST_NAME = 200;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function importCarry(hash: string, store: Store): void {
  if (!hash.startsWith(MARK) || hash.length > LIMIT || store.getItem(KEY)) return;
  try {
    const bytes = Uint8Array.from(atob(hash.slice(MARK.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const saved = JSON.parse(new TextDecoder().decode(bytes));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;

    const profile: Record<string, unknown> = {
      preferredCourses: Array.isArray(saved.preferredCourses) ? COURSE_CATEGORIES.filter((course) => saved.preferredCourses.includes(course)) : [],
    };
    if (typeof saved.name === 'string' && saved.name.length <= LONGEST_NAME) profile.name = saved.name;
    for (const { field, options } of ONBOARDING_QUESTIONS) {
      if (field !== 'preferredCourses' && (options as string[]).includes(saved[field])) profile[field] = saved[field];
    }
    store.setItem(KEY, JSON.stringify(profile));
  } catch {
    // A broken link brings nothing, and the site opens as usual.
  }
}
