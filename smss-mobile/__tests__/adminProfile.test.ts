import type { SchoolProfile } from '../src/api/admin';
import { toForm, toRequest, validateProfile } from '../src/features/admin/profile';

const school: SchoolProfile = {
  schoolCode: '75432198543', schoolName: 'Sunrise Primary School', schoolShortName: 'SPS', schoolTypeId: 1, schoolLevelId: 2, boardTypeId: 3,
  schoolEstablishYear: 1999, schoolGstin: '05ABCDE1234F1Z5', schoolPan: 'ABCDE1234F', affiliationNumber: 'A1', udiseCode: 'U1', boardSchoolCode: 'B1',
  countryId: 1, stateId: 2, districtId: 3, cityId: 4, addressLine1: 'Main road', addressLine2: null, pincode: '248001', email: 'a@b.in',
  mobileNumber: '9876543210', website: 'https://example.in', whatsAppNumber: '+919876543210', contacts: [],
};

describe('saving the school profile', () => {
  // the PUT replaces the record, so anything left out of the request is erased
  it('sends back every field the screen does not edit', () => {
    const { schoolCode, contacts, ...stored } = school;
    expect(toRequest(school, toForm(school))).toEqual({ ...stored, whatsAppSameAsMobile: false });
  });

  it('sends blanks as null and no WhatsApp number when it is the mobile number', () => {
    const request = toRequest(school, { ...toForm(school), schoolShortName: '  ', whatsAppSameAsMobile: true });
    expect(request).toMatchObject({ schoolShortName: null, whatsAppNumber: null, whatsAppSameAsMobile: true });
  });

  it('checks the fields the way the API does', () => {
    expect(validateProfile(toForm(school))).toEqual({});
    const bad = validateProfile({ ...toForm(school), schoolName: ' ', mobileNumber: '123', pincode: '012345', email: 'x', whatsAppNumber: '' });
    expect(Object.keys(bad).sort()).toEqual(['email', 'mobileNumber', 'pincode', 'schoolName', 'whatsAppNumber']);
  });
});
