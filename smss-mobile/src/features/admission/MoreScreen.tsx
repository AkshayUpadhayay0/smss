import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';
import { Text } from '../../components/Text';
import { useIsOpen } from '../lock/queries';
import type { FeatureCode } from '../lock/rules';

interface Tile {
  label: string;
  icon: IconName;
  color: string;
  to: string;
  feature?: FeatureCode;
}

const GROUPS: { title: string | null; tiles: Tile[] }[] = [
  {
    title: 'Students',
    tiles: [
      { label: 'Promotion', icon: 'trending-up', color: palette.violet, to: '/(admin)/promotion', feature: 'PROMOTION' },
      { label: 'Leaving', icon: 'log-out', color: palette.red, to: '/(admin)/student-leaving', feature: 'STUDENT_LEAVING' },
      { label: 'Change section', icon: 'repeat', color: palette.blue, to: '/(admin)/section-change', feature: 'SECTION_CHANGE' },
      { label: 'Transfer cert.', icon: 'award', color: palette.violet, to: '/(admin)/certificates', feature: 'TRANSFER_CERTIFICATES' },
    ],
  },
  {
    title: null,
    tiles: [
      { label: 'Pending docs', icon: 'file-text', color: palette.orange, to: '/(admin)/pending-documents', feature: 'STUDENTS' },
      { label: 'Add existing', icon: 'user-check', color: palette.green, to: '/(admin)/add-student', feature: 'STUDENTS' },
      { label: 'Import', icon: 'upload', color: palette.violet, to: '/(admin)/import-students', feature: 'STUDENTS' },
      { label: 'New admission', icon: 'user-plus', color: palette.pink, to: '/(admin)/admission-form', feature: 'STUDENTS' },
    ],
  },
  {
    title: 'My work',
    tiles: [
      { label: 'Calendar', icon: 'calendar', color: palette.orange, to: '/(admin)/calendar', feature: 'CALENDAR' },
      { label: 'My notices', icon: 'bell', color: palette.pink, to: '/(admin)/my-notices', feature: 'NOTICES' },
      { label: 'My leave', icon: 'clock', color: palette.green, to: '/(admin)/my-leave', feature: 'LEAVE' },
      { label: 'My profile', icon: 'user', color: palette.violet, to: '/(admin)/profile' },
    ],
  },
];

export function AdmissionMore() {
  const router = useRouter();
  const open = useIsOpen();
  return (
    <AppScreen header={<PageHeader title="More options" subtitle="Admission Staff" />}>
      {GROUPS.map((g, i) => {
        const tiles = g.tiles.filter((t) => !t.feature || open(t.feature));
        if (!tiles.length) return null;
        return (
          <View key={i} style={{ gap: 12 }}>
            {g.title ? (
              <Text variant="heading" color={palette.ink} accessibilityRole="header">
                {g.title}
              </Text>
            ) : null}
            <Panel style={styles.grid}>
              {tiles.map((t) => (
                <Pressable key={t.label} style={styles.tile} accessibilityRole="button" accessibilityLabel={t.label} onPress={() => router.push(t.to as Href)}>
                  <View style={[styles.icon, { backgroundColor: t.color }]}>
                    <Icon name={t.icon} size={24} color={palette.onHeader} />
                  </View>
                  <Text variant="tab" color={palette.ink} style={styles.label}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </Panel>
          </View>
        );
      })}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingVertical: 16, rowGap: 16 },
  tile: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  icon: { width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  label: { textAlign: 'center' },
});
