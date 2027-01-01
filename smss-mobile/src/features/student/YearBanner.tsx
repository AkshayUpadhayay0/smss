import { StyleSheet } from 'react-native';
import { Card } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { colors } from '../../theme/tokens';
import { useStudentYear } from './queries';
import { yearLine } from './year';

/** On every student screen: the year shown, or in words that the student is not enrolled in the current year yet. */
export function YearBanner({ warningOnly }: { warningOnly?: boolean }) {
  const line = yearLine(useStudentYear().data);
  // warningOnly: the page header already names the year
  if (!line || (warningOnly && !line.warning)) return null;
  if (!line.warning) return <Text variant="small">{line.text}</Text>;
  return (
    <Card style={styles.banner} accessibilityRole="alert">
      <Icon name="info" size={18} color={colors.warningText} />
      <Text variant="small" color={colors.warningText} style={{ flex: 1 }}>
        {line.text}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.warningTint, borderColor: colors.warningTint },
});
