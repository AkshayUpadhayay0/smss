import { useMutation } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { ApiError, messageOf } from '../../api/errors';
import * as api from '../../api/register';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel, useCloseOnBack } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { Select } from '../../components/Select';
import { Text } from '../../components/Text';
import { CONTACT_TYPES, emptyForm, registerErrors, serverErrors, startYears, toRegistration, type RegisterForm } from './rules';

function Switcher({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.switch}>
      <Text variant="label" style={styles.flex}>
        {label}
      </Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: palette.primary }} />
    </View>
  );
}

const Problem = ({ error }: { error: unknown }) =>
  error ? (
    <Text variant="small" color={palette.red} accessibilityRole="alert">
      {messageOf(error)}
    </Text>
  ) : null;

/** The 6-digit code from the email. A right one creates the school. */
function CodeStep({ sent, onSent, onDone }: { sent: api.CodeSent; onSent: (s: api.CodeSent) => void; onDone: (v: api.Verified) => void }) {
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(sent.resendAfterSeconds);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const verify = useMutation({ mutationFn: () => api.verifyRegistration(sent.requestToken, code.trim()), onSuccess: onDone });
  const resend = useMutation({
    mutationFn: () => api.resendRegistrationCode(sent.requestToken),
    onSuccess: (next) => {
      setCode('');
      setWait(next.resendAfterSeconds);
      verify.reset();
      onSent(next);
    },
  });
  return (
    <Panel style={styles.form}>
      <Text variant="body">We have emailed a 6-digit code to the contact. Enter it within {sent.expiresInMinutes} minutes.</Text>
      <Input label="Code" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" value={code} onChangeText={setCode} />
      <Problem error={verify.error ?? resend.error} />
      {resend.isSuccess ? <Text variant="small">We have sent a new code. The earlier one no longer works.</Text> : null}
      <Button title="Confirm" disabled={!/^[0-9]{6}$/.test(code.trim())} loading={verify.isPending} onPress={() => verify.mutate()} />
      <Button title={wait > 0 ? `Send a new code (${wait}s)` : 'Send a new code'} variant="ghost" disabled={wait > 0} loading={resend.isPending} onPress={() => resend.mutate()} />
    </Panel>
  );
}

/** The sign-in details are shown once, here only; they are not kept anywhere in the app. */
function DoneStep({ result }: { result: api.Verified }) {
  const router = useRouter();
  return (
    <Panel style={styles.form}>
      {!result.schoolCreated ? (
        <Text variant="body">Your email is confirmed. We will review your request and email you the result. Your school is not set up until we approve it.</Text>
      ) : result.loginId && result.temporaryPassword ? (
        <>
          <Text variant="heading">Your school is ready</Text>
          <Text variant="label">Login ID</Text>
          <Text variant="title" selectable>
            {result.loginId}
          </Text>
          <Text variant="label">Temporary password</Text>
          <Text variant="title" selectable>
            {result.temporaryPassword}
          </Text>
          <Text variant="small">
            {result.emailSent ? 'We have also emailed these to you.' : 'Note these down now. We could not email them, and they are not shown again.'} You will be asked to change the password.
          </Text>
        </>
      ) : (
        <Text variant="body">Your school is ready. Sign in with the details we emailed you.</Text>
      )}
      <Button title={result.schoolCreated ? 'Sign in' : 'Done'} onPress={() => (result.schoolCreated ? router.replace({ pathname: '/sign-in', params: { who: 'admin' } }) : router.replace('/'))} />
    </Panel>
  );
}

