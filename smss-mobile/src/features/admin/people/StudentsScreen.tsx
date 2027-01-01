import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import { getClasses, getClassSections, getSectionStudents } from '../../../api/adminPeople';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { useIsOpen } from '../../lock/queries';
import { Muted } from '../daily/parts';
import { AppScreen, PageHeader } from '../../../components/look/ui';
import { ListItem, useLookup, useSchoolId } from './parts';

const FEE_STATUSES = ['All', 'Overdue', 'Partially Paid', 'Pending', 'Paid', 'Not Set'];

export function AdminStudents() {
  const router = useRouter();
  const open = useIsOpen();
  const schoolId = useSchoolId();
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [fee, setFee] = useState('All');
  const [search, setSearch] = useState('');

  const years = useLookup(['years'], getAcademicYears);
  const year = pickedYear ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? years.data?.[0]?.academicYearId ?? null;
  const classes = useLookup(['classes', year], () => getClasses(year!), !!year);
  const sections = useLookup(['class-sections', year], () => getClassSections(year!), !!year);
  const list = useQuery({
    queryKey: ['admin', 'students', year, sectionId, fee],
    queryFn: () => getSectionStudents(schoolId, year!, sectionId!, fee === 'All' ? undefined : fee),
    enabled: !!year && !!sectionId,
  });
  const term = search.trim().toLowerCase();
  const rows = (list.data ?? []).filter((s) => !term || `${s.fullName} ${s.studentId} ${s.admissionNumber} ${s.rollNumber ?? ''}`.toLowerCase().includes(term));

  return (
    <AppScreen header={<PageHeader back title="Students" subtitle={list.data ? `${rows.length} students` : null} />} onRefresh={() => sectionId && void list.refetch()}>
      <Select
        label="Academic year"
        value={year}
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
        onChange={setSectionId}
        disabled={!classId}
        options={(sections.data ?? []).filter((s) => s.classId === classId && s.statusName !== 'Inactive').map((s) => ({ value: s.sectionId, label: s.sectionName }))}
      />
      {!sectionId ? (
        <Muted>Choose a class and section to see its students.</Muted>
      ) : (
        <>
          {open('FEES') ? <Select label="Fee status" value={fee} onChange={setFee} options={FEE_STATUSES.map((v) => ({ value: v, label: v }))} /> : null}
          <Input label="Search" placeholder="Name, roll or admission number" value={search} onChangeText={setSearch} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data && rows.length === 0 ? { title: 'No students found', icon: 'users' } : null}>
            {rows.map((s) => (
              <ListItem
                key={s.studentId}
                title={s.fullName}
                lines={[`${s.studentId} · ${s.admissionNumber}`, s.rollNumber ? `Roll ${s.rollNumber}` : null, s.statusName === 'Active' ? null : s.statusName]}
                right={open('FEES') ? s.feeStatus : null}
                onPress={() => router.push(`/(admin)/student/${encodeURIComponent(s.studentId)}` as Href)}
              />
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
