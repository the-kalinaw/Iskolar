// WHAT THE ADMIN PAGE SHOWS. Change the words, hints and choices here; the page builds itself from this file.
// - To reorder the menu: move a whole block up or down.
// - To change a label or hint: edit the words between the quotes.
// - "key" is the name the website reads. Don't change a key without changing the website too.
import { COURSE_CATEGORIES } from '../constants';
import type { Content } from '../kinds';
import type { UserProfile, ViewState } from '../types';

export type Kind = keyof Content;
export type Item = Record<string, unknown>;
export interface Field {
  key: string;
  label: string;
  /** text: one line. long: a paragraph. list: several lines, one row each. link: a web address.
   *  email: an email address. choice: pick one. choices: pick any. yes: a checkbox. */
  type: 'text' | 'long' | 'list' | 'link' | 'email' | 'choice' | 'choices' | 'yes';
  hint?: string;
  required?: boolean;
  /** true: an empty list is saved as an empty list, because the site breaks without it. */
  keep?: boolean;
  /** The words the site shows for this, when they differ from what is typed. */
  seen?: (item: Item) => string;
  options?: { value: string | boolean; label: string }[];
}
export interface ListSettings {
  kind: Kind;
  /** The name in the menu, and one of its items ("Add a school"). */
  name: string;
  one: string;
  /** Where visitors see it. */
  where: string;
  fields: Field[];
  /** What each row shows: the bold line, and the small line under it. */
  title: (item: Item) => string;
  under?: (item: Item) => string;
  /** Headings inside the list. Order is kept inside each heading, the same way the site shows them. */
  groups?: { name: string; has: (item: Item) => boolean }[];
  /** The page of the site to show beside the form, for which student, and with which pop-up open. */
  view: ViewState | ((item: Item) => ViewState);
  student?: (item: Item) => Partial<UserProfile>;
  popup?: 'university' | 'scholarship';
  /** true: the site sorts this list by itself, so there is no Arrange. */
  sorted?: boolean;
  /** true: items can be changed, but not added, deleted or reordered. */
  fixed?: boolean;
}

const same = (...values: string[]) => values.map((value) => ({ value, label: value }));
const text = (value: unknown) => String(value ?? '');
const count = (value: unknown, word: string) => { const n = Array.isArray(value) ? value.length : 0; return `${n} ${word}${n === 1 ? '' : 's'}`; };

const TIP_GROUPS = [
  { value: 'default', label: 'Everyone' },
  { value: 'high_achiever', label: 'Grades 90 and up' },
  { value: 'low_grade', label: 'Grades below 80' },
  { value: 'exam_not_ready', label: 'Not ready for exams' },
];
/** The student who sees each kind of tip. */
const TIP_STUDENTS: Record<string, Partial<UserProfile>> = {
  high_achiever: { gradesIndicator: '95-100' },
  low_grade: { gradesIndicator: 'Below 80' },
  exam_not_ready: { examReady: false },
};
const LINK_NAMES: Record<string, string> = {
  welcome_video: 'Welcome video',
  reviewers_folder: 'Reviewers folder in Google Drive',
  kolehiyo_updates: 'Kolehiyo Updates on Facebook',
};

