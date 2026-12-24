import { PAID_MODULES, paidNames } from '../../config/plans';

/** The words of /free-school-management-software. Every claim must be true of the product today. No prices, figures or testimonials. */
export const FREE_PAGE = {
  path: '/free-school-management-software',
  name: 'Free school management software',
  title: 'Free School Management Software for Indian Schools | SMSS',
  description: 'SMSS is school management software whose core modules are free forever: admissions, attendance, fees, timetable and more. See what is paid.',
  h1: 'Free school management software, with the paid parts named',
  intro: 'The core of SMSS is free forever: the daily work of admitting students, marking attendance and collecting fees. A few modules are paid, and they are all listed on this page.',
  limits: [
    'The software sets no limit on the number of students or staff, and no storage quota per school.',
    'Each file has a size limit: 2 MB for a logo or photo, 5 MB for a document.',
    'One Excel import file holds at most 500 students. Import a larger school in several files.',
    'WhatsApp messages carry a charge from Meta for each message. Free software does not mean free WhatsApp messages: ask us about the cost before you rely on them.',
    'Parents cannot pay online. The office records each payment it receives.',
    'No support hours or response time are promised with the free modules.',
  ],
  trial: [
    'The free modules need no trial: they are not time limited.',
    'Paid modules are not switched on when you register.',
    'SMSS can switch a paid module on for your school as a trial, up to an agreed date. Ask us for one.',
    'After that date the module locks again. What you entered in it is kept, and shows again if the module is unlocked.',
  ],
  faq: [
    { question: 'Is it really free?', answer: `The modules listed under “What is free forever” are. ${paidNames()} are paid, and WhatsApp message charges are separate.` },
    { question: 'What happens after the trial?', answer: 'A paid module that was on trial locks again. Your records are not deleted, and the free modules carry on as before.' },
    { question: 'Do I need a credit card?', answer: 'No. The registration form asks for no card or payment details.' },
    { question: 'How much do the paid modules cost?', answer: `There is no published price. Ask us about the ${PAID_MODULES.length} paid modules through the demo form.` },
  ],
  related: [
    { slug: 'school-erp', text: 'How the modules share one student record' },
    { slug: 'admissions', text: 'From application to enrolment' },
    { slug: 'fee-management', text: 'Fee structures, instalments and receipts' },
    { slug: 'attendance', text: 'Daily class attendance' },
    { slug: 'bus-tracking', text: 'Where the school bus is' },
    { slug: 'report-cards', text: 'Report cards (a paid module)' },
  ] as const,
};
