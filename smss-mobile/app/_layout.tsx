import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { PlusJakartaSans_400Regular, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { focusManager, MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Text } from '../src/components/Text';
import { Screen } from '../src/components/Screen';
import { SessionProvider, useSession } from '../src/auth/session';
import { env } from '../src/config/env';
import { ApiError } from '../src/api/errors';
import { PushBanner } from '../src/components/PushBanner';
import { IntroSplash } from '../src/components/IntroSplash';
import { onLockRefusal, refreshLocksThenFocus } from '../src/features/lock/refresh';

SplashScreen.preventAutoHideAsync().catch(() => {});

// React Query's focus = the app coming back to the foreground, so a student who opens the app the next morning sees fresh data (and the new server date).
function useAppFocus(client: QueryClient) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        focusManager.setFocused(false);
        return;
      }
      // the school's feature list first, so a screen locked while the app was away asks for nothing
      void refreshLocksThenFocus(client, () => focusManager.setFocused(AppState.currentState === 'active'));
    });
    return () => sub.remove();
  }, [client]);
}

function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: (error) => onLockRefusal(client, error) }),
    mutationCache: new MutationCache({ onError: (error) => onLockRefusal(client, error) }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Online-only app: retry a flaky network a couple of times, but never retry a definite answer (4xx).
        retry: (count, error) => !(error instanceof ApiError && error.kind !== 'network' && error.kind !== 'server') && count < 2,
      },
    },
  });
  return client;
}

function RootStack() {
  const { status, role, needsPasswordChange } = useSession();
  const signedOut = status === 'signedOut';
  // Fail closed: a route group is reachable only while its guard is true. A first-login account reaches (auth)/change-password and nothing else.
  const inApp = status === 'signedIn' && !needsPasswordChange;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="signing-out" />
      <Stack.Protected guard={signedOut || needsPasswordChange}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && role === 'STUDENT'}>
        <Stack.Screen name="(student)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && role === 'TEACHER'}>
        <Stack.Screen name="(teacher)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && role === 'DRIVER'}>
        <Stack.Screen name="(driver)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && (role === 'SCHOOL_ADMIN' || role === 'ADMISSION_STAFF')}>
        <Stack.Screen name="(admin)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && role === 'GUARDIAN'}>
        <Stack.Screen name="(family)" />
      </Stack.Protected>
      <Stack.Protected guard={inApp && role === 'UNSUPPORTED'}>
        <Stack.Screen name="unsupported" />
      </Stack.Protected>
    </Stack>
  );
}

/** Keeps the intro picture up until fonts are loaded and the stored session has been checked, and for a moment at least. */
function Gate() {
  const { status } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    // the School Admin screens (src/features/admin/theme.ts)
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const ready = (fontsLoaded || !!fontError) && status !== 'loading';

  const [introShown, setIntroShown] = useState(false);
  const onIntroShown = useCallback(() => setIntroShown(true), []);

  return (
    <>
      {ready && <RootStack />}
      {!(ready && introShown) && <IntroSplash onShown={onIntroShown} />}
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(makeQueryClient);
  useAppFocus(queryClient);

  // A missing / non-HTTPS API URL is a build mistake: say so plainly instead of failing on the first request.
  let configError: string | null = null;
  try {
    void env.apiBaseUrl;
  } catch (e) {
    configError = e instanceof Error ? e.message : 'The app is not configured.';
  }
  useEffect(() => {
    if (configError) SplashScreen.hideAsync().catch(() => {});
  }, [configError]);
  if (configError) {
    return (
      <Screen title="Configuration error">
        <Text>{configError}</Text>
      </Screen>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
        <PushBanner />
      </SessionProvider>
    </QueryClientProvider>
  );
}
