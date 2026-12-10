import { Redirect, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { Text } from '../../components/Text';
import { useIsOpen, useOpenFeatures } from './queries';
import type { FeatureCode } from './rules';

/** A role's screens wait for the school's list, so a locked feature is never asked for first. If the list cannot be read they open as usual. */
export function FeatureReady({ children }: { children: ReactNode }) {
  // isFetched, not isPending: a later retry of a failed read must not take the screens away again
  const ready = useOpenFeatures().isFetched;
  if (ready) return <>{children}</>;
  return (
    <Screen>
      <Skeleton height={80} />
      <Skeleton height={80} />
    </Screen>
  );
}

/** A route of one feature: while it is locked, the role's home is shown instead. */
export function OnlyOpen({ feature, home, children }: { feature: FeatureCode; home: string; children: ReactNode }) {
  const open = useIsOpen();
  return open(feature) ? <>{children}</> : <Redirect href={home as Href} />;
}

/** What a screen says when everything on it belongs to a locked feature. */
export function PlanNote({ title, message }: { title: string; message: string }) {
  return (
    <Card style={{ gap: 4 }}>
      <Text variant="heading">{title}</Text>
      <Text variant="small">{message}</Text>
    </Card>
  );
}
