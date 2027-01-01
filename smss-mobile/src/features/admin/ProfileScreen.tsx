import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import type { SchoolProfile } from '../../api/admin';
import { messageOf } from '../../api/errors';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { ProfileSheet } from '../../components/ProfileSheet';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { toForm, toRequest, validateProfile, type ProfileErrors, type ProfileForm } from './profile';
import { useMySchool, useUpdateMySchool } from './queries';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';

function Form({ school }: { school: SchoolProfile }) {
  const [form, setForm] = useState(() => toForm(school));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saved, setSaved] = useState(false);
  const update = useUpdateMySchool();
  const contact = school.contacts.find((c) => c.isPrimary)?.contactName;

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
      <Panel style={styles.facts}>
        <Text variant="small">School code: {school.schoolCode}</Text>
        {contact ? <Text variant="small">Contact person: {contact}</Text> : null}
      </Panel>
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

export function SchoolProfileScreen() {
  const school = useMySchool();
  const [account, setAccount] = useState(false);
  return (
    <AppScreen header={<PageHeader title="School Profile" subtitle="Edit school details" back />}>
      {/* once the form is up, a failed background read must not replace what has been typed */}
      <QueryState loading={school.isPending} error={school.data ? null : school.error} onRetry={() => void school.refetch()}>
        {school.data ? <Form school={school.data} /> : null}
      </QueryState>
      {/* outside the query state: signing out never depends on the school loading */}
      <Button title="Account and log out" icon="log-out" variant="secondary" onPress={() => setAccount(true)} />
      <ProfileSheet visible={account} onClose={() => setAccount(false)} />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  facts: { gap: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
