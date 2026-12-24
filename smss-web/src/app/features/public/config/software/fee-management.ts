import { SoftwarePage } from './page.model';

export const FEE_MANAGEMENT: SoftwarePage = {
  slug: 'fee-management',
  name: 'Fee management',
  title: 'School Fee Management Software with Receipts | SMSS',
  description: 'Set fee structures by class, apply concessions and late fees, record payments, print numbered receipts and see which students have dues.',
  h1: 'School fee management, from fee structure to receipt',
  intro: 'Define the fees for each class once. SMSS builds each student’s instalments, records what has been paid and shows what is still due.',
  sections: [
    {
      heading: 'Setting up fees',
      points: [
        'Fee heads, including optional ones a family can leave out',
        'A fee structure for each class and academic year, with due dates for instalments',
        'Monthly, quarterly, half-yearly, annual or one-time payment',
        'Concessions, late fee rules and tax types',
      ],
    },
    {
      heading: 'Collecting at the counter',
      text: 'Record a payment made by cash, cheque, UPI, card or bank transfer, split across instalments, and print the receipt. A wrong entry is voided with a reason, so it stays on record and its receipt number is not reused.',
    },
    {
      heading: 'Knowing where you stand',
      text: 'A fee dashboard and class-wise report show what has been collected and what is outstanding, and the report can be exported as a CSV file. Parents and students can see their fees and receipts after signing in.',
    },
  ],
  faq: [
    { question: 'Can parents pay online through SMSS?', answer: 'No. SMSS records payments your school receives, including UPI and bank transfers; it is not a payment gateway.' },
    { question: 'Can one student have a discount?', answer: 'Yes. Concessions can be a percentage or a fixed amount, applied at admission or when a payment is collected.' },
    { question: 'What about dues from last year?', answer: 'Dues from earlier academic years stay with the student and can be collected later.' },
  ],
  related: [
    { slug: 'admissions', text: 'Fees are assigned when an admission is confirmed' },
    { slug: 'bus-tracking', text: 'Transport fees go with the student’s bus area' },
    { slug: 'school-erp', text: 'See the whole school ERP' },
  ],
};
