import { useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../Icon';
import { Text } from '../Text';
import { MIN_TOUCH } from '../../theme/tokens';
import { palette, cardShadow, headerGradient } from './theme';

/** A page in the new look: the gradient header (edge to edge, behind the status bar) and the scrolling body under it. */
export function AppScreen({ header, children, onRefresh, refreshing = false, footer }: { header: ReactNode; children: ReactNode; onRefresh?: () => void; refreshing?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* the solid colour is what shows if the gradient cannot be drawn: the white text stays readable */}
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>{header}</View>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: (footer ? 0 : insets.bottom) + 16 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} colors={[palette.primary]} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

/** The header of every page but Home: an optional back button, the title and one line under it. */
export function PageHeader({ title, subtitle, back, onBack }: { title: string; subtitle?: string | null; back?: boolean; onBack?: () => void }) {
  const router = useRouter();
  return (
    <View style={styles.pageHeader}>
      {back ? (
        <Pressable onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
          <Icon name="arrow-left" size={22} color={palette.onHeader} />
        </Pressable>
      ) : null}
      <View style={styles.flex}>
        <Text variant="title" color={palette.onHeader} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" color={palette.onHeader}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function Panel({ style, ...rest }: ViewProps & { style?: StyleProp<ViewStyle> }) {
  return <View {...rest} style={[styles.panel, style]} />;
}

/** One line of a tab menu. Without onPress it is information only, and looks it. */
export function MenuRow({ title, subtitle, icon, color, onPress }: { title: string; subtitle: string; icon: IconName; color: string; onPress?: () => void }) {
  const row = (
    <Panel style={styles.menuRow}>
      <View style={[styles.menuIcon, { backgroundColor: onPress ? color : palette.grey }]}>
        <Icon name={icon} size={20} color={palette.onHeader} />
      </View>
      <View style={styles.flex}>
        <Text variant="body" weight="semibold" color={palette.ink}>
          {title}
        </Text>
        <Text variant="small" color={palette.muted}>
          {subtitle}
        </Text>
      </View>
      {onPress ? <Icon name="chevron-right" size={20} color={palette.muted} /> : null}
    </Panel>
  );
  if (!onPress) return row;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${subtitle}`} onPress={onPress} style={({ pressed }) => (pressed ? styles.pressed : null)}>
      {row}
    </Pressable>
  );
}

/** While a form is open, the phone's back button closes the form instead of leaving the screen. */
export function useCloseOnBack(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [open, close]);
}

/** "Are you sure?" before anything that cannot be taken back. */
export function confirm(title: string, message: string, action: string, onYes: () => void) {
  Alert.alert(title, message, [
    { text: 'Keep', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onYes },
  ]);
}

const styles = StyleSheet.create({
  footer: { backgroundColor: palette.surface, paddingHorizontal: 16, paddingTop: 10, gap: 8, ...cardShadow },
  screen: { flex: 1, backgroundColor: palette.background },
  header: {
    backgroundColor: palette.headerStart,
    backgroundImage: headerGradient,
    paddingHorizontal: 20,
    paddingBottom: 18,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  body: { padding: 16, gap: 12, flexGrow: 1 },
  pageHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: MIN_TOUCH },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  panel: { backgroundColor: palette.surface, borderRadius: 20, padding: 14, ...cardShadow },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  menuIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
