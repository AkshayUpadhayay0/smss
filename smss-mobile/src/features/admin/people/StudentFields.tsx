import { getMaster } from '../../../api/adminPeople';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/Select';
import { addDays } from '../../../lib/dates';
import { useLookup } from './parts';

export interface PersonForm {
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string | null;
  genderId: number | null;
  bloodGroupId: number | null;
  studentCategoryId: number | null;
  aadhaar: string;
  email: string;
  mobile: string;
}

export const emptyPerson: PersonForm = { firstName: '', middleName: '', lastName: '', dateOfBirth: null, genderId: null, bloodGroupId: null, studentCategoryId: null, aadhaar: '', email: '', mobile: '' };

export function useStudentMasters() {
  const genders = useLookup(['genders'], () => getMaster<{ genderId: number; genderName: string }>('genders'));
  const bloodGroups = useLookup(['blood-groups'], () => getMaster<{ bloodGroupId: number; bloodGroupName: string }>('blood-groups'));
  const categories = useLookup(['student-categories'], () => getMaster<{ studentCategoryId: number; categoryName: string }>('student-categories'));
  return {
    genders: (genders.data ?? []).map((g) => ({ value: g.genderId, label: g.genderName })),
    bloodGroups: (bloodGroups.data ?? []).map((g) => ({ value: g.bloodGroupId, label: g.bloodGroupName })),
    categories: (categories.data ?? []).map((c) => ({ value: c.studentCategoryId, label: c.categoryName })),
  };
}

export function StudentFields({ value, onChange, today, aadhaarHint }: { value: PersonForm; onChange: (p: PersonForm) => void; today: string; aadhaarHint?: string }) {
  const masters = useStudentMasters();
  const set = (next: Partial<PersonForm>) => onChange({ ...value, ...next });
  return (
    <>
      <Input label="First name" maxLength={100} value={value.firstName} onChangeText={(firstName) => set({ firstName })} />
      <Input label="Middle name (optional)" maxLength={100} value={value.middleName} onChangeText={(middleName) => set({ middleName })} />
      <Input label="Last name (optional)" maxLength={100} value={value.lastName} onChangeText={(lastName) => set({ lastName })} />
      <DateField label="Date of birth" value={value.dateOfBirth} initial={`${Number(today.slice(0, 4)) - 8}-01-01`} max={addDays(today, -1)} onChange={(dateOfBirth) => set({ dateOfBirth })} />
      <Select label="Gender (optional)" value={value.genderId} onChange={(genderId) => set({ genderId })} options={masters.genders} />
      <Select label="Blood group (optional)" value={value.bloodGroupId} onChange={(bloodGroupId) => set({ bloodGroupId })} options={masters.bloodGroups} />
      <Select label="Category (optional)" value={value.studentCategoryId} onChange={(studentCategoryId) => set({ studentCategoryId })} options={masters.categories} />
      <Input label="Aadhaar (optional)" hint={aadhaarHint} keyboardType="number-pad" maxLength={12} value={value.aadhaar} onChangeText={(aadhaar) => set({ aadhaar })} />
      <Input label="Student mobile (optional)" keyboardType="phone-pad" maxLength={10} value={value.mobile} onChangeText={(mobile) => set({ mobile })} />
      <Input label="Student email (optional)" keyboardType="email-address" autoCapitalize="none" maxLength={150} value={value.email} onChangeText={(email) => set({ email })} />
    </>
  );
}
