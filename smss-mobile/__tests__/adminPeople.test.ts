import { adultProblem, emptyGuardian, feeSelections, guardianProblem, guardianRequest, loginStateText } from '../src/features/admin/people/rules';

const typed = { ...emptyGuardian, name: ' Ravi ', relationship: 'FATHER', mobile: '9876543210', email: 'r@example.com', whatsAppSame: true, consent: true };
const linked = { guardianId: 7, name: 'Sita', relationship: 'MOTHER', maskedMobile: 'xxxx', hasWhatsApp: true, hasEmail: true, consentGivenAt: '2026-01-01' };

it('asks for what the server requires of a new parent', () => {
  expect(guardianProblem(typed)).toBeNull();
  expect(guardianProblem({ ...typed, mobile: '123' })).toMatch('10-digit');
  expect(guardianProblem({ ...typed, email: '' })).toMatch('email');
  expect(guardianProblem({ ...typed, consent: false })).toMatch('consent');
  expect(guardianRequest(typed)).toMatchObject({ guardianName: 'Ravi', guardianWhatsAppSameAsMobile: true, guardianWhatsAppNumber: null });
});

it('links a parent already on record without sending what the record holds', () => {
  const g = { ...emptyGuardian, relationship: 'MOTHER', picks: [linked, { ...linked, guardianId: 8, relationship: 'GUARDIAN' }], primaryId: 7 };
  expect(guardianProblem(g)).toBeNull();
  expect(guardianRequest(g)).toEqual({
    guardianName: 'Sita', guardianRelationship: 'MOTHER', guardianMobileNumber: '', guardianEmail: null, guardianWhatsAppNumber: null,
    guardianWhatsAppSameAsMobile: false, guardianConsent: true, existingGuardianId: 7, additionalGuardians: [{ guardianId: 8, relationship: 'GUARDIAN' }],
  });
});

it('sends every fee head, optional ones only when ticked', () => {
  const line = (feeTypeId: number, isOptional: boolean) => ({ feeTypeId, feeTypeName: 'x', isOptional, amount: 100, structureFrequencyName: 'Monthly', periodsPerYear: 12, allowedPlans: [{ code: 'NONE', name: 'None' }] });
  const preview = { hasFeeStructure: true, chargeFrom: '2026-04-01', isBackdated: false, backdatingAllowed: true, lines: [line(1, false), line(2, true)] };
  expect(feeSelections(preview, { included: {}, plans: {} })).toEqual([
    { feeTypeId: 1, installmentPlan: 'NONE', isApplicable: true },
    { feeTypeId: 2, installmentPlan: 'NONE', isApplicable: false },
  ]);
  expect(feeSelections(undefined, { included: {}, plans: {} })).toBeNull();
});

it('accepts an employee on the 18th birthday and not a day before', () => {
  expect(adultProblem('2008-12-31', '2026-12-31')).toBeNull();
  expect(adultProblem('2009-01-01', '2026-12-31')).toMatch('18');
});

it('names the state of a login', () => {
  const r = { hasLogin: true, loginId: 'a', passwordSet: false, isActive: true };
  expect([{ ...r, hasLogin: false }, r, { ...r, passwordSet: true }, { ...r, isActive: false }].map(loginStateText)).toEqual(['No login', 'Waiting for password', 'Active', 'Inactive']);
});
