import { emptyForm, registerErrors, serverErrors, startYears, toRegistration, whoOf } from '../src/features/auth/rules';

const good = {
  ...emptyForm(new Date('2027-01-01T12:00:00')),
  schoolName: ' Sunrise ', schoolCode: '12345678901', contactType: 'Principal', contactName: 'Asha', contactEmail: 'a@b.in', contactMobile: '9700000001', consent: true,
};

test('the academic year runs April to March', () => {
  expect(startYears(new Date('2027-01-01T12:00:00')).map((y) => y.value)).toEqual([2025, 2026, 2027]);
  expect(startYears(new Date('2027-04-01T12:00:00'))[1].label).toBe('2027-28 (April to March)');
});

test('the register form is checked as the website checks it', () => {
  expect(registerErrors(good)).toEqual({});
  expect(Object.keys(registerErrors(emptyForm(new Date()))).sort()).toEqual(['consent', 'contactEmail', 'contactMobile', 'contactName', 'contactType', 'schoolCode', 'schoolName']);
  expect(registerErrors({ ...good, whatsAppSameAsMobile: true }).schoolMobile).toBeTruthy();
  expect(registerErrors({ ...good, schoolMobile: '1234567890' }).schoolMobile).toBeTruthy();
});

test('what is sent: trimmed, no WhatsApp number when it is the mobile, the honeypot empty', () => {
  const body = toRegistration({ ...good, schoolMobile: '9700000002', whatsAppSameAsMobile: true, whatsAppNumber: '9700000003' });
  expect(body).toMatchObject({ schoolName: 'Sunrise', schoolMobile: '9700000002', whatsAppNumber: null, website: '' });
});

test('server field messages, and an unknown sign-in choice', () => {
  expect(serverErrors({ schoolCode: 'Taken', other: ['x'] })).toEqual({ schoolCode: 'Taken' });
  expect(serverErrors(null)).toEqual({});
  expect(whoOf('teacher')?.idLabel).toBe('Employee ID');
  expect(whoOf('accountant')).toBeNull();
});
