import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import * as people from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { AdminScreen, PageHeader } from '../ui';
import { FeeStep, useFeePreview } from './FeeStep';
import { GuardianFields } from './GuardianFields';
import { Heading, Toggle, useLookup, useSchoolAdminDashboard, useSchoolId } from './parts';
import { blankToNull, emailProblem, emptyGuardian, feeSelections, guardianProblem, guardianRequest, mobileProblem, type FeeChoice, type GuardianForm } from './rules';
import { emptyPerson, StudentFields, type PersonForm } from './StudentFields';

function Form({ today }: { today: string }) {
  const router = useRouter();
  const schoolId = useSchoolId();
  const [person, setPerson] = useState<PersonForm>(emptyPerson);
  const [guardian, setGuardian] = useState<GuardianForm>(emptyGuardian);
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [roll, setRoll] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [admissionDate, setAdmissionDate] = useState(today);
  const [chargeFrom, setChargeFrom] = useState<string | null>(null);
  const [backdateOk, setBackdateOk] = useState(false);
  const [backdateReason, setBackdateReason] = useState('');
  const [choice, setChoice] = useState<FeeChoice>({ included: {}, plans: {} });
  const [problem, setProblem] = useState<string | null>(null);

  const years = useLookup(['years'], getAcademicYears);
  const yearId = pickedYear ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? null;
  const classes = useLookup(['classes', yearId], () => people.getClasses(yearId!), !!yearId);
  const sections = useLookup(['class-sections', yearId], () => people.getClassSections(yearId!), !!yearId);
  const preview = useFeePreview(yearId, classId, chargeFrom);
  const backdated = !!preview.data?.isBackdated && !!preview.data.hasFeeStructure;

  const save = useAdminAction(() =>
    people.addExistingStudent(schoolId, {
      admissionNumber: blankToNull(admissionNumber),
      admissionDate,
      academicYearId: yearId!,
      classSectionId: sectionId!,
      rollNumber: blankToNull(roll),
      firstName: person.firstName.trim(),
      middleName: blankToNull(person.middleName),
      lastName: blankToNull(person.lastName),
      dateOfBirth: person.dateOfBirth!,
      genderId: person.genderId,
      bloodGroupId: person.bloodGroupId,
      studentCategoryId: person.studentCategoryId,
      aadharNumber: blankToNull(person.aadhaar),
      email: blankToNull(person.email),
      mobileNumber: blankToNull(person.mobile),
      feeItems: feeSelections(preview.data, choice),
      chargeFrom,
      confirmBackdating: backdated && backdateOk,
      backdatingReason: backdated ? blankToNull(backdateReason) : null,
      ...guardianRequest(guardian),
    }),
  );

  function submit() {
    const wrong =
      (!person.firstName.trim() && 'Enter the first name.') ||
      (!person.dateOfBirth && 'Choose the date of birth.') ||
      ((!yearId || !classId || !sectionId) && 'Choose the academic year, class and section.') ||
      (person.aadhaar.trim() && !/^\d{12}$/.test(person.aadhaar.trim()) && 'Aadhaar number must be exactly 12 digits.') ||
      mobileProblem(person.mobile) ||
      emailProblem(person.email) ||
      guardianProblem(guardian) ||
      (backdated && !preview.data!.backdatingAllowed && (preview.data!.backdatingMessage ?? 'This fee start date is not allowed.')) ||
      (backdated && (!backdateOk || !backdateReason.trim()) && 'Confirm the past dues and give a reason.') ||
      null;
    setProblem(wrong);
    if (wrong) return;
    save.mutate(undefined);
  }

  if (save.data) {
    return (
      <>
        <Heading>{`${save.data.fullName} was added`}</Heading>
        <Muted>Student id {save.data.studentId}</Muted>
        {(save.data.warnings ?? []).map((w) => (
          <ErrorLine key={w} error={w} />
        ))}
        <Button title="Open profile" onPress={() => router.replace(`/(admin)/student/${encodeURIComponent(save.data!.studentId)}` as Href)} />
        <Button title="Done" variant="ghost" onPress={() => router.back()} />
      </>
    );
  }

  return (
    <>
      <Heading>Class</Heading>
      <Select
        label="Academic year"
        value={yearId}
        onChange={(v) => {
          setPickedYear(v);
          setClassId(null);
          setSectionId(null);
        }}
        options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))}
      />
      <Select
        label="Class"
        value={classId}
        onChange={(v) => {
          setClassId(v);
          setSectionId(null);
        }}
        options={(classes.data ?? []).filter((c) => c.statusName !== 'Inactive').map((c) => ({ value: c.classId, label: c.className }))}
      />
      <Select
        label="Section"
        value={sectionId}
        disabled={!classId}
        onChange={setSectionId}
        options={(sections.data ?? []).filter((s) => s.classId === classId && s.statusName !== 'Inactive').map((s) => ({ value: s.sectionId, label: s.sectionName }))}
      />
      <Input label="Roll number (optional)" maxLength={20} value={roll} onChangeText={setRoll} />
      <Input label="Admission number (optional)" hint="Left empty, one is generated" maxLength={50} value={admissionNumber} onChangeText={setAdmissionNumber} />
      <DateField label="Admission date" value={admissionDate} initial={today} max={today} onChange={setAdmissionDate} />
      <Heading>Student</Heading>
      <StudentFields value={person} onChange={setPerson} today={today} />
      <GuardianFields value={guardian} onChange={setGuardian} />
      <DateField label="Charge fees from (optional)" hint="Left empty, the server's normal start date" value={chargeFrom} initial={today} onChange={setChargeFrom} />
      <FeeStep preview={preview.data} error={preview.error} choice={choice} onChange={setChoice} />
      {backdated && preview.data!.backdatingAllowed ? (
        <>
          <Toggle label="I have checked the past dues" value={backdateOk} onChange={setBackdateOk} />
          <Input label="Reason for charging from an earlier date" multiline maxLength={500} value={backdateReason} onChangeText={setBackdateReason} />
        </>
      ) : null}
      <ErrorLine error={problem ?? save.error} />
      <Button title="Add student" loading={save.isPending} disabled={preview.isLoading} onPress={submit} />
    </>
  );
}

export function AdminAddStudent() {
  const today = useSchoolAdminDashboard().data?.today;
  return (
    <AdminScreen header={<PageHeader back title="Add Existing Student" subtitle="Already studying here" />}>
      <QueryState loading={!today} error={null} onRetry={() => {}}>
        {today ? <Form today={today} /> : null}
      </QueryState>
    </AdminScreen>
  );
}
