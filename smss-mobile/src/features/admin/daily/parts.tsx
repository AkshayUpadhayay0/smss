import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { messageOf } from '../../../api/errors';
import { Input } from '../../../components/Input';
import { Text } from '../../../components/Text';
import { formatTime } from '../../../lib/dates';
import { MIN_TOUCH } from '../../../theme/tokens';
import { palette } from '../../../components/look/theme';

/** A write: everything the admin has on screen is read again afterwards, so no list or tile stays stale. */
export function useAdminAction<V, R>(run: (v: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => client.invalidateQueries({ queryKey: ['admin'] }) });
}

export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Text variant="label" color={palette.red} accessibilityRole="alert" accessibilityLiveRegion="polite">
      {typeof error === 'string' ? error : messageOf(error)}
    </Text>
  );
}

export function Muted({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="small" color={palette.muted}>
      {children}
    </Text>
  );
}

/** A small action inside a card (Edit, Delete, Approve ...). */
export function LinkButton({ title, onPress, color = palette.primary, disabled }: { title: string; onPress: () => void; color?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={[styles.link, disabled && { opacity: 0.5 }]}>
      <Text variant="label" color={color} weight="bold">
        {title}
      </Text>
    </Pressable>
  );
}

/** "HH:mm". The Android clock dialog; elsewhere typed. */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  if (Platform.OS !== 'android') return <Input label={label} placeholder="HH:mm" maxLength={5} value={value} onChangeText={onChange} />;
  const open = () => {
    const [h, m] = (value || '09:00').split(':').map(Number);
    DateTimePickerAndroid.open({
      value: new Date(2000, 0, 1, h, m),
      mode: 'time',
      onChange: (event, date) => {
        if (event.type === 'set' && date) onChange(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
      },
    });
  };
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatTime(value) : 'not set'}`} style={styles.time}>
        <Text variant="body">{value ? formatTime(value) : 'Select a time'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: 4 },
  time: { minHeight: 50, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: '#8F89AB', backgroundColor: palette.surface },
});
