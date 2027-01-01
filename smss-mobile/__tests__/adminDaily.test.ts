import type { SaveEvent } from '../src/api/adminDaily';
import { ageText, eventProblem, eventsOn, eventWhen, monthCells } from '../src/features/admin/daily/rules';

const event: SaveEvent = { eventTitle: 'PTM', startDate: '2026-12-10', endDate: '2026-12-10', isAllDay: false, startTime: '09:00', endTime: '10:00', eventCategoryId: 1, description: null };

it('lays a month out Monday first, padded to whole weeks', () => {
  const weeks = monthCells(2026, 12); // 1 Dec 2026 is a Tuesday
  expect(weeks[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  expect(weeks.every((w) => w.length === 7)).toBe(true);
  expect(weeks.flat().filter(Boolean)).toHaveLength(31);
});

it('puts a multi-day event on every day of it', () => {
  const e = { ...event, eventId: 1, endDate: '2026-12-12', categoryName: 'x', colorHex: '#000' };
  expect(['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-13'].map((d) => eventsOn(d, [e]).length)).toEqual([0, 1, 1, 0]);
  expect(eventWhen(e)).toBe('10 Dec 2026 – 12 Dec 2026 · 9:00 AM – 10:00 AM');
});

it('refuses an event the server would refuse', () => {
  expect(eventProblem(event)).toBeNull();
  expect(eventProblem({ ...event, eventTitle: ' ' })).toBe('Enter a title.');
  expect(eventProblem({ ...event, endDate: '2026-12-09' })).toMatch('end date');
  expect(eventProblem({ ...event, endTime: null })).toMatch('start and end time');
  expect(eventProblem({ ...event, endTime: '08:00' })).toMatch('after the start time');
  expect(eventProblem({ ...event, isAllDay: true, startTime: null, endTime: null })).toBeNull();
});

it('says how old a bus position is', () => {
  expect([null, 3, 45, 200, 7300].map(ageText)).toEqual(['no location yet', 'just now', '45 s ago', '3 min ago', '2 h ago']);
});
