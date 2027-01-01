import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messageOf } from '../../api/errors';
import { useSession } from '../../auth/session';
import { env } from '../../config/env';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { palette } from '../../components/look/theme';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { Segmented } from '../../components/Segmented';
import { Text } from '../../components/Text';
import { FORGOT_PATH, webPageUrl } from '../../lib/webLinks';
import { MIN_TOUCH } from '../../theme/tokens';
import { whoOf } from './rules';

export function SignInScreen() {
  const { signIn, status } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const who = whoOf(useLocalSearchParams<{ who?: string }>().who);
  const parentUrl = webPageUrl(env.privacyPolicyUrl, FORGOT_PATH);
  const [asParent, setAsParent] = useState(false);
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Once signed in, this screen no longer applies: hand over to the anchor route, which sends the user to the right place (change password / their app).
  if (status !== 'signedOut' && status !== 'loading') return <Redirect href="/" />;

  const guardian = who?.key === 'student' && asParent;
  const color = who?.color ?? palette.primary;

  async function submit() {
    if (busy) return;
    if (!loginId.trim() || !password) {
      setError('Enter your login ID and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(loginId, password);
      // The root layout's guards take over from here.
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[styles.header, { paddingTop: insets.top + 16, backgroundColor: color, backgroundImage: who?.gradient ?? 'linear-gradient(150deg, #4C1D95, #6D28D9)' }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.back}>
            <Icon name="arrow-left" size={22} color={palette.onHeader} />
          </Pressable>
          <View style={styles.tile}>
            <Icon name={who?.icon ?? 'log-in'} size={36} color={palette.onHeader} />
          </View>
          <Text variant="display" color={palette.onHeader} accessibilityRole="header">
            {who?.title ?? 'Welcome back'}
          </Text>
          <Text color={palette.onHeader}>Log in to continue</Text>
        </View>

        <View style={styles.form}>
          {who?.key === 'student' ? (
            <Segmented options={[{ value: 'student', label: 'Student' }, { value: 'guardian', label: 'Guardian' }]} value={asParent ? 'guardian' : 'student'} onChange={(v) => setAsParent(v === 'guardian')} />
          ) : null}
          <Input
            label={guardian ? 'Login ID' : (who?.idLabel ?? 'Login ID')}
            hint={guardian ? 'The login ID the school sent you, not your phone number or email' : undefined}
            value={loginId}
            onChangeText={setLoginId}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            editable={!busy}
          />
          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            password
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            editable={!busy}
          />
          {error ? (
            <Text variant="small" color={palette.red} accessibilityLiveRegion="polite" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          {/* a parent resets on the website; everyone else through the school office */}
          <Pressable
            accessibilityRole={guardian && parentUrl ? 'link' : 'button'}
            onPress={() => (guardian && parentUrl ? void Linking.openURL(parentUrl).catch(() => undefined) : setHelp(true))}
            style={styles.forgot}
          >
            <Text variant="small" weight="semibold" color={color}>
              Forgot password?
            </Text>
          </Pressable>
          {help && !(guardian && parentUrl) ? (
            <Text variant="small" accessibilityLiveRegion="polite">
              Ask your school office to reset your password.
            </Text>
          ) : null}
          <Button title="Log in" icon="log-in" onPress={submit} loading={busy} style={{ backgroundColor: color, borderColor: color, minHeight: 54 }} />
        </View>

        <View style={[styles.foot, { paddingBottom: insets.bottom + 20 }]}>
          <Text variant="small" style={styles.center}>
            Problem logging in? Contact your school office.
          </Text>
          <PrivacyPolicyLink />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  scroll: { flexGrow: 1 },
  header: { paddingHorizontal: 24, paddingBottom: 28, gap: 8, borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 76, height: 76, borderRadius: 24, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 8 },
  form: { padding: 24, gap: 14 },
  forgot: { alignSelf: 'flex-end', minHeight: MIN_TOUCH, justifyContent: 'center' },
  foot: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 24, gap: 8 },
  center: { textAlign: 'center' },
});
