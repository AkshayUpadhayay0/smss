import type { SchoolProfile, SchoolProfileRequest } from '../../api/admin';

/** What the phone screen edits. Everything else on the school record is sent back exactly as it was read. */
export interface ProfileForm {
  udiseCode: string;
  schoolName: string;
  schoolShortName: string;
  email: string;
  mobileNumber: string;
  whatsAppNumber: string;
  whatsAppSameAsMobile: boolean;
  addressLine1: string;
  addressLine2: string;
  pincode: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

export const toForm = (s: SchoolProfile): ProfileForm => ({
  udiseCode: s.udiseCode ?? '',
  schoolName: s.schoolName,
  schoolShortName: s.schoolShortName ?? '',
  email: s.email ?? '',
  mobileNumber: s.mobileNumber ?? '',
  whatsAppNumber: s.whatsAppNumber ?? '',
  whatsAppSameAsMobile: false,
  addressLine1: s.addressLine1 ?? '',
  addressLine2: s.addressLine2 ?? '',
  pincode: s.pincode ?? '',
});

// The same rules as the API (dto/ApiRequest.cs); the server stays the authority.
export function validateProfile(f: ProfileForm): ProfileErrors {
  const errors: ProfileErrors = {};
  const mobile = f.mobileNumber.trim();
  if (!f.schoolName.trim()) errors.schoolName = 'Enter the school name.';
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) errors.email = 'Enter a valid email address.';
  if (mobile && !/^[6-9][0-9]{9}$/.test(mobile)) errors.mobileNumber = 'Enter a valid 10-digit mobile number.';
  if (f.pincode.trim() && !/^[1-9][0-9]{5}$/.test(f.pincode.trim())) errors.pincode = 'Enter a valid 6-digit pincode.';
  if (f.whatsAppSameAsMobile) {
    if (!mobile) errors.mobileNumber = 'Enter the mobile number to use for WhatsApp.';
  } else if (!f.whatsAppNumber.trim()) errors.whatsAppNumber = 'Enter the WhatsApp number, or turn on "Same as mobile number".';
  return errors;
}

const orNull = (v: string): string | null => v.trim() || null;

export function toRequest(s: SchoolProfile, f: ProfileForm): SchoolProfileRequest {
  return {
    schoolTypeId: s.schoolTypeId,
    schoolLevelId: s.schoolLevelId,
    boardTypeId: s.boardTypeId,
    schoolEstablishYear: s.schoolEstablishYear,
    schoolGstin: s.schoolGstin,
    schoolPan: s.schoolPan,
    affiliationNumber: s.affiliationNumber,
    boardSchoolCode: s.boardSchoolCode,
    countryId: s.countryId,
    stateId: s.stateId,
    districtId: s.districtId,
    cityId: s.cityId,
    website: s.website,
    udiseCode: orNull(f.udiseCode),
    schoolName: f.schoolName.trim(),
    schoolShortName: orNull(f.schoolShortName),
    email: orNull(f.email),
    mobileNumber: orNull(f.mobileNumber),
    whatsAppNumber: f.whatsAppSameAsMobile ? null : orNull(f.whatsAppNumber),
    whatsAppSameAsMobile: f.whatsAppSameAsMobile,
    addressLine1: orNull(f.addressLine1),
    addressLine2: orNull(f.addressLine2),
    pincode: orNull(f.pincode),
  };
}
