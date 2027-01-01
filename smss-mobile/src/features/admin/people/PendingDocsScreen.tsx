import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getClasses, getPendingDocuments } from '../../../api/adminPeople';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { AppScreen, PageHeader } from '../../../components/look/ui';
import { ListItem, useLookup } from './parts';

export function AdminPendingDocuments() {
  const router = useRouter();
  const [classId, setClassId] = useState(0);
  const [search, setSearch] = useState('');
  const classes = useLookup(['classes'], () => getClasses());
  const list = useLookup(['pending-docs', classId, search.trim()], () => getPendingDocuments({ classId: classId || undefined, search: search.trim() }));

  return (
    <AppScreen header={<PageHeader back title="Pending Documents" subtitle={list.data ? `${list.data.totalStudents} students` : null} />} onRefresh={() => void list.refetch()}>
      <Input label="Search" placeholder="Name or admission number" value={search} onChangeText={setSearch} />
      <Select label="Class" value={classId} onChange={setClassId} options={[{ value: 0, label: 'All classes' }, ...(classes.data ?? []).map((c) => ({ value: c.classId, label: c.className }))]} />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.students.length === 0 ? { title: 'No documents are pending', icon: 'check-circle' } : null}>
        {(list.data?.students ?? []).map((s) => (
          <ListItem
            key={s.studentId}
            title={s.fullName}
            lines={[`${s.admissionNumber} · ${[s.className, s.sectionName].filter(Boolean).join(' · ')}`, `Missing: ${s.missing.join(', ')}`]}
            onPress={() => router.push(`/(admin)/student/${encodeURIComponent(s.studentId)}` as Href)}
          />
        ))}
      </QueryState>
    </AppScreen>
  );
}
