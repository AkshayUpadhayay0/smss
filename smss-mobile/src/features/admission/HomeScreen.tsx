import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { getUnreadCount } from '../../api/adminDaily';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { headerGradient, palette } from '../../components/look/theme';
import { AppScreen, MenuRow, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { formatFull } from '../../lib/dates';
import { initials } from '../../lib/format';
import { MIN_TOUCH } from '../../theme/tokens';
import { Muted } from '../admin/daily/parts';
import { STATUS_LABEL } from '../admin/people/AdmissionsScreens';
import { ListItem } from '../admin/people/parts';
import { useAdmissionSummary } from '../admin/queries';
import { useIsOpen } from '../lock/queries';

const heading = (text: string) => (
  <Text variant="heading" color={palette.ink} accessibilityRole="header">
    {text}
  </Text>
);

function Header() {
  const router = useRouter();
  const open = useIsOpen();
  const name = useSession().user?.displayName ?? '';
  const unread = useQuery({ queryKey: ['admin', 'unread'], queryFn: getUnreadCount, enabled: open('NOTICES') }).data?.count ?? 0;
  return (
    <View style={styles.header}>
      <Pressable onPress={() => router.push('/(admin)/profile' as Href)} accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.who}>
        <View style={styles.avatar}>
          <Text variant="heading" color={palette.primary}>
            {initials(name)}
          </Text>
        </View>
        <View style={styles.flex}>
          <Text variant="title" color={palette.onHeader} numberOfLines={1}>
            Hello, {name.trim().split(/\s+/)[0] || 'there'}
          </Text>
          <Text variant="small" color={palette.onHeader}>
            Admission Staff
          </Text>
        </View>
      </Pressable>
      {open('NOTICES') ? (
        <Pressable onPress={() => router.push('/(admin)/my-notices' as Href)} accessibilityRole="button" accessibilityLabel={unread ? `My notices, ${unread} unread` : 'My notices'} style={styles.bell}>
          <Icon name="bell" size={22} color={palette.onHeader} />
          {unread ? (
            <View style={styles.badge}>
              <Text variant="tab" color={palette.onHeader}>
                {unread > 9 ? '9+' : unread}
              </Text>
            </View>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The Admission Staff home: the web's Admission dashboard (GET /api/AdmissionDashboard/summary). A part the server could not load is a dash, never a zero. */
export function AdmissionHome() {
  const router = useRouter();
  const open = useIsOpen();
  const summary = useAdmissionSummary();
  const d = summary.data;
  const students = open('STUDENTS');
  const go = (to: string) => () => router.push(to as Href);
  const has = (part: string) => !d?.partsUnavailable.includes(part);

  return (
    <AppScreen header={<Header />} onRefresh={() => void summary.refetch()} refreshing={summary.isRefetching}>
      <QueryState loading={summary.isPending} error={summary.error} onRetry={() => void summary.refetch()} skeletons={4}>
        {d ? (
          <>
            <View style={styles.tiles}>
              {[
                { label: 'Applications', value: d.totalApplications, color: palette.violet, to: '/(admin)/admissions' },
                { label: 'New this week', value: d.newThisWeek, color: palette.blue, to: '/(admin)/admissions' },
                { label: 'Missing docs', value: d.missingDocumentsCount, color: palette.red, to: '/(admin)/pending-documents' },
              ].map((t) => (
                <Pressable key={t.label} style={[styles.tile, { backgroundColor: t.color }]} disabled={!students} accessibilityRole="button" accessibilityLabel={`${t.label}: ${t.value ?? 'unavailable'}`} onPress={go(t.to)}>
                  <Text variant="display" color={palette.onHeader}>
                    {t.value ?? '—'}
                  </Text>
                  <Text variant="tab" color={palette.onHeader} style={styles.centre}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {students ? <Button title="New application" icon="plus" style={styles.primary} onPress={go('/(admin)/admission-form')} /> : null}

            <Panel style={{ gap: 10 }}>
              {heading('Applications by status')}
              {has('applications') ? (
                d.byStatus.map((s) => (
                  <View key={s.statusName} style={styles.status} accessible accessibilityLabel={`${STATUS_LABEL[s.statusName]}: ${s.count}`}>
                    <Text variant="label" color={palette.ink} style={styles.flex}>
                      {STATUS_LABEL[s.statusName]}
                    </Text>
                    <Text variant="label" color={palette.ink}>
                      {s.count}
                    </Text>
                  </View>
                ))
              ) : (
                <Muted>Unavailable just now.</Muted>
              )}
            </Panel>

            {students ? (
              <>
                {heading('Missing documents')}
                {!has('documents') ? <Muted>Unavailable just now.</Muted> : null}
                {has('documents') && d.missingDocuments.length === 0 ? <Muted>No enrolled student is missing a required document.</Muted> : null}
                {d.missingDocuments.map((s) => (
                  <MenuRow
                    key={s.studentId}
                    title={s.fullName}
                    subtitle={`${[s.admissionNumber, s.className, s.sectionName].filter(Boolean).join(' · ')} · ${s.missing.join(', ')}`}
                    icon="file-text"
                    color={palette.red}
                    onPress={go(`/(admin)/student/${encodeURIComponent(s.studentId)}`)}
                  />
                ))}

                {heading('Applications missing documents')}
                {!has('applicationDocuments') ? <Muted>Unavailable just now.</Muted> : null}
                {has('applicationDocuments') && d.applicationsMissingDocuments.length === 0 ? <Muted>Every open application has its required documents.</Muted> : null}
                {d.applicationsMissingDocuments.map((a) => (
                  <ListItem key={a.admissionId} title={a.applicantFullName} lines={[a.applicationNumber, `Missing: ${a.missingDocuments.join(', ')}`]} onPress={go(`/(admin)/admission/${a.admissionId}`)} />
                ))}

                {heading('Last 10 applications')}
                {!has('applications') ? <Muted>Unavailable just now.</Muted> : null}
                {has('applications') && d.recentApplications.length === 0 ? <Muted>No applications yet.</Muted> : null}
                {d.recentApplications.map((a) => (
                  <ListItem
                    key={a.admissionId}
                    title={a.applicantFullName}
                    lines={[[a.applicationNumber, a.appliedClassName, formatFull(a.applicationDate.slice(0, 10))].filter(Boolean).join(' · ')]}
                    right={STATUS_LABEL[a.statusName]}
                    onPress={go(`/(admin)/admission/${a.admissionId}`)}
                  />
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: MIN_TOUCH },
  avatar: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  bell: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: palette.red, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  centre: { textAlign: 'center' },
  primary: { minHeight: 52, borderRadius: 17, borderWidth: 0, backgroundColor: palette.headerStart, backgroundImage: headerGradient },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
