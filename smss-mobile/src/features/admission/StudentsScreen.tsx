import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { getDirectory } from '../../api/admission';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { AppScreen, PageHeader } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { LinkButton, Muted } from '../admin/daily/parts';
import { ListItem, useLookup } from '../admin/people/parts';

const SIZE = 25;
const ACTIONS = [
  { title: 'Add existing', icon: 'user-check', route: '/(admin)/add-student' },
  { title: 'Import', icon: 'upload', route: '/(admin)/import-students' },
  { title: 'Student login', icon: 'key', route: '/(admin)/student-logins' },
  { title: 'Guardian login', icon: 'key', route: '/(admin)/guardian-logins' },
] as const;

/** The Students tab of Admission Staff: the read-only directory of enrolled students. */
export function AdmissionStudents() {
  const router = useRouter();
  const school = useSession().user?.schoolName;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = search.trim();
  const list = useLookup(['directory', term, page], () => getDirectory({ search: term || undefined, page, pageSize: SIZE }));
  const total = list.data?.total ?? 0;

  return (
    <AppScreen header={<PageHeader title="Students" subtitle={school} />} onRefresh={() => void list.refetch()}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ACTIONS.map((a) => (
          <Button key={a.title} title={a.title} icon={a.icon} variant="secondary" style={{ flexGrow: 1, flexBasis: '45%' }} onPress={() => router.push(a.route as Href)} />
        ))}
      </View>
      <Input
        label="Search"
        placeholder="Name or admission number"
        value={search}
        onChangeText={(v) => {
          setSearch(v);
          setPage(1);
        }}
      />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.students.length === 0 ? { title: 'No students found', icon: 'users' } : null}>
        {(list.data?.students ?? []).map((s) => (
          <ListItem
            key={s.studentId}
            title={s.fullName}
            lines={[[s.admissionNumber, s.className, s.sectionName].filter(Boolean).join(' · ')]}
            onPress={() => router.push(`/(admin)/student/${encodeURIComponent(s.studentId)}` as Href)}
          />
        ))}
        {total > SIZE ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <LinkButton title="‹ Previous" disabled={page === 1} onPress={() => setPage(page - 1)} />
            <Muted>
              Page {page} of {Math.ceil(total / SIZE)}
            </Muted>
            <LinkButton title="Next ›" disabled={page * SIZE >= total} onPress={() => setPage(page + 1)} />
          </View>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
