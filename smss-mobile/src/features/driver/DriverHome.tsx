import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { ApiError, messageOf } from '../../api/errors';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Icon } from '../../components/Icon';
import { headerGradient, palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { initials } from '../../lib/format';
import { colors, MIN_TOUCH, spacing } from '../../theme/tokens';
import { PlanNote } from '../lock/components';
import { useIsOpen } from '../lock/queries';
import { onLockRefusal } from '../lock/refresh';
import { STOP_MESSAGES } from './copy';
import { onSessionEnded, useSession } from '../../auth/session';
import { abandonDuty, endDuty, pauseForLock, resumeAfterLock, startDuty, stopSharing } from './duty';
import { deriveDutyView, dutyActions, formatClock, lastSentText, startBlockedMessage, STATUS_HELP, STATUS_TEXT, type DutyStatus } from './dutyView';
import { dutyStore } from './nativeStore';
import { canShareLocation, gateFor } from './permissions';
import { androidApi } from './permissionsNative';
import { dropText, pickupText } from '../../lib/busTimes';
import { driverKeys, useDisclosureAccepted, useDriverMe, usePermissions, useServiceRunning, useStoppedReason } from './queries';
import { setupSkipped } from './setupState';

// If the login ends by itself while the driver app is loaded (refresh token revoked), stop sharing too: no tracking for a signed-out phone.
onSessionEnded(abandonDuty);

// The on-duty panel takes the colour of what the SERVER last heard. White text on all three is >= 4.5:1.
const STATUS_COLOR: Record<DutyStatus, string> = { LIVE: palette.green, STALE: palette.amber, OFFLINE: palette.grey };

export function DriverHome() {
  const router = useRouter();
  const { user } = useSession();
  const qc = useQueryClient();
  const tracking = useIsOpen()('LIVE_TRACKING');
  const me = useDriverMe();
  const running = useServiceRunning();
  const stopped = useStoppedReason();
  const perms = usePermissions();
  const disclosure = useDisclosureAccepted();
  const [busy, setBusy] = useState<'start' | 'end' | null>(null);

  const d = me.data;
  const serverOnDuty = !!d?.duty.onDuty;
  const serviceRunning = !!running.data;
  const view = deriveDutyView({ serverOnDuty, serviceRunning, stopped: stopped.data ?? null });
  const actions = dutyActions(view, tracking);
  const gate = disclosure.data !== undefined && perms.data ? gateFor(disclosure.data, perms.data, androidApi) : null;
  const canShare = !!perms.data && canShareLocation(perms.data, androidApi);

  // The server says off duty but the service still runs (the school ended it, or a previous run left it): stop it so nothing keeps sending.
  useEffect(() => {
    if (d && !d.duty.onDuty && serviceRunning && busy === null) {
      void stopSharing().then(() => qc.invalidateQueries({ queryKey: driverKeys.sharing }));
    }
  }, [d, serviceRunning, busy, qc]);

  // Live Tracking was locked: stop sending the location. The trip stays open (until the driver ends it) and its token is kept.
  useEffect(() => {
    if (!tracking && serviceRunning && busy === null) {
      void pauseForLock().then(() => qc.invalidateQueries({ queryKey: driverKeys.sharing }));
    }
  }, [tracking, serviceRunning, busy, qc]);

  // Open again while that trip is still running: carry on without a tap. Waits until the phone has said the service is off and location is allowed.
  const idle = running.data === false;
  useEffect(() => {
    if (tracking && idle && serverOnDuty && canShare && busy === null) {
      void resumeAfterLock().then((resumed) => (resumed ? qc.invalidateQueries({ queryKey: driverKeys.sharing }) : undefined));
    }
  }, [tracking, idle, serverOnDuty, canShare, busy, qc]);

  const refreshAll = async () => {
    await Promise.all([me.refetch(), running.refetch(), stopped.refetch(), perms.refetch()]);
  };

  // First run: the disclosure comes first, before any permission prompt. "Not now" skips it for this run only.
  if (tracking && disclosure.data === false && !setupSkipped()) return <Redirect href={'/(driver)/disclosure' as Href} />;

  async function onStart() {
    setBusy('start');
    try {
      await startDuty();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'FEATURE_LOCKED') onLockRefusal(qc, e); // locked while the app was open: the button goes away
      else Alert.alert('Could not start duty', messageOf(e)); // the server's own words for a 409 ("No vehicle is assigned to you...")
    } finally {
      await refreshAll();
      setBusy(null);
    }
  }

  function onEnd() {
    Alert.alert('End duty?', 'Your school will stop seeing this vehicle until you start duty again.', [
      { text: 'Keep sharing', style: 'cancel' },
      {
        text: 'End duty',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusy('end');
            try {
              const { serverEnded } = await endDuty();
              if (!serverEnded) {
                Alert.alert('Duty ended on this phone', 'Sharing has stopped, but your school could not be told right now. They will see your vehicle go offline.');
              }
            } finally {
              await refreshAll();
              setBusy(null);
            }
          })();
        },
      },
    ]);
  }

  async function onAcknowledge() {
    await dutyStore.clearStopped();
    await qc.invalidateQueries({ queryKey: driverKeys.stopped });
  }

  const blockedMessage = startBlockedMessage(d, perms.data ?? null, androidApi);
  const onDutyView = view.kind === 'SHARING' || view.kind === 'NOT_SHARING';
  const since = formatClock(d?.duty.startedAt);
  // Green only while this phone is really sending: a stopped or locked phone is never shown as live.
  const liveStatus = tracking && view.kind === 'SHARING' ? (d?.duty.status ?? null) : null;
  const dutyColor = liveStatus ? STATUS_COLOR[liveStatus] : palette.grey;
  const name = user?.displayName ?? '';

  const header = (
    <Pressable onPress={() => router.push('/(driver)/profile' as Href)} accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.who}>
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
          Driver
        </Text>
      </View>
    </Pressable>
  );

  return (
    <AppScreen header={header} onRefresh={() => void refreshAll()} refreshing={me.isRefetching && busy === null}>
      <QueryState loading={me.isPending} error={me.error} onRetry={() => void me.refetch()} skeletons={3}>
        {d ? (
          <>
            <Panel style={{ gap: spacing.sm }}>
              <View style={styles.row}>
                <Icon name="truck" size={20} color={palette.primary} />
                <Text variant="label" weight="semibold" color={palette.ink}>
                  Your vehicle
                </Text>
              </View>
              {d.vehicle ? (
                <>
                  <Text variant="display" color={palette.ink}>
                    {d.vehicle.vehicleLabel}
                  </Text>
                  <Text variant="body" color={palette.muted}>
                    {d.vehicle.vehiclePlate}
                  </Text>
                  {!d.vehicle.isActive ? <Chip label="Vehicle inactive" tone="warning" icon="alert-circle" /> : null}
                </>
              ) : (
                <Text variant="body">No vehicle is assigned to you yet. Ask your school to assign one.</Text>
              )}
              <View style={styles.divider} />
              <View style={styles.row}>
                <Icon name="map-pin" size={18} color={palette.primary} />
                <Text variant="label" weight="semibold" color={palette.ink}>
                  Your areas
                </Text>
              </View>
              {d.areas.length ? (
                d.areas.map((a) => {
                  const pickup = pickupText(a.morningPickupTime);
                  const drop = dropText(a.afternoonDropTime);
                  return (
                    <View key={a.areaId} style={{ gap: 6 }}>
                      <Text variant="body" weight="semibold" color={palette.ink}>
                        {a.areaName}
                      </Text>
                      {pickup || drop ? (
                        <View style={styles.times}>
                          {pickup ? <Chip label={pickup} tone="primary" /> : null}
                          {drop ? <Chip label={drop} tone="warning" /> : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              ) : (
                <Text variant="body">No areas assigned.</Text>
              )}
            </Panel>

            <Panel style={[{ gap: spacing.sm }, onDutyView && { backgroundColor: dutyColor }]} accessibilityLiveRegion="polite">
              <View style={styles.row}>
                <Icon name="clock" size={20} color={onDutyView ? palette.onHeader : palette.primary} />
                <Text variant="label" weight="semibold" color={onDutyView ? palette.onHeader : palette.ink} style={styles.flex}>
                  Duty
                </Text>
                <Chip label={onDutyView ? (liveStatus ? STATUS_TEXT[liveStatus] : 'On duty') : 'Off duty'} tone={onDutyView ? 'neutral' : 'primary'} icon={onDutyView ? 'radio' : 'moon'} />
              </View>

              {view.kind === 'OFF' ? <Text variant="body">You are off duty. Your school cannot see this vehicle.</Text> : null}

              {onDutyView ? (
                <>
                  <Text variant="title" color={palette.onHeader}>
                    {since ? `On duty since ${since}` : 'On duty'}
                  </Text>
                  <Text variant="small" color={palette.onHeader}>
                    {tracking
                      ? `${liveStatus ? `${STATUS_HELP[liveStatus]} ` : ''}${lastSentText(d.duty.lastSentAgeSeconds)}.`
                      : 'This phone is not sending its location. End your duty when you finish.'}
                  </Text>
                </>
              ) : null}

              {actions.resume ? (
                <View style={styles.notice} accessibilityRole="alert">
                  <Text variant="label" weight="semibold" color={colors.warningText}>
                    Location sharing stopped. Resume?
                  </Text>
                  <Text variant="small" color={colors.warningText}>
                    Your duty is still open, but this phone is not sending its location (the app or phone may have restarted).
                  </Text>
                </View>
              ) : null}

              {view.kind === 'ENDED' ? (
                <View style={styles.notice} accessibilityRole="alert">
                  <Text variant="label" weight="semibold" color={colors.warningText}>
                    Duty ended
                  </Text>
                  <Text variant="small" color={colors.warningText}>
                    {STOP_MESSAGES[view.reason]}
                  </Text>
                  <Button title="OK" variant="secondary" onPress={() => void onAcknowledge()} />
                </View>
              ) : null}
            </Panel>

            {actions.resume ? (
              <Button title="Resume sharing" icon="play" loading={busy === 'start'} disabled={busy !== null || !canShare} onPress={() => void onStart()} />
            ) : null}
            {actions.end ? <Button title="End duty" icon="square" variant="danger" loading={busy === 'end'} disabled={busy !== null} onPress={onEnd} /> : null}
            {actions.start ? (
              <View style={{ gap: spacing.sm }}>
                <Button
                  style={styles.start}
                  title="Mark today's attendance"
                  icon="check-circle"
                  loading={busy === 'start'}
                  disabled={busy !== null || blockedMessage !== null}
                  onPress={() => void onStart()}
                />
                {blockedMessage ? (
                  <Text variant="small" color={colors.warningText} accessibilityRole="alert">
                    {blockedMessage}
                  </Text>
                ) : (
                  <Text variant="small">{"Starts your duty and shares this vehicle's location until you tap End duty."}</Text>
                )}
              </View>
            ) : null}

            {!actions.setup ? (
              actions.end ? null : <PlanNote title="No trips to start" message="Live tracking is not part of your school's current plan." />
            ) : gate && gate !== 'ready' ? (
              <Button
                title="Set up location sharing"
                icon="settings"
                variant="secondary"
                onPress={() => router.push((gate === 'disclosure' ? '/(driver)/disclosure' : '/(driver)/permissions') as Href)}
              />
            ) : (
              <Button title="Battery settings help" icon="battery-charging" variant="ghost" onPress={() => router.push('/(driver)/battery' as Href)} />
            )}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, gap: 2 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: MIN_TOUCH },
  avatar: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: palette.divider, marginVertical: 4 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  start: { minHeight: 58, borderRadius: 19, borderWidth: 0, backgroundColor: palette.headerStart, backgroundImage: headerGradient },
  notice: { backgroundColor: colors.warningTint, borderRadius: 12, padding: spacing.md, gap: spacing.sm },
});
