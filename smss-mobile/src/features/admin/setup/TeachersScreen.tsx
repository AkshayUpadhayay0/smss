import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, ListItem, Toggle, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { useYearPick, YearSelect } from './parts';

type Mode = 'assign' | 'remove' | 'history';

function Action({ yearId, section, mode, all, done }: { yearId: number; section: api.TeacherSection; mode: Mode; all: api.TeacherSection[]; done: () => void }) {
  const teachers = useLookup(['setup-eligible'], api.getEligibleTeachers, mode === 'assign');
  const history = useLookup(['setup-history', yearId, section.sectionId], () => api.getTeacherHistory(yearId, section.sectionId), mode === 'history');
  const [employee, setEmployee] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [both, setBoth] = useState(false);
  const others = employee ? all.filter((s) => s.employeeId === employee && s.sectionId !== section.sectionId).map((s) => `${s.className} - ${s.sectionName}`) : [];
  const save = useAdminAction(() =>
    mode === 'remove'
      ? api.removeClassTeacher(yearId, section.sectionId, reason.trim() || null)
      : api.assignClassTeacher({ academicYearId: yearId, sectionId: section.sectionId, employeeId: employee!, reason: reason.trim() || null, confirmMultipleSections: both }),
  );
  useCloseOnBack(true, done);
  const name = `${section.className} - ${section.sectionName}`;
  if (mode === 'history')
    return (
      <>
        <Heading>{`History: ${name}`}</Heading>
        <QueryState loading={history.isPending} error={history.error} onRetry={() => void history.refetch()}>
          {history.data?.length ? null : <Muted>No class teacher was ever assigned to this section in this year.</Muted>}
          {history.data?.map((h) => (
            <ListItem
              key={h.assignmentId}
              title={h.employeeName}
              lines={[
                `${formatFull(h.effectiveFrom)} to ${h.effectiveTo ? formatFull(h.effectiveTo) : 'now'}`,
                h.assignReason && `Assigned: ${h.assignReason}`,
                h.assignedByName && `By ${h.assignedByName}`,
                h.effectiveTo && `Ended${h.endReason ? `: ${h.endReason}` : ''}${h.endedByName ? ` (by ${h.endedByName})` : ''}`,
              ]}
            />
          ))}
        </QueryState>
        <Button title="Close" variant="ghost" onPress={done} />
      </>
    );
  return (
    <Panel style={{ gap: 12 }}>
      <Heading>{name}</Heading>
      {mode === 'assign' ? (
        <>
          <Select
            label="Teacher"
            value={employee}
            onChange={(v) => {
              setEmployee(v);
              setBoth(false);
            }}
            options={(teachers.data ?? []).map((t) => ({ value: t.employeeId, label: `${t.fullName} (${t.employeeId})` }))}
          />
          <ErrorLine error={teachers.error} />
          {teachers.data && !teachers.data.length ? <Muted>No teacher can be chosen yet. A teacher needs an Active Teaching employee record with an Active login holding the Teacher role.</Muted> : null}
          {others.length ? (
            <>
              <ErrorLine error={`Already the class teacher of ${others.join(', ')} in this year.`} />
              <Toggle label="Yes, make them class teacher of this section as well" value={both} onChange={setBoth} />
            </>
          ) : null}
        </>
      ) : (
        <Muted>{section.employeeName} will no longer be the class teacher of this section. The history keeps them.</Muted>
      )}
      <Input label="Reason (optional)" multiline maxLength={250} value={reason} onChangeText={setReason} />
      <ErrorLine error={save.error} />
      <Button
        title={mode === 'remove' ? 'Remove' : 'Save'}
        variant={mode === 'remove' ? 'danger' : 'primary'}
        disabled={mode === 'assign' && (!employee || (others.length > 0 && !both))}
        loading={save.isPending}
        onPress={() => save.mutate(undefined, { onSuccess: done })}
      />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminClassTeachers() {
  const pick = useYearPick();
  const yearId = pick.year?.academicYearId;
  const list = useLookup(['setup-class-teachers', yearId], () => api.getClassTeachers(yearId!), yearId !== undefined);
  const [open, setOpen] = useState<{ mode: Mode; section: api.TeacherSection } | null>(null);
  const sections = list.data?.sections ?? [];
  const locked = pick.year?.isClosed;
  return (
    <AppScreen header={<PageHeader back title="Class teachers" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {open && yearId !== undefined ? (
        <Action yearId={yearId} section={open.section} mode={open.mode} all={sections} done={() => setOpen(null)} />
      ) : (
        <>
          <YearSelect pick={pick} />
          {yearId === undefined ? null : (
            <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
              <Muted>
                {sections.length ? `${sections.length - (list.data?.unassignedCount ?? 0)} of ${sections.length} sections have a class teacher` : 'No section is offered in this year yet.'}
              </Muted>
              {sections.map((s) => (
                <Panel key={s.sectionId} style={{ gap: 2 }}>
                  <Heading>{`${s.className} - ${s.sectionName}`}</Heading>
                  <Muted>{s.hasClassTeacher ? `${s.employeeName}${s.effectiveFrom ? `, since ${formatFull(s.effectiveFrom)}` : ''}` : 'Not assigned'}</Muted>
                  <View style={{ flexDirection: 'row', gap: 16 }}>
                    {locked ? null : <LinkButton title={s.hasClassTeacher ? 'Change' : 'Assign'} onPress={() => setOpen({ mode: 'assign', section: s })} />}
                    {!locked && s.hasClassTeacher ? <LinkButton title="Remove" color={palette.red} onPress={() => setOpen({ mode: 'remove', section: s })} /> : null}
                    <LinkButton title="History" onPress={() => setOpen({ mode: 'history', section: s })} />
                  </View>
                </Panel>
              ))}
            </QueryState>
          )}
        </>
      )}
    </AppScreen>
  );
}
