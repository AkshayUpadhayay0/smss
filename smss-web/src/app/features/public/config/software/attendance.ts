import { SoftwarePage } from './page.model';

export const ATTENDANCE: SoftwarePage = {
  slug: 'attendance',
  name: 'Attendance',
  title: 'School Attendance Management System | SMSS',
  description: 'Class teachers mark daily attendance in a few taps. Admins correct mistakes with a reason, and monthly attendance reports download as PDF.',
  h1: 'School attendance management for every class, every day',
  intro: 'The class teacher opens the section, everyone starts as present, and only the absentees need a tap before submitting.',
  sections: [
    {
      heading: 'Daily marking',
      points: [
        'The class teacher or school admin marks a whole section at once',
        'Every active student must be included, so nobody is silently missed',
        'Holidays and Sundays from the school calendar are not counted as absences',
      ],
    },
    {
      heading: 'Corrections with a record',
      text: 'After the day, only a school admin changes a mark, and a reason is required. The record keeps who corrected it and when.',
    },
    {
      heading: 'Seeing the pattern',
      text: 'Monthly attendance reports can be downloaded as PDF. Dashboards flag sections that have not been marked, and students and parents can view attendance after signing in.',
    },
  ],
  faq: [
    { question: 'Does attendance need a biometric device?', answer: 'No. Teachers mark it on screen; SMSS does not connect to biometric or RFID hardware.' },
    { question: 'Can a teacher change yesterday’s attendance?', answer: 'No. A teacher can submit and resubmit the current day. Earlier days are corrected by a school admin.' },
    { question: 'Is attendance taken for each period?', answer: 'No. It is recorded once a day for each student.' },
  ],
  related: [
    { slug: 'report-cards', text: 'Turn marks into report cards' },
    { slug: 'admissions', text: 'New students join the class list after admission' },
    { slug: 'school-erp', text: 'See the whole school ERP' },
  ],
};
