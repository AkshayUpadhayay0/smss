import { useRootNavigationState, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { useSession } from '../src/auth/session';
import type { AppRole } from '../src/auth/roles';

const HOMES: Record<AppRole, Href> = {
  STUDENT: '/(student)/(tabs)',
  TEACHER: '/(teacher)/(tabs)',
  DRIVER: '/(driver)',
  SCHOOL_ADMIN: '/(admin)' as Href,
  ADMISSION_STAFF: '/(admin)' as Href,
  // a parent always lands on the family screen, even with one child
  GUARDIAN: '/(family)/(tabs)' as Href,
  UNSUPPORTED: '/unsupported',
};

/**
 * The anchor route. Whenever a guard in the root layout closes (sign-in, sign-out, first-login lock, ...), the router lands here and this
 * sends the user to the one place their state allows. All role logic comes from useSession (which uses src/auth/roles.ts).
 *
 * Not `<Redirect>`: after sign-in this screen is rendered while the router is still swapping the guarded screens, a redirect sent at that
 * moment is dropped, and nothing renders this screen again to resend it (the app stayed blank until it was restarted). So it is sent again
 * each time the router's state changes, until this screen is left.
 */
export default function Index() {
  const { status, role, needsPasswordChange } = useSession();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  let href: Href | null = null;
  if (status === 'signedOut') href = '/welcome' as Href;
  else if (status === 'signedIn') href = needsPasswordChange ? '/change-password' : HOMES[role ?? 'UNSUPPORTED'];

  useEffect(() => {
    if (href) router.replace(href);
  }, [href, router, navigationState]);

  return null;
}
