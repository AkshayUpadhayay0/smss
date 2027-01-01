import { areaTimesProblem, clampDay, expiryText, plate, transportRequest } from '../src/features/admin/transport/rules';

const current = { areaId: 1, areaName: 'A', areaIsActive: true, overrideAmount: 500, overrideReason: 'sibling discount' };
const form = { areaId: 1, startDate: '2026-04-10', override: true, amount: 500, reason: 'sibling discount' };

it('asks for nothing when nothing changed, and clears an override that was switched off', () => {
  expect(transportRequest(current, form)).toBeNull();
  expect(transportRequest(current, { ...form, override: false, amount: null })).toEqual({ areaId: 1, clearOverride: true });
  expect(transportRequest(current, { ...form, areaId: 2, override: false, amount: null })).toEqual({ areaId: 2 });
  expect(transportRequest(null, { ...form, override: false, amount: null })).toEqual({ areaId: 1, startDate: '2026-04-10' });
});

it('checks the plate, the times, the start date and the expiry words', () => {
  expect(plate(' up32 ab 1234 ')).toBe('UP32AB1234');
  expect(areaTimesProblem([{ areaId: 1, morningPickupTime: '08:00', afternoonDropTime: '07:00' }])).toMatch('earlier');
  expect(areaTimesProblem([{ areaId: 1, morningPickupTime: '08:00', afternoonDropTime: null }])).toBeNull();
  expect(clampDay('2026-03-01', '2026-04-01', '2027-03-31')).toBe('2026-04-01');
  expect([expiryText('EXPIRING', 1), expiryText('EXPIRING', 0), expiryText('NOT_SET', null)]).toEqual(['Expiring in 1 day', 'Expires today', 'Not set']);
});
