import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type RefAttributes } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView as NativeWebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';
import { getLiveBoard, type LiveDriver } from '../../../api/adminDaily';
import { QueryState } from '../../../components/QueryState';
import { Text } from '../../../components/Text';
import { MAP_CONFIG } from '../../../config/map';
import { buildUpdateScript } from '../../student/bus/busView';
import { buildMapPage } from '../../student/bus/mapPage';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { Muted } from './parts';
import { ageText } from './rules';

const WebView = NativeWebView as unknown as ComponentType<WebViewProps & RefAttributes<NativeWebView>>;

const PAGE = buildMapPage({
  tileUrl: MAP_CONFIG.tileUrl,
  attribution: MAP_CONFIG.attribution,
  center: MAP_CONFIG.defaultCenter,
  zoom: MAP_CONFIG.defaultZoom,
  maxZoom: MAP_CONFIG.maxZoom,
  focusZoom: MAP_CONFIG.focusZoom,
});

const STATE = { LIVE: 'Live', STALE: 'Last known', OFFLINE: 'Offline' } as const;

// an offline bus still has a last position: the map draws it as "last known", never as live
const points = (items: LiveDriver[]) =>
  items.flatMap((d) =>
    d.latitude === null || d.longitude === null
      ? []
      : [{ id: d.driverId, name: d.driverName, label: d.vehicleLabel, lat: d.latitude, lng: d.longitude, status: d.status === 'LIVE' ? ('LIVE' as const) : ('STALE' as const) }],
  );

export function AdminLive() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  // asked again only while the screen is open and in front
  const board = useQuery({ queryKey: ['admin', 'live'], queryFn: getLiveBoard, refetchInterval: focused ? MAP_CONFIG.pollSeconds * 1000 : false });
  const items = useMemo(() => board.data?.items ?? [], [board.data]);
  const script = useMemo(() => buildUpdateScript(points(items)), [items]);
  const web = useRef<NativeWebView>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) web.current?.injectJavaScript(script);
  }, [script, ready]);

  // the only link on the map is the OpenStreetMap credit: it opens in the browser
  const onShouldStart = (r: WebViewNavigation) => {
    if (r.url === 'about:blank' || r.url.startsWith(MAP_CONFIG.baseUrl)) return true;
    if (/^https:\/\//i.test(r.url)) void Linking.openURL(r.url);
    return false;
  };
  const c = board.data?.counts;

  return (
    <AppScreen header={<PageHeader back title="Live Dashboard" subtitle={c ? `${c.live} live · ${c.stale} last known · ${c.offline} offline` : 'Vehicles on duty'} />} onRefresh={() => void board.refetch()}>
      <QueryState loading={board.isPending} error={board.data ? null : board.error} onRetry={() => void board.refetch()} empty={board.data && items.length === 0 ? { title: 'No vehicle is on duty', icon: 'truck' } : null}>
        <View style={styles.map} accessible accessibilityLabel="Map of the school vehicles on duty">
          <WebView
            ref={web}
            source={{ html: PAGE, baseUrl: MAP_CONFIG.baseUrl }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled={false}
            setSupportMultipleWindows={false}
            scrollEnabled={false}
            onLoadEnd={() => setReady(true)}
            onShouldStartLoadWithRequest={onShouldStart}
            androidLayerType="hardware"
          />
        </View>
        {board.error ? <Muted>The positions could not be updated. Showing the last ones received.</Muted> : null}
        {items.map((d) => (
          <Panel key={d.driverId} style={{ gap: 4 }}>
            <Text variant="body" weight="bold" color={palette.ink}>
              {d.vehicleLabel} · {d.driverName}
            </Text>
            <Muted>
              {[d.vehiclePlate, d.areas.join(', ')].filter(Boolean).join(' · ')}
            </Muted>
            <Muted>
              {STATE[d.status]} · updated {ageText(d.ageSeconds)}
              {d.status === 'LIVE' && d.speedKmh !== null ? ` · ${Math.round(d.speedKmh)} km/h` : ''}
            </Muted>
          </Panel>
        ))}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({ map: { height: 320, borderRadius: 20, overflow: 'hidden', backgroundColor: palette.divider } });
