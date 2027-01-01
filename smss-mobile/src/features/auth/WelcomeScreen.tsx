import { Redirect, useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../../auth/session';
import { Icon, type IconName } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { Text } from '../../components/Text';

// the design's picture: the school in the middle, one round badge per kind of work around it
const BADGES: { icon: IconName; color: string; x: number; y: number }[] = [
  { icon: 'book-open', color: '#6D28D9', x: 121, y: 0 },
  { icon: 'monitor', color: '#047857', x: 213, y: 44 },
  { icon: 'truck', color: '#B45309', x: 236, y: 144 },
  { icon: 'dollar-sign', color: '#0E7490', x: 172, y: 224 },
  { icon: 'user-plus', color: '#BE185D', x: 70, y: 224 },
  { icon: 'shield', color: '#1D4ED8', x: 6, y: 144 },
  { icon: 'star', color: '#B91C1C', x: 29, y: 44 },
];

export function WelcomeScreen() {
  const { status } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  if (status !== 'signedOut') return <Redirect href="/" />;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]} bounces={false}>
        <StatusBar style="light" />
        <Text variant="heading" weight="bold" color={palette.onHeader}>
          SMSS
        </Text>
        <View style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.halo} />
          <View style={styles.school}>
            <Icon name="home" size={48} color="#6D28D9" />
          </View>
          {BADGES.map((b) => (
            <View key={b.icon} style={[styles.badge, { backgroundColor: b.color, left: b.x, top: b.y }]}>
              <Icon name={b.icon} size={24} color={palette.onHeader} />
            </View>
          ))}
        </View>
        <Text variant="display" color={palette.onHeader} accessibilityRole="header" style={styles.center}>
          Welcome to your school
        </Text>
        <Text color={palette.onHeader} style={styles.center}>
          One app for students, guardians, staff and the principal.
        </Text>
        <View style={styles.spacer} />
        <Pressable accessibilityRole="button" onPress={() => router.push('/role' as Href)} style={({ pressed }) => [styles.start, pressed && styles.pressed]}>
          <Text variant="heading" weight="bold" color={palette.headerStart}>
            Get started
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#4C1D95', backgroundImage: 'linear-gradient(160deg, #1E1B4B 0%, #4C1D95 45%, #BE185D 100%)' },
  body: { flexGrow: 1, paddingHorizontal: 28, gap: 14, alignItems: 'center' },
  art: { width: 298, height: 282, marginTop: 24, marginBottom: 12 },
  halo: { position: 'absolute', left: 31, top: 23, width: 236, height: 236, borderRadius: 118, backgroundColor: 'rgba(255,255,255,0.14)' },
  school: { position: 'absolute', left: 89, top: 81, width: 120, height: 120, borderRadius: 60, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  spacer: { flexGrow: 1, minHeight: 8 },
  start: { alignSelf: 'stretch', minHeight: 56, borderRadius: 18, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85 },
});
