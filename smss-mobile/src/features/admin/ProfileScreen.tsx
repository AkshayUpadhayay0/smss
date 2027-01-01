import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, StyleSheet, Switch, View } from 'react-native';
import type { SchoolProfile } from '../../api/admin';
import { messageOf } from '../../api/errors';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { env } from '../../config/env';
import { initials } from '../../lib/format';
import { toForm, toRequest, validateProfile, type ProfileErrors, type ProfileForm } from './profile';
import { useMySchool, useUpdateMySchool } from './queries';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';

function Form({ school }: { school: SchoolProfile }) {
  const [form, setForm] = useState(() => toForm(school));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saved, setSaved] = useState(false);
  const update = useUpdateMySchool();

  function set<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setSaved(false);
    update.reset();
  }

  const field = (key: Exclude<keyof ProfileForm, 'whatsAppSameAsMobile'>) => ({ value: form[key], error: errors[key], onChangeText: (v: string) => set(key, v) });

  function save() {
    const next = validateProfile(form);
    setErrors(next);
    setSaved(false);
    if (Object.keys(next).length) return;
    update.mutate(toRequest(school, form), { onSuccess: () => setSaved(true) });
  }

  return (
    <>
      <Input label="UDISE code" maxLength={20} keyboardType="number-pad" {...field('udiseCode')} />
      <Input label="School full name" maxLength={250} {...field('schoolName')} />
      <Input label="Short name" maxLength={100} {...field('schoolShortName')} />
      <Input label="Email" maxLength={150} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} {...field('email')} />
      <Input label="Mobile number" maxLength={10} keyboardType="phone-pad" {...field('mobileNumber')} />
      <View style={styles.switchRow}>
        <Text variant="label" style={styles.flex}>
          WhatsApp number is the same as mobile
        </Text>
        <Switch
          value={form.whatsAppSameAsMobile}
          onValueChange={(v) => set('whatsAppSameAsMobile', v)}
          trackColor={{ true: palette.primary }}
          accessibilityLabel="WhatsApp number is the same as mobile"
        />
      </View>
      {form.whatsAppSameAsMobile ? null : <Input label="WhatsApp number" maxLength={25} keyboardType="phone-pad" {...field('whatsAppNumber')} />}
      <Input label="Address line 1" maxLength={250} {...field('addressLine1')} />
      <Input label="Address line 2" maxLength={250} {...field('addressLine2')} />
      <Input label="Pincode" maxLength={6} keyboardType="number-pad" {...field('pincode')} />
      <Text variant="small">Logo, board, location and tax details are changed on the web.</Text>

      {update.error ? (
        <Text variant="label" color={palette.red} accessibilityLiveRegion="polite">
          {messageOf(update.error)}
        </Text>
      ) : null}
      {saved ? (
        <Text variant="label" color={palette.green} accessibilityLiveRegion="polite">
          School details saved.
        </Text>
      ) : null}
      <Button title="Save" onPress={save} loading={update.isPending} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  const shown = value?.trim() || 'Not added';
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${shown}`}>
      <Text variant="small" color={palette.muted}>
        {label}
      </Text>
      <Text variant="body" weight="semibold" color={palette.ink} style={styles.value}>
        {shown}
      </Text>
    </View>
  );
}

function Details({ school }: { school: SchoolProfile }) {
  const { user } = useSession();
  const logo = user?.logoUrl ? `${env.apiBaseUrl}${user.logoUrl}` : null;
  const contact = school.contacts.find((c) => c.isPrimary)?.contactName;
  const address = [school.addressLine1, school.addressLine2, school.pincode].filter(Boolean).join(', ');
  return (
    <Panel style={styles.card}>
      <View style={styles.who}>
        <View style={styles.logo}>
          <Text variant="title" color={palette.primary}>
            {initials(school.schoolName)}
          </Text>
          {logo ? <Image source={{ uri: logo }} style={styles.logoImage} resizeMode="contain" /> : null}
        </View>
        <Text variant="title" color={palette.ink} style={styles.centre}>
          {school.schoolName}
        </Text>
        <Text variant="small" color={palette.muted}>
          School code: {school.schoolCode}
        </Text>
      </View>
      <Row label="Short name" value={school.schoolShortName} />
      <Row label="UDISE code" value={school.udiseCode} />
      <Row label="Contact person" value={contact} />
      <Row label="Email" value={school.email} />
      <Row label="Mobile" value={school.mobileNumber} />
      <Row label="WhatsApp" value={school.whatsAppNumber} />
      <Row label="Address" value={address} />
    </Panel>
  );
}

export function SchoolProfileScreen() {
  const school = useMySchool();
  const router = useRouter();
  const { signOut } = useSession();
  const version = Constants.expoConfig?.version ?? '';
  const signOutAsked = () =>
    Alert.alert('Sign out?', 'You will need to sign in again to use the app.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <AppScreen header={<PageHeader title="School Profile" subtitle="Your school and account" back />} onRefresh={() => void school.refetch()} refreshing={school.isRefetching}>
      <QueryState loading={school.isPending} error={school.data ? null : school.error} onRetry={() => void school.refetch()}>
        {school.data ? (
          <>
            <Details school={school.data} />
            <Button title="Edit school details" icon="edit" onPress={() => router.push('/(admin)/school-edit' as Href)} />
          </>
        ) : null}
      </QueryState>
      {/* outside the query state: signing out never depends on the school loading */}
      <Button title="Log out" icon="log-out" variant="secondary" onPress={signOutAsked} />
      <PrivacyPolicyLink />
      {version ? (
        <Text variant="small" style={styles.centre}>
          SMSS app version {version}
        </Text>
      ) : null}
    </AppScreen>
  );
}

export function SchoolEditScreen() {
  const school = useMySchool();
  return (
    <AppScreen header={<PageHeader title="Edit School Details" back />}>
      {/* once the form is up, a failed background read must not replace what has been typed */}
      <QueryState loading={school.isPending} error={school.data ? null : school.error} onRetry={() => void school.refetch()}>
        {school.data ? <Form school={school.data} /> : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  who: { alignItems: 'center', gap: 4, marginBottom: 4 },
  logo: { width: 72, height: 72, borderRadius: 24, overflow: 'hidden', backgroundColor: palette.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  logoImage: { ...StyleSheet.absoluteFill, backgroundColor: palette.tint },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  value: { flex: 1, textAlign: 'right' },
  centre: { textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
