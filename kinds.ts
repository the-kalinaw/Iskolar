import type { DictionaryTerm, ReviewerLink, ScholarshipEntry, University } from './types';

/** What each list holds. The names on the left are the "kind" of every row in the database. */
export interface Content {
  school: University[];
  scholarship: ScholarshipEntry[];
  reviewer: ReviewerLink[];
  term: DictionaryTerm[];
  faq: { question: string; answer: string }[];
  /** Process page, parts 1, 2 and 3. */
  qualification: { text: string }[];
  guide: { title: string; steps: string[] }[];
  step: { text: string }[];
  /** Dashboard tips. "group" is who sees them: default, high_achiever, exam_not_ready or low_grade. */
  tip: { group: string; text: string }[];
  /** "key" is where the link is used: welcome_video, reviewers_folder or kolehiyo_updates. */
  link: { key: string; url: string }[];
  member: { name: string; email: string; role: string; developer: boolean }[];
}

export const KINDS = ['school', 'scholarship', 'reviewer', 'term', 'faq', 'qualification', 'guide', 'step', 'tip', 'link', 'member'] as const satisfies readonly (keyof Content)[];
