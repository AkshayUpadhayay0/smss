import { FREE_UNTIL_SUBSCRIPTION } from '../../config/plans';

/** The words of /free-school-management-software. Every claim must be true of the product today. No prices, figures or testimonials. */
export const FREE_PAGE = {
  path: '/free-school-management-software',
  name: 'Free school management software',
  title: 'Free School Management Software: Free to Start | SMSS',
  description: 'Free school management software to start with: register without a credit card and use the core modules. See the paid add-ons and how billing works.',
  h1: 'Free school management software: free to start',
  intro: 'Registering your school on SMSS is free, with no credit card, and you can use the core modules from the start. Some modules are paid add-ons.',
  addOns: [
    'Paid add-ons are not switched on when you register. SMSS switches one on for your school.',
    'An add-on can also be switched on as a trial up to an agreed date. After that date it locks again, and what you entered in it is kept.',
  ],
  rule: FREE_UNTIL_SUBSCRIPTION,
  charging: [
    'Registering is free and asks for no card or payment details.',
    'A subscription is billed per student, at a rate that is part of the agreed terms. Teachers and staff are counted only if those terms include them.',
    'Registration starts a trial period on our records. It unlocks nothing extra, and nothing changes by itself when it ends.',
    'No price is published. Ask us through the demo form.',
  ],
  limits: [
    'The software sets no cap on the number of students or staff.',
    'Each file has a size limit: 2 MB for a logo or photo, 5 MB for a document.',
    'One Excel import file holds at most 500 students. Import a larger school in several files.',
    'WhatsApp messages carry a charge from Meta for each message. Ask us about that cost before you rely on them.',
    'Parents cannot pay online. The office records each payment it receives.',
    'No support hours or response time are promised.',
  ],
  faq: [
    { question: 'Is it really free?', answer: `It is free to start, and registering needs no credit card. ${FREE_UNTIL_SUBSCRIPTION} A subscription is billed per student.` },
    { question: 'Do I need a credit card?', answer: 'No. The registration form asks for no card or payment details.' },
    { question: 'What happens when the trial ends?', answer: 'The registration trial unlocks nothing extra, so nothing locks or is charged by itself when it ends. A paid add-on that was switched on as a trial does lock on its end date, and your records are kept.' },
    { question: 'How much does it cost?', answer: 'There is no published price. Ask us through the demo form and we will discuss a subscription with your school.' },
  ],
  related: [
    { slug: 'school-erp', text: 'How the modules share one student record' },
    { slug: 'admissions', text: 'From application to enrolment' },
    { slug: 'fee-management', text: 'Fee structures, instalments and receipts' },
    { slug: 'attendance', text: 'Daily class attendance' },
    { slug: 'bus-tracking', text: 'Where the school bus is' },
    { slug: 'report-cards', text: 'Report cards (a paid add-on)' },
  ] as const,
};
