import { useState } from 'react';
import { Image } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { PhotoEditor } from '../people/Photo';
import { Heading, Toggle } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useUnsaved } from './parts';
import { HEX } from './rules';

type Form = api.IdCardRequest & { tagline: string; website: string; email: string; termsText: string; primaryColor: string; secondaryColor: string };
const toForm = (s: api.IdCardSettings): Form => ({
  templateCode: s.templateCode, primaryColor: s.primaryColor, secondaryColor: s.secondaryColor, tagline: s.tagline ?? '', website: s.website ?? '', email: s.email ?? '', termsText: s.termsText ?? '',
  showDob: s.showDob, showAddress: s.showAddress, showBloodGroup: s.showBloodGroup, showMotherName: s.showMotherName,
});
const toRequest = (f: Form): api.IdCardRequest => {
  const text = (v: string) => v.trim() || null;
  return { ...f, tagline: text(f.tagline), website: text(f.website), email: text(f.email), termsText: text(f.termsText) };
};
function problem(f: Form): string | null {
  if (!HEX.test(f.primaryColor) || !HEX.test(f.secondaryColor)) return 'Colours are written like #1E5BD8.';
  if (/\s/.test(f.website.trim())) return 'The website is one address with no spaces.';
  if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return 'Enter a valid e-mail address.';
  return f.termsText.split(/\r?\n/).filter((l) => l.trim()).length > 5 || f.termsText.trim().length > 300 ? 'Terms: up to 5 short lines and 300 characters.' : null;
}

function Editor({ settings, onSaved, onDirty, reload, saved }: { settings: api.IdCardSettings; onSaved: (s: api.IdCardSettings) => void; onDirty: (d: boolean) => void; reload: () => void; saved: boolean }) {
  const [form, setForm] = useState(() => toForm(settings));
  const clean = JSON.stringify(toRequest(toForm(settings)));
  const dirty = JSON.stringify(toRequest(form)) !== clean;
  const set = (p: Partial<Form>) => {
    const next = { ...form, ...p };
    setForm(next);
    onDirty(JSON.stringify(toRequest(next)) !== clean);
  };
  const template = settings.templates.find((t) => t.code === form.templateCode);
  const save = useAdminAction(() => api.saveIdCard(toRequest(form)));
  const preview = useAdminAction(() => api.previewIdCard(toRequest(form)));
  const wrong = problem(form);
  // a new design brings its own colours, unless the school chose its own
  const choose = (code: string) => {
    const next = settings.templates.find((t) => t.code === code);
    const own = template && (form.primaryColor.toUpperCase() !== template.defaultPrimaryColor.toUpperCase() || form.secondaryColor.toUpperCase() !== template.defaultSecondaryColor.toUpperCase());
    set(next && !own ? { templateCode: code, primaryColor: next.defaultPrimaryColor, secondaryColor: next.defaultSecondaryColor } : { templateCode: code });
  };
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Select label="Design" value={form.templateCode} onChange={choose} options={settings.templates.map((t) => ({ value: t.code, label: t.name }))} />
        {template ? <Muted>{template.description}</Muted> : null}
        <Input label="Primary colour" autoCapitalize="characters" maxLength={7} value={form.primaryColor} onChangeText={(primaryColor) => set({ primaryColor })} />
        <Input label="Secondary colour" autoCapitalize="characters" maxLength={7} value={form.secondaryColor} onChangeText={(secondaryColor) => set({ secondaryColor })} />
        {template ? <Button title="Use the design’s colours" variant="ghost" onPress={() => set({ primaryColor: template.defaultPrimaryColor, secondaryColor: template.defaultSecondaryColor })} /> : null}
        <Input label="Tagline" maxLength={120} value={form.tagline} onChangeText={(tagline) => set({ tagline })} />
        <Input label="Website" maxLength={150} autoCapitalize="none" value={form.website} onChangeText={(website) => set({ website })} />
        <Input label="School e-mail" maxLength={150} autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={(email) => set({ email })} />
        <Input label="Terms on the back" hint={`${form.termsText.length} / 300 · up to 5 short lines`} multiline value={form.termsText} onChangeText={(termsText) => set({ termsText })} />
        <Toggle label="Date of birth" value={form.showDob} onChange={(showDob) => set({ showDob })} />
        <Toggle label="Blood group" value={form.showBloodGroup} onChange={(showBloodGroup) => set({ showBloodGroup })} />
        <Toggle label="Mother’s name" value={form.showMotherName} onChange={(showMotherName) => set({ showMotherName })} />
        <Toggle label="Student address" value={form.showAddress} onChange={(showAddress) => set({ showAddress })} />
        <Muted>A design prints only the lines it has room for. Aadhaar is never printed.</Muted>
        {wrong ? <ErrorLine error={wrong} /> : null}
        <Button title="Preview with sample data" variant="secondary" disabled={!!wrong} loading={preview.isPending} onPress={() => preview.mutate(undefined)} />
        <ErrorLine error={preview.error} />
        {preview.data
          ? (['frontPng', 'backPng'] as const).map((side) => (
              <Image key={side} source={{ uri: `data:image/png;base64,${preview.data![side]}` }} accessibilityLabel={side === 'frontPng' ? 'Card front' : 'Card back'} resizeMode="contain" style={{ width: '100%', aspectRatio: 1 }} />
            ))
          : null}
        <ErrorLine error={save.error} />
        {saved && !dirty ? <Muted>Saved. New cards use this design.</Muted> : null}
        <Button
          title="Save settings"
          disabled={!!wrong || (!dirty && !settings.isDefault)}
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: (s) => { onDirty(false); onSaved(s); } })}
        />
      </Panel>
      <Heading>Principal signature</Heading>
      <Muted>{settings.hasSignature ? 'A signature is on file.' : 'No signature yet.'} PNG, JPG or WEBP up to 2 MB; only on printed cards.</Muted>
      <PhotoEditor
        noun="signature"
        hasPhoto={settings.hasSignature}
        upload={async (f) => {
          await api.uploadCardSignature(f);
          reload();
        }}
        remove={async () => {
          await api.removeCardSignature();
          reload();
        }}
      />
    </>
  );
}

export function AdminIdCard() {
  const seed = useSeed(['setup-id-card'], api.getIdCard);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const { onBack } = useUnsaved(dirty);
  const data = seed.data;
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="ID card" />}>
      <QueryState loading={seed.isPending} error={seed.error} onRetry={() => void seed.refetch()}>
        {data ? (
          <Editor
            // a signature change keeps what was typed; a save takes the server's answer
            key={saved ? seed.dataUpdatedAt : 'first'}
            settings={data}
            saved={saved}
            onDirty={setDirty}
            onSaved={(s) => {
              setSaved(true);
              seed.set(s);
            }}
            reload={() => void seed.refetch()}
          />
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
