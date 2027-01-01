import { useState } from 'react';
import { View } from 'react-native';
import { findSiblings, getClasses, type LinkedGuardian, type SiblingStudent } from '../../../api/adminPeople';
import { messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted } from '../daily/parts';
import { Panel } from '../../../components/look/ui';
import { Heading, Toggle, useLookup } from './parts';
import { primaryOf, type GuardianForm } from './rules';

const RELATIONSHIPS = [
  { value: 'FATHER', label: 'Father' },
  { value: 'MOTHER', label: 'Mother' },
  { value: 'GUARDIAN', label: 'Guardian' },
];

/** "Has a brother or sister here?": link the same parent record instead of typing it again. */
function SiblingSearch({ value, onChange }: { value: GuardianForm; onChange: (g: GuardianForm) => void }) {
  const [classId, setClassId] = useState(0);
  const [name, setName] = useState('');
  const [results, setResults] = useState<SiblingStudent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const classes = useLookup(['classes'], () => getClasses());

  async function search() {
    if (!classId && name.trim().length < 2) return setError('Choose the sibling’s class, or type at least 2 letters of the name.');
    setError(null);
    setBusy(true);
    try {
      setResults(await findSiblings(classId || undefined, name.trim()));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  function link(g: LinkedGuardian) {
    if (value.picks.some((p) => p.guardianId === g.guardianId)) return;
    onChange({ ...value, picks: [...value.picks, g], primaryId: value.picks.length === 0 ? g.guardianId : value.primaryId, relationship: value.relationship ?? g.relationship });
  }

  return (
    <View style={{ gap: 10 }}>
      <Select label="Sibling’s class" value={classId} onChange={setClassId} options={[{ value: 0, label: 'Any class' }, ...(classes.data ?? []).map((c) => ({ value: c.classId, label: c.className }))]} />
      <Input label="Sibling’s name" value={name} onChangeText={setName} />
      <ErrorLine error={error} />
      <Button title="Search" icon="search" variant="secondary" loading={busy} onPress={() => void search()} />
      {results?.length === 0 ? <Muted>No active student matches. Type the parent below.</Muted> : null}
      {(results ?? []).map((s) => (
        <Panel key={s.studentId} style={{ gap: 4 }}>
          <Text variant="body" weight="bold">
            {s.studentName}
          </Text>
          <Muted>{[s.className, s.sectionName].filter(Boolean).join(' · ')}</Muted>
          {s.guardians.map((g) => (
            <LinkButton
              key={g.guardianId}
              title={value.picks.some((p) => p.guardianId === g.guardianId) ? `Linked: ${g.name}` : `Link ${g.name} (${g.relationship}, ${g.maskedMobile})`}
              onPress={() => link(g)}
            />
          ))}
        </Panel>
      ))}
    </View>
  );
}

export function GuardianFields({ value, onChange }: { value: GuardianForm; onChange: (g: GuardianForm) => void }) {
  const [sibling, setSibling] = useState(value.picks.length > 0);
  const p = primaryOf(value);
  const set = (next: Partial<GuardianForm>) => onChange({ ...value, ...next });

  return (
    <>
      <Heading>Parent or guardian</Heading>
      <Toggle label="Has a sibling in this school?" value={sibling} onChange={setSibling} />
      {sibling ? <SiblingSearch value={value} onChange={onChange} /> : null}
      {value.picks.length > 0 ? (
        <Panel style={{ gap: 4 }}>
          <Muted>Linked parents (the same record is shared with the sibling)</Muted>
          {value.picks.map((g) => (
            <View key={g.guardianId}>
              <Text variant="body" weight="semibold">
                {g.name} · {g.relationship}
                {value.primaryId === g.guardianId ? ' · Primary' : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 20 }}>
                {value.primaryId === g.guardianId ? null : <LinkButton title="Make primary" onPress={() => set({ primaryId: g.guardianId })} />}
                <LinkButton
                  title="Remove"
                  onPress={() => {
                    const picks = value.picks.filter((x) => x.guardianId !== g.guardianId);
                    set({ picks, primaryId: value.primaryId === g.guardianId ? (picks[0]?.guardianId ?? null) : value.primaryId });
                  }}
                />
              </View>
            </View>
          ))}
          {value.primaryId === null ? <Muted>The person typed below is the primary guardian.</Muted> : <LinkButton title="Type a new primary guardian instead" onPress={() => set({ primaryId: null })} />}
        </Panel>
      ) : null}

      {p ? null : <Input label="Guardian name" maxLength={150} value={value.name} onChangeText={(name) => set({ name })} />}
      <Select label="Relationship" value={value.relationship} onChange={(relationship) => set({ relationship })} options={RELATIONSHIPS} />
      {p ? null : <Input label="Guardian mobile" keyboardType="phone-pad" maxLength={10} value={value.mobile} onChangeText={(mobile) => set({ mobile })} />}
      {p?.hasWhatsApp ? (
        <Muted>WhatsApp number is already on record.</Muted>
      ) : (
        <>
          <Toggle label="WhatsApp number is the same as mobile" value={value.whatsAppSame} onChange={(whatsAppSame) => set({ whatsAppSame })} />
          {value.whatsAppSame ? null : <Input label="Guardian WhatsApp" hint="With country code, for example 91..." keyboardType="phone-pad" maxLength={16} value={value.whatsApp} onChangeText={(whatsApp) => set({ whatsApp })} />}
        </>
      )}
      {p?.hasEmail ? (
        <Muted>Email is already on record.</Muted>
      ) : (
        <Input label="Guardian email" keyboardType="email-address" autoCapitalize="none" maxLength={150} value={value.email} onChangeText={(email) => set({ email })} />
      )}
      {p?.consentGivenAt ? (
        <Muted>The parent’s consent is already on record.</Muted>
      ) : (
        <Toggle label="The parent agrees to be contacted by WhatsApp and email about the account and the child (required)" value={value.consent} onChange={(consent) => set({ consent })} />
      )}
    </>
  );
}
