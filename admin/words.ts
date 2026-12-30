// What the admin page and the site beside it say to each other.
import type { Content } from '../kinds';
import type { UserProfile, ViewState } from '../types';

/** Everything the site needs to draw one scene. */
export interface Scene {
  view: ViewState;
  profile: Partial<UserProfile>;
  /** The school or scholarship whose pop-up is open. */
  detail: { kind: 'university' | 'scholarship'; data: unknown } | null;
  content: Content;
  /** The text being edited, which gets a ring around it, or a link's address. */
  mark: string;
  /** The question to open on the dashboard. */
  open: string;
}
export type FromSite =
  | { iskolar: 'ready' }
  | { iskolar: 'drawn'; found: boolean }
  /** texts: the words that were clicked, then the words of each box around them. */
  | { iskolar: 'clicked'; texts: string[]; href: string; menu: string; close: boolean };

/** Capitals and extra spaces don't matter when matching what the site shows with what was typed. */
export const plain = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
