import { StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { Text } from '../../components/Text';

/** The header of the location setup screens (disclosure and permission steps): a large icon over the title. */
export function SetupHeader({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string | null }) {
  return (
    <View style={styles.header}>
      <View style={styles.icon}>
        <Icon name={icon} size={28} color={palette.onHeader} />
      </View>
      <Text variant="title" color={palette.onHeader} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="small" color={palette.onHeader}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 6, paddingHorizontal: 4 },
  icon: { width: 58, height: 58, borderRadius: 19, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
