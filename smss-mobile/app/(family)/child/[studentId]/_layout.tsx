import { Stack, useLocalSearchParams } from 'expo-router';
import { SourceContext } from '../../../../src/features/student/source';

// A child of the signed-in guardian: the student screens, showing that child (read only). The server refuses a child that is not theirs.
export default function ChildLayout() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  return (
    <SourceContext.Provider value={{ studentId: String(studentId) }}>
      <Stack screenOptions={{ headerShown: false }} />
    </SourceContext.Provider>
  );
}
