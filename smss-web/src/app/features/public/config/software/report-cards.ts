import { SoftwarePage } from './page.model';

export const REPORT_CARDS: SoftwarePage = {
  slug: 'report-cards',
  name: 'Report cards',
  title: 'School Report Card Software | SMSS Examinations',
  description: 'Set your grading and exam scheme, enter marks, publish results and print report cards for a whole section. A paid SMSS module.',
  h1: 'Report card software that works from your own exam scheme',
  intro: 'Different classes are assessed differently. Set up a scheme for each, enter marks or grades, check the results and publish.',
  paid: 'Paid module',
  sections: [
    {
      heading: 'Scheme and marks',
      points: [
        'Grade scales, terms and exams defined by the school',
        'Marks or grades, including skill-based assessment for young classes',
        'Class teachers add their inputs; the school admin locks a term before publishing',
      ],
    },
    {
      heading: 'Publishing',
      text: 'Publishing saves a fixed version of the results. A correction is published as a new version and the earlier one is kept.',
    },
    {
      heading: 'Printing and sharing',
      text: 'Choose from several report card designs, add your school’s colours and signature, and download one card or a whole section as PDF. Students and parents see only their own published cards.',
    },
  ],
  faq: [
    { question: 'Are report cards included in every account?', answer: 'No. Examinations and report cards are a paid module that SMSS switches on for a school.' },
    { question: 'Can names be printed in Hindi?', answer: 'Yes. Report cards can show Hindi text in names and remarks.' },
    { question: 'Can a published card change later?', answer: 'Not silently. A change means publishing a new version.' },
  ],
  related: [
    { slug: 'attendance', text: 'Keep attendance alongside results' },
    { slug: 'school-erp', text: 'See the whole school ERP' },
  ],
};