export function RegisterScreen() {
  const { status } = useSession();
  const [form, setForm] = useState<RegisterForm>(() => emptyForm(new Date()));
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<api.CodeSent | null>(null);
  const [result, setResult] = useState<api.Verified | null>(null);
  const submit = useMutation({ mutationFn: () => api.submitRegistration(toRegistration(form)), onSuccess: setSent });
  // from the code step, back returns to the filled form
  const toForm = () => {
    setSent(null);
    submit.reset();
  };
  const onCode = !!sent && !result;
  useCloseOnBack(onCode, toForm);
  if (status !== 'signedOut') return <Redirect href="/" />;

  const set = (p: Partial<RegisterForm>) => {
    setForm((f) => ({ ...f, ...p }));
    if (submit.isError) submit.reset();
  };
  const local = registerErrors(form);
  const fromServer = submit.error instanceof ApiError ? serverErrors(submit.error.data) : {};
  const errors = { ...(tried ? local : {}), ...fromServer };
  const send = () => {
    setTried(true);
    if (!Object.keys(local).length) submit.mutate();
  };

  return (
    <AppScreen header={<PageHeader back onBack={onCode ? toForm : undefined} title="Register School" subtitle={result ? 'Finished' : sent ? 'Confirm your email' : 'Enter your school details'} />}>
      <StatusBar style="light" />
      {result ? (
        <DoneStep result={result} />
      ) : sent ? (
        <CodeStep sent={sent} onSent={setSent} onDone={setResult} />
      ) : (
        <>
          <Panel style={styles.form}>
            <Input label="UDISE code" hint="The school's 11-digit UDISE+ code" keyboardType="number-pad" maxLength={11} value={form.schoolCode} onChangeText={(schoolCode) => set({ schoolCode })} error={errors.schoolCode} />
            <Input label="School full name" maxLength={250} value={form.schoolName} onChangeText={(schoolName) => set({ schoolName })} error={errors.schoolName} />
            <Select label="Current academic year" value={form.academicStartYear} options={startYears(new Date())} onChange={(academicStartYear) => set({ academicStartYear })} error={errors.academicStartYear} />
            <Input label="School mobile number (optional)" keyboardType="phone-pad" maxLength={10} value={form.schoolMobile} onChangeText={(schoolMobile) => set({ schoolMobile })} error={errors.schoolMobile} />
            <Switcher label="WhatsApp number is the same as the mobile number" value={form.whatsAppSameAsMobile} onChange={(whatsAppSameAsMobile) => set({ whatsAppSameAsMobile })} />
            {form.whatsAppSameAsMobile ? null : (
              <Input label="School WhatsApp number (optional)" keyboardType="phone-pad" maxLength={10} value={form.whatsAppNumber} onChangeText={(whatsAppNumber) => set({ whatsAppNumber })} error={errors.whatsAppNumber} />
            )}
          </Panel>
          <Panel style={styles.form}>
            <Input label="Contact person name" maxLength={200} value={form.contactName} onChangeText={(contactName) => set({ contactName })} error={errors.contactName} />
            <Select label="Contact person's role" placeholder="Select a role" value={form.contactType || null} options={CONTACT_TYPES.map((t) => ({ value: t, label: t }))} onChange={(contactType) => set({ contactType })} error={errors.contactType} />
            <Input label="Email" hint="The code and the sign-in details are sent here" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={150} value={form.contactEmail} onChangeText={(contactEmail) => set({ contactEmail })} error={errors.contactEmail} />
            <Input label="Contact mobile number" keyboardType="phone-pad" maxLength={10} value={form.contactMobile} onChangeText={(contactMobile) => set({ contactMobile })} error={errors.contactMobile} />
            <Switcher label="I accept the privacy policy" value={form.consent} onChange={(consent) => set({ consent })} />
            <PrivacyPolicyLink align="left" />
            {errors.consent ? (
              <Text variant="small" color={palette.red}>
                {errors.consent}
              </Text>
            ) : null}
          </Panel>
          {tried && Object.keys(local).length ? (
            <Text variant="small" color={palette.red} accessibilityRole="alert">
              Please check the marked fields.
            </Text>
          ) : null}
          <Problem error={submit.error} />
          <Button title="Register" onPress={send} loading={submit.isPending} />
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  flex: { flex: 1 },
});
