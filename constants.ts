import { CourseCategory } from './types';

// The schools, scholarships and other lists are in the database now (see content.ts).
// These two stay here because the filters and dashboard tips depend on their exact words.

export const COURSE_CATEGORIES: CourseCategory[] = [
  'General', 
  'Medical', 
  'Engineering', 
  'Hospitality', 
  'Education', 
  'Business', 
  'Arts & Design', 
  'IT', 
  'Social Sciences', 
  'Cadet', 
  'Law'
];

export const ONBOARDING_QUESTIONS = [
  {
    id: 'name',
    label: 'Ano ang gusto mong itawag sa iyo? (Pangalan o nickname)',
    field: 'name',
    multiple: false,
    isText: true,
    options: []
  },
  {
    id: 'preferredCourses',
    label: 'Anong mga kurso o track ang interesado ka? (Maaaring pumili ng marami)',
    field: 'preferredCourses',
    multiple: true,
    options: COURSE_CATEGORIES
  },
  {
    id: 'location',
    label: 'Saan ka po nag-aaral o nakatira?',
    field: 'location',
    options: ['Metro Manila', 'Laguna', 'Cavite', 'Batangas', 'Rizal', 'Other', 'Prefer not to say']
  },
  {
    id: 'examReady',
    label: 'Handa ka na ba kumuha ng entrance o scholarship exams?',
    field: 'examReady',
    options: ['Yes', 'No']
  },
  {
    id: 'gradesIndicator',
    label: 'Paano mo ilalarawan ang iyong huling GWA / grades?',
    field: 'gradesIndicator',
    options: ['95-100', '90-94', '80-89', 'Below 80', 'Prefer not to say']
  }
];
