import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { messageOf } from '../../api/errors';
import { Button } from '../../components/Button';
import type { IconName } from '../../components/Icon';
import { Icon } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { PageHeader, Panel } from '../../components/look/ui';
import { Text } from '../../components/Text';
import { openFile } from '../../lib/attachments';
import { useCurrentChild } from './queries';
import { useChildId } from './source';

/** The header of a student page: back always ends up on Home, also from a tab. */
export function StudentHeader({ title, subtitle }: { title: string; subtitle?: string | null }) {
  const router = useRouter();
  return <PageHeader back title={title} subtitle={subtitle} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}

/** "fees" -> "My fees", or "Aarav's fees" when a guardian has a child open. */
export function useTitle(): (what: string) => string {
  const id = useChildId();
  const first = useCurrentChild()?.fullName.trim().split(/\s+/)[0];
  return (what) => (!id ? `My ${what}` : first ? `${first}'s ${what}` : what.charAt(0).toUpperCase() + what.slice(1));
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="heading" weight="bold" color={palette.ink} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** "Nothing here yet", inside a card. */
export function EmptyPanel({ title, message }: { title: string; message?: string }) {
  return (
    <Panel style={{ gap: 2 }}>
      <Text variant="body" weight="semibold" color={palette.ink}>
        {title}
      </Text>
      {message ? (
        <Text variant="small" color={palette.muted}>
          {message}
        </Text>
      ) : null}
    </Panel>
  );
}

/** One card line: a number or icon tile, a title, a line under it and something at the right. */
export function Line({ lead, icon, color = palette.tint, title, subtitle, right, onPress, children }: {
  lead?: string | number;
  icon?: IconName;
  color?: string;
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const card = (
    <Panel style={styles.line}>
      <View style={styles.row}>
        {lead !== undefined || icon ? (
          <View style={[styles.tile, { backgroundColor: color }]}>
            {icon ? (
              <Icon name={icon} size={20} color={palette.onHeader} />
            ) : (
              <Text variant="label" weight="bold" color={palette.primary}>
                {lead}
              </Text>
            )}
          </View>
        ) : null}
        <View style={styles.flex}>
          <Text variant="body" weight="semibold" color={palette.ink}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="small" color={palette.muted}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {/* a Chip aligns itself to the start: the wrapper keeps it centred in the row */}
        {right ? <View>{right}</View> : null}
      </View>
      {children}
    </Panel>
  );
  if (!onPress) return card;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title} onPress={onPress}>
      {card}
    </Pressable>
  );
}

/** Downloads a private file with the signed-in request and hands it to the share sheet. */
export function DownloadButton({ title, path, fileName }: { title: string; path: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await openFile(path, fileName);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Button title={title} icon="download" onPress={download} loading={busy} />
      {error ? (
        <Text variant="small" color={palette.red} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
});
