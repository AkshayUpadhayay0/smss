import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import * as people from '../../../api/adminPeople';
import type { AdmissionDetail } from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, useAdminAction } from '../daily/parts';
import { AdminScreen, PageHeader } from '../ui';
import { GuardianFields } from './GuardianFields';
import { Heading, useLookup, useSchoolAdminDashboard, useSchoolId } from './parts';
import { blankToNull, emailProblem, emptyGuardian, guardianProblem, guardianRequest, mobileProblem, type GuardianForm } from './rules';
import { emptyPerson, StudentFields, type PersonForm } from './StudentFields';

function Address({ value, onChange }: { value: AddressForm; onChange: (a: AddressForm) => void }) {
  const { countryId, stateId, districtId } = value;
  const countries = useLookup(['countries'], () => people.getMaster<{ cid: number; cname: string }>('countries'));
  const states = useLookup(['states', countryId], () => people.getMaster<{ sid: number; sname: string }>(`states/${countryId}`), !!countryId);
  const districts = useLookup(['districts', countryId, stateId], () => people.getMaster<{ did: number; dname: string }>(`districts/${countryId}/${stateId}`), !!stateId);
  const cities = useLookup(['cities', countryId, stateId, districtId], () => people.getMaster<{ cityId: number; cityName: string }>(`cities/${countryId}/${stateId}/${districtId}`), !!districtId);
  const set = (next: Partial<AddressForm>) => onChange({ ...value, ...next });
  return (
    <>
      <Heading>Address (optional)</Heading>
      <Input label="Address line 1" maxLength={200} value={value.line1} onChangeText={(line1) => set({ line1 })} />
      <Input label="Address line 2" maxLength={200} value={value.line2} onChangeText={(line2) => set({ line2 })} />
      <Select label="Country" value={countryId} onChange={(v) => set({ countryId: v, stateId: null, districtId: null, cityId: null })} options={(countries.data ?? []).map((c) => ({ value: c.cid, label: c.cname }))} />
      <Select label="State" value={stateId} disabled={!countryId} onChange={(v) => set({ stateId: v, districtId: null, cityId: null })} options={(states.data ?? []).map((s) => ({ value: s.sid, label: s.sname }))} />
      <Select label="District" value={districtId} disabled={!stateId} onChange={(v) => set({ districtId: v, cityId: null })} options={(districts.data ?? []).map((d) => ({ value: d.did, label: d.dname }))} />
      <Select label="City" value={value.cityId} disabled={!districtId} onChange={(cityId) => set({ cityId })} options={(cities.data ?? []).map((c) => ({ value: c.cityId, label: c.cityName }))} />
      <Input label="Pincode" keyboardType="number-pad" maxLength={6} value={value.pincode} onChangeText={(pincode) => set({ pincode })} />
    </>
  );
}

interface AddressForm {
  line1: string;
  line2: string;
  countryId: number | null;
  stateId: number | null;
  districtId: number | null;
  cityId: number | null;
  pincode: string;
}

const guardianFrom = (a: AdmissionDetail): GuardianForm => ({
  name: a.guardianName,
  relationship: a.guardianRelationship,
  mobile: a.guardianMobileNumber,
  whatsApp: a.guardianWhatsAppNumber ?? '',
  whatsAppSame: false,
  email: a.guardianEmail ?? '',
  consent: !!a.guardianConsentRecorded,
  // the parents already linked must go back, or saving would unlink them
  picks: [...(a.existingGuardian ? [a.existingGuardian] : []), ...(a.additionalGuardians ?? [])],
  primaryId: a.existingGuardian?.guardianId ?? null,
});

