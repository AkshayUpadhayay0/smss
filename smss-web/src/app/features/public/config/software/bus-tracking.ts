import { SoftwarePage } from './page.model';

export const BUS_TRACKING: SoftwarePage = {
  slug: 'bus-tracking',
  name: 'Bus tracking',
  title: 'School Bus Tracking Software with Driver App | SMSS',
  description: 'See school vehicles on a map while the driver is on duty, using the driver’s Android phone. Manage bus areas, vehicles, drivers and transport fees.',
  h1: 'School bus tracking using the driver’s phone',
  intro: 'The driver starts duty in the SMSS app and the school sees where the vehicle is until the duty ends. No separate GPS device is fitted.',
  sections: [
    {
      heading: 'Who sees the bus',
      points: [
        'The school admin and principal see the school’s vehicles on a live map',
        'A student sees only the bus serving their own transport area, and only while it is on duty',
        'No other school can see it',
      ],
    },
    {
      heading: 'Privacy by design',
      text: 'Location is collected from drivers only, during an active duty. Only the latest position is held; no route history is kept.',
    },
    {
      heading: 'Running transport',
      text: 'Keep areas, vehicles and drivers in one place, assign students to an area and bill the transport fee with their other fees.',
    },
  ],
  faq: [
    { question: 'What does the driver need?', answer: 'An Android phone with the SMSS app, location permission and a data connection.' },
    { question: 'Can we replay yesterday’s route?', answer: 'No. SMSS does not keep location history.' },
    { question: 'What if the phone loses signal?', answer: 'The map can only show the last position received until the phone sends a new one.' },
  ],
  related: [
    { slug: 'fee-management', text: 'How transport fees are collected' },
    { slug: 'school-erp', text: 'See the whole school ERP' },
  ],
};
