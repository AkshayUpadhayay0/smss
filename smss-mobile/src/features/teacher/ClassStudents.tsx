import { View } from 'react-native';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { ClassGate, type ClassContext } from './ClassGate';
import { useMyClass } from './queries';

function Students({ section, label, onBack }: ClassContext) {
  const myClass = useMyClass();
  const list = myClass.data?.sections.find((s) => s.sectionId === section.sectionId && s.isClassTeacher)?.students ?? [];
  return (
    <Screen
      title="Students"
      subtitle={myClass.data ? `${label} · ${list.length} ${list.length === 1 ? 'student' : 'students'}` : label}
      onBack={onBack}
      edges={['top', 'left', 'right', 'bottom']}
      onRefresh={() => void myClass.refetch()}
      refreshing={myClass.isRefetching}
    >
      <QueryState loading={myClass.isPending} error={myClass.error} onRetry={() => void myClass.refetch()} empty={list.length === 0 ? { title: 'No students in this class yet', icon: 'users' } : null}>
        {list.map((s) => (
          <Card key={s.studentId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text variant="heading" style={{ fontSize: 15 }}>
                {s.fullName}
              </Text>
              <Text variant="small">{[s.rollNumber ? `Roll ${s.rollNumber}` : 'No roll number', s.genderName].filter(Boolean).join(' · ')}</Text>
            </View>
            {s.statusName === 'Active' ? null : <Chip label={s.statusName} tone="neutral" />}
          </Card>
        ))}
      </QueryState>
    </Screen>
  );
}

export function ClassStudents({ sectionId }: { sectionId: number }) {
  return (
    <ClassGate sectionId={sectionId} title="Students">
      {(context) => <Students {...context} />}
    </ClassGate>
  );
}