function Form({ schoolId, existing, today }: { schoolId: string; existing: AdmissionDetail | null; today: string }) {
  const router = useRouter();
  const e = existing;
  const [person, setPerson] = useState<PersonForm>(
    e
      ? {
          firstName: e.applicantFirstName,
          middleName: e.applicantMiddleName ?? '',
          lastName: e.applicantLastName ?? '',
          dateOfBirth: e.dateOfBirth.slice(0, 10),
          genderId: e.genderId ?? null,
          bloodGroupId: e.bloodGroupId ?? null,
          studentCategoryId: e.studentCategoryId ?? null,
          aadhaar: '',
          email: e.email ?? '',
          mobile: e.mobileNumber ?? '',
        }
      : emptyPerson,
  );
  const [address, setAddress] = useState<AddressForm>({ line1: e?.addressLine1 ?? '', line2: e?.addressLine2 ?? '', countryId: e?.countryId ?? null, stateId: e?.stateId ?? null, districtId: e?.districtId ?? null, cityId: e?.cityId ?? null, pincode: e?.pincode ?? '' });
  const [guardian, setGuardian] = useState<GuardianForm>(e ? guardianFrom(e) : emptyGuardian);
  const [pickedYear, setPickedYear] = useState<number | null>(e?.academicYearId ?? null);
  const [classId, setClassId] = useState<number | null>(e?.appliedClassId ?? null);
  const [pickedType, setPickedType] = useState<number | null>(e?.admissionTypeId ?? null);
  const [nationId, setNationId] = useState(e?.studentNationId ?? '');
  const [previousSchool, setPreviousSchool] = useState(e?.previousSchool ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const years = useLookup(['years'], getAcademicYears);
  const yearId = pickedYear ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? null;
  const classes = useLookup(['classes', yearId], () => people.getClasses(yearId!), !!yearId);
  const types = useLookup(['admission-types'], people.getAdmissionTypes);
  const newType = types.data?.find((t) => t.typeCode === 'NEW_ADMISSION');
  // a new application is always a "new admission", as on the web
  const typeId = !e && newType ? newType.admissionTypeId : pickedType;

  const save = useAdminAction(() =>
    people.saveAdmission(schoolId, e?.admissionId ?? null, {
      academicYearId: yearId!,
      appliedClassId: classId!,
      admissionTypeId: typeId!,
      applicantFirstName: person.firstName.trim(),
      applicantMiddleName: blankToNull(person.middleName),
      applicantLastName: blankToNull(person.lastName),
      dateOfBirth: person.dateOfBirth!,
      genderId: person.genderId,
      bloodGroupId: person.bloodGroupId,
      studentCategoryId: person.studentCategoryId,
      aadharNumber: blankToNull(person.aadhaar),
      studentNationId: blankToNull(nationId),
      email: blankToNull(person.email),
      mobileNumber: blankToNull(person.mobile),
      addressLine1: blankToNull(address.line1),
      addressLine2: blankToNull(address.line2),
      countryId: address.countryId,
      stateId: address.stateId,
      districtId: address.districtId,
      cityId: address.cityId,
      pincode: blankToNull(address.pincode),
      previousSchool: blankToNull(previousSchool),
      ...guardianRequest(guardian),
    }),
  );

  function submit() {
    const wrong =
      (!person.firstName.trim() && 'Enter the first name.') ||
      (!person.dateOfBirth && 'Choose the date of birth.') ||
      ((!yearId || !classId || !typeId) && 'Choose the academic year, class and admission type.') ||
      (person.aadhaar.trim() && !/^\d{12}$/.test(person.aadhaar.trim()) && 'Aadhaar number must be exactly 12 digits.') ||
      mobileProblem(person.mobile) ||
      emailProblem(person.email) ||
      (address.pincode.trim() && !/^\d{6}$/.test(address.pincode.trim()) && 'Enter a valid 6-digit pincode.') ||
      guardianProblem(guardian) ||
      null;
    setProblem(wrong);
    if (wrong) return;
    save.mutate(undefined, { onSuccess: (saved) => (e ? router.back() : router.replace(`/(admin)/admission/${saved.admissionId}` as Href)) });
  }

  return (
    <>
      <Heading>Applicant</Heading>
      <Select
        label="Academic year"
        value={yearId}
        onChange={(v) => {
          setPickedYear(v);
          setClassId(null);
        }}
        options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))}
      />
      <Select label="Class applying for" value={classId} onChange={setClassId} options={(classes.data ?? []).filter((c) => c.statusName !== 'Inactive').map((c) => ({ value: c.classId, label: c.className }))} />
      <Select label="Admission type" value={typeId} onChange={setPickedType} disabled={!e && !!newType} options={(types.data ?? []).map((t) => ({ value: t.admissionTypeId, label: t.typeName }))} />
      <StudentFields value={person} onChange={setPerson} today={today} aadhaarHint={e?.aadharNumberMasked ? `On record: ${e.aadharNumberMasked}. Leave empty to keep it.` : undefined} />
      <Input label="National student id (optional)" maxLength={50} value={nationId} onChangeText={setNationId} />
      <Input label="Previous school (optional)" maxLength={200} value={previousSchool} onChangeText={setPreviousSchool} />
      <Address value={address} onChange={setAddress} />
      <GuardianFields value={guardian} onChange={setGuardian} />
      <ErrorLine error={problem ?? save.error} />
      <Button title={e ? 'Save changes' : 'Submit application'} loading={save.isPending} onPress={submit} />
    </>
  );
}

export function AdminAdmissionForm({ admissionId }: { admissionId: number | null }) {
  const schoolId = useSchoolId();
  const today = useSchoolAdminDashboard().data?.today;
  const existing = useLookup(['admission', admissionId], () => people.getAdmission(schoolId, admissionId!), admissionId !== null);
  const waiting = !today || (admissionId !== null && !existing.data);
  return (
    <AdminScreen header={<PageHeader back title={admissionId === null ? 'New Application' : 'Edit Application'} />}>
      <QueryState loading={waiting && !existing.error} error={existing.data ? null : existing.error} onRetry={() => void existing.refetch()}>
        {waiting ? null : <Form schoolId={schoolId} existing={existing.data ?? null} today={today} />}
      </QueryState>
    </AdminScreen>
  );
}