export const LISTS: ListSettings[] = [
  {
    kind: 'school', name: 'Schools', one: 'school', where: 'Schools page', view: 'universities', popup: 'university',
    title: (s) => text(s.name), under: (s) => text(s.address) || 'No address yet',
    groups: [{ name: 'Private schools', has: (s) => s.type === 'Private' }, { name: 'State and government', has: (s) => s.type !== 'Private' }],
    fields: [
      { key: 'name', label: 'School name', type: 'text', required: true },
      { key: 'type', label: 'Type', type: 'choice', required: true, options: same('Private', 'State', 'Government'), seen: (s) => `${text(s.type)} School` },
      { key: 'address', label: 'Address', type: 'text', hint: 'City and province are enough.' },
      { key: 'categories', label: 'Courses', type: 'choices', required: true, options: same(...COURSE_CATEGORIES), hint: 'Students filter schools by these.' },
      { key: 'link', label: 'Website', type: 'link' },
      { key: 'applicationFee', label: 'Application fee', type: 'text' },
      { key: 'offersScholarship', label: 'Offers a scholarship', type: 'yes', seen: (s) => (s.offersScholarship ? 'Scholarship Available' : '') },
      { key: 'requirements', label: 'Requirements', type: 'list' },
    ],
  },
  {
    kind: 'scholarship', name: 'Scholarships', one: 'scholarship', where: 'Scholarships page', view: 'scholarships', popup: 'scholarship',
    title: (s) => text(s.title), under: (s) => `For ${s.level === 'Both' ? 'SHS/JHS and College' : text(s.level)}`,
    groups: [{ name: 'Government grants', has: (s) => s.provider === 'Government' }, { name: 'Private scholarships', has: (s) => s.provider === 'Private' }],
    fields: [
      { key: 'title', label: 'Scholarship name', type: 'text', required: true },
      { key: 'provider', label: 'Given by', type: 'choice', required: true, options: same('Government', 'Private'), seen: (s) => `${text(s.provider)} Funded` },
      { key: 'level', label: 'For students in', type: 'choice', required: true, options: same('SHS/JHS', 'College', 'Both') },
      { key: 'link', label: 'Website', type: 'link' },
      { key: 'tags', label: 'Tags', type: 'list', keep: true, hint: 'Short words students can search, like STEM or Merit.' },
      { key: 'eligibility', label: 'Who can apply', type: 'list', hint: 'Saved, but the site does not show this yet.' },
      { key: 'requirements', label: 'Requirements', type: 'list' },
      { key: 'benefits', label: 'Benefits', type: 'list' },
      { key: 'steps', label: 'How to apply', type: 'list', hint: 'If this is empty, the site shows the first five Process steps.' },
    ],
  },
  {
    kind: 'reviewer', name: 'Reviewers', one: 'channel', where: 'Reviewers page', view: 'reviewers',
    title: (r) => text(r.channel), under: (r) => text(r.about),
    fields: [
      { key: 'channel', label: 'Channel name', type: 'text', required: true },
      { key: 'url', label: 'Link', type: 'link', required: true },
      { key: 'about', label: 'About', type: 'long', required: true },
    ],
  },
  {
    kind: 'term', name: 'Dictionary', one: 'word', where: 'Dictionary page', view: 'dictionary', sorted: true,
    title: (t) => text(t.term), under: (t) => text(t.definition),
    fields: [
      { key: 'term', label: 'Word', type: 'text', required: true, hint: 'The site also explains this word wherever it appears in requirements and steps.' },
      { key: 'definition', label: 'Meaning', type: 'long', required: true },
    ],
  },
  {
    kind: 'tip', name: 'Dashboard tips', one: 'tip', where: 'Dashboard', view: 'home', student: (t) => TIP_STUDENTS[text(t.group)] ?? {},
    title: (t) => text(t.text),
    groups: TIP_GROUPS.map((group) => ({ name: group.label, has: (t) => t.group === group.value })),
    fields: [
      { key: 'text', label: 'Tip', type: 'long', required: true },
      { key: 'group', label: 'Who sees it', type: 'choice', seen: (t) => text(t.text), required: true, options: TIP_GROUPS, hint: 'Each student sees five tips at most. Tips for their grades or exams come before the tips for everyone.' },
    ],
  },
  {
    kind: 'faq', name: 'Questions', one: 'question', where: 'Dashboard', view: 'home',
    title: (q) => text(q.question), under: (q) => text(q.answer),
    fields: [
      { key: 'question', label: 'Question', type: 'long', required: true },
      { key: 'answer', label: 'Answer', type: 'long', required: true },
    ],
  },
  {
    kind: 'qualification', name: 'Qualifications', one: 'qualification', where: 'Process page', view: 'process',
    title: (q) => text(q.text), fields: [{ key: 'text', label: 'Qualification', type: 'long', required: true }],
  },
  {
    kind: 'guide', name: 'Document guides', one: 'guide', where: 'Process page', view: 'process',
    title: (g) => text(g.title), under: (g) => count(g.steps, 'step'),
    fields: [
      { key: 'title', label: 'Document', type: 'text', required: true },
      { key: 'steps', label: 'How to get it', type: 'list', required: true },
    ],
  },
  {
    kind: 'step', name: 'Application steps', one: 'step', where: 'Process page', view: 'process',
    title: (s) => text(s.text),
    fields: [{ key: 'text', label: 'Step', type: 'long', required: true, hint: 'The first five also show on every school, and on scholarships without their own steps.' }],
  },
  {
    kind: 'member', name: 'Team', one: 'person', where: 'About Us page', view: 'about',
    title: (m) => text(m.name), under: (m) => text(m.role),
    groups: [{ name: 'Group members', has: (m) => !m.developer }, { name: 'Website developer', has: (m) => Boolean(m.developer) }],
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'role', label: 'Role', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true, hint: 'Shown on the site, and gets the contact form messages. It does not change who can sign in here.' },
      { key: 'developer', label: 'Shown under', type: 'choice', seen: (m) => text(m.name), required: true, options: [{ value: false, label: 'Group members' }, { value: true, label: 'Website developer' }] },
    ],
  },
  {
    kind: 'link', name: 'Links', one: 'link', where: 'Welcome screen and Reviewers page', view: (l) => (l.key === 'welcome_video' ? 'onboarding' : 'reviewers'), fixed: true,
    title: (l) => LINK_NAMES[text(l.key)] ?? text(l.key), under: (l) => text(l.url),
    fields: [{ key: 'url', label: 'Web address', type: 'link', required: true }],
  },
];
