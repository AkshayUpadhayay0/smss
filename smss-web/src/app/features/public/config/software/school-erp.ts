import { paidNames } from '../plans';
import { SoftwarePage } from './page.model';

export const SCHOOL_ERP: SoftwarePage = {
  slug: 'school-erp',
  name: 'School ERP',
  title: 'School ERP Software for Indian Schools | SMSS',
  description: 'One school ERP for admissions, student records, attendance, fees, timetable, homework, notices and transport, with separate logins for each role.',
  h1: 'School ERP software that keeps one record per student',
  intro: 'SMSS is a web-based school ERP. The details entered at admission are the ones used for attendance, fees, homework and transport, so the office does not type a student in twice.',
  sections: [
    {
      heading: 'What the school office works with',
      points: [
        'Admissions, student profiles, guardian details, ID cards and Excel import of existing students',
        'Classes, sections, subjects and academic years, with a copy step for setting up the next year',
        'Attendance, fee collection, timetable, homework and class tests',
        'Employees, leave, notices, the school calendar and transport',
      ],
    },
    {
      heading: 'Who signs in',
      text: 'Access follows the role: school admin, principal, teacher, accountant, admission staff, students and guardians each see their own screens. Every school has a private workspace.',
    },
    {
      heading: 'Paid add-ons',
      text: `${paidNames()} are paid add-ons, switched on for a school by SMSS. The other modules can be used from the start; use is free until we set up a subscription with your school.`,
    },
  ],
  faq: [
    { question: 'Do we need to install anything?', answer: 'The school office works in a web browser. There is also a mobile app used for tasks such as driver duty.' },
    { question: 'Can we bring our existing students?', answer: 'Yes. Students can be added one at a time or imported from an Excel file.' },
    { question: 'Can we use only some modules?', answer: 'Yes. You can start with admissions, attendance and fees and use the other modules when you are ready.' },
  ],
  related: [
    { slug: 'admissions', text: 'Follow an application from submission to enrolment' },
    { slug: 'fee-management', text: 'Set up fee structures and issue receipts' },
    { slug: 'attendance', text: 'Record daily class attendance' },
    { slug: 'report-cards', text: 'Produce report cards from entered marks' },
    { slug: 'bus-tracking', text: 'See school buses while they are on duty' },
  ],
};
