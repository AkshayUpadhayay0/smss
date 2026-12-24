import { SoftwarePage } from './page.model';

export const ADMISSIONS: SoftwarePage = {
  slug: 'admissions',
  name: 'Admissions',
  title: 'School Admission Management Software | SMSS',
  description: 'Track admission applications and documents, review and approve them, and turn an approved application into a student record with fees assigned.',
  h1: 'School admission management without the paper trail',
  intro: 'Office staff record each application, attach its documents and move it through review. Everyone can see which stage it is at.',
  sections: [
    {
      heading: 'One path for every application',
      points: [
        'Submitted, under review, approved and then admitted',
        'Rejection needs a reason; an application can also be cancelled',
        'The principal or school admin approves; admission staff can prepare the application',
      ],
    },
    {
      heading: 'Documents',
      text: 'Upload the documents your school asks for against each application, and see which ones are still missing. They are stored privately and opened only after signing in.',
    },
    {
      heading: 'Confirming the admission',
      text: 'Confirming creates the student, the class enrolment and the guardian record in one step, assigns the class fee structure and lets you apply concessions. Siblings are shown through their shared guardian.',
    },
  ],
  faq: [
    { question: 'Can parents apply online?', answer: 'Not yet. Applications are entered by the school’s staff.' },
    { question: 'How do we add students who already study here?', answer: 'Use direct entry or the Excel import. They do not go through the application stages.' },
    { question: 'Does the student get a login?', answer: 'The school can create a student login, and give guardians access to their child’s information.' },
  ],
  related: [
    { slug: 'fee-management', text: 'What happens to fees after admission' },
    { slug: 'attendance', text: 'Daily attendance for the enrolled class' },
    { slug: 'school-erp', text: 'See the whole school ERP' },
  ],
};
