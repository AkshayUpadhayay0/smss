import { useState } from 'react';
import { Image, View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { CardSettings, CardSettingsBody } from '../../../api/adminExams';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { PhotoEditor } from '../people/Photo';
import { Heading, Toggle } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useSeed } from './parts';
import { HEX } from './rules';

const TEXTS = [
  ['headerLine', 'Header line', 150],
  ['recognitionText', 'Recognition', 150],
  ['udiseCode', 'UDISE code', 11],
  ['footerText', 'Footer', 200],
  ['rulesText', 'School rules (one per line)', 1500],
] as const;
const SWITCHES = [
  ['showCover', 'Cover page'],
  ['showRules', 'Rules page'],
  ['showAttendance', 'Attendance'],
  ['showGradeLegend', 'Grade legend'],
] as const;

function Form({ s, saved, reload }: { s: CardSettings; saved: (x: CardSettings) => void; reload: () => void }) {
  const [form, setForm] = useState<CardSettingsBody>(() => ({
    primaryColor: s.primaryColor, secondaryColor: s.secondaryColor, headerLine: s.headerLine ?? '', recognitionText: s.recognitionText ?? '', udiseCode: s.udiseCode ?? '', footerText: s.footerText ?? '',
    rulesText: s.rulesText ?? '', showCover: s.showCover, showRules: s.showRules, showAttendance: s.showAttendance, showGradeLegend: s.showGradeLegend, showPhoto: s.showPhoto ?? false,
  }));
  const set = (part: Partial<CardSettingsBody>) => setForm((f) => ({ ...f, ...part }));
  const designs = s.designs.filter((d) => d.available);
  const [design, setDesign] = useState(designs[0]?.code ?? '');
  const [terms, setTerms] = useState(2);
  const chosen = designs.find((d) => d.code === design);
  const request = (): CardSettingsBody => {
    const text = (v: string | null) => v?.trim() || null;
    return { ...form, headerLine: text(form.headerLine), recognitionText: text(form.recognitionText), udiseCode: text(form.udiseCode), footerText: text(form.footerText), rulesText: text(form.rulesText) };
  };
  const coloursOk = HEX.test(form.primaryColor) && HEX.test(form.secondaryColor);
  const save = useAdminAction(async () => saved(await api.saveCardSettings(request())));
  const preview = useAdminAction(() => api.previewDesign(design, request(), terms));
  const setScheme = useAdminAction(async (v: { schemeId: number; code: string }) => {
    await api.setSchemeDesign(v.schemeId, v.code);
    reload();
  });
  return (
    <>
      <Heading>Design for each report scheme</Heading>
      <Panel style={{ gap: 12 }}>
        {!s.schemes.length ? <Muted>No report scheme yet.</Muted> : null}
        {s.schemes.map((x) => (
          <Select
            key={x.schemeId}
            label={x.schemeName}
            value={x.templateKey}
            disabled={setScheme.isPending}
            onChange={(code) => code !== x.templateKey && setScheme.mutate({ schemeId: x.schemeId, code })}
            options={designs.filter((d) => d.modes.includes(x.evaluationMode)).map((d) => ({ value: d.code, label: d.name }))}
          />
        ))}
        <ErrorLine error={setScheme.error} />
        <Muted>A design change is saved straight away and applies to the next version you publish.</Muted>
      </Panel>
      <Heading>Colours, header and footer</Heading>
      <Panel style={{ gap: 12 }}>
        {(['primaryColor', 'secondaryColor'] as const).map((k) => (
          <View key={k} style={{ gap: 6 }}>
            <Input
              label={k === 'primaryColor' ? 'Primary colour' : 'Secondary colour'}
              hint="Like #1F3A5F"
              maxLength={7}
              autoCapitalize="characters"
              value={form[k]}
              onChangeText={(v) => set({ [k]: v })}
              error={HEX.test(form[k]) ? null : 'Enter a colour like #1F3A5F.'}
            />
            {HEX.test(form[k]) ? <View style={{ height: 18, borderRadius: 6, backgroundColor: form[k] }} /> : null}
          </View>
        ))}
        {TEXTS.map(([k, label, max]) => (
          <Input key={k} label={label} maxLength={max} multiline={k === 'rulesText'} value={form[k] ?? ''} onChangeText={(v) => set({ [k]: v })} />
        ))}
        <Muted>The school name and logo come from your School Profile{s.hasLogo ? '' : ' (no logo uploaded yet)'}.</Muted>
        {SWITCHES.map(([k, label]) => (
          <Toggle key={k} label={label} value={form[k]} onChange={(v) => set({ [k]: v })} />
        ))}
        {chosen?.supportsPhoto ? <Toggle label="Student photo" value={form.showPhoto} onChange={(showPhoto) => set({ showPhoto })} /> : null}
        <ErrorLine error={save.error} />
        <Button title="Save settings" disabled={!coloursOk} loading={save.isPending} onPress={() => save.mutate(undefined)} />
        {save.isSuccess ? <Muted>Saved. Cards published from now on use these; published cards do not change.</Muted> : null}
      </Panel>
      <Heading>Principal signature</Heading>
      <Muted>{s.hasSignature ? 'A signature is on file.' : 'No signature yet: a plain signing line is printed.'} PNG, JPG or WEBP up to 2 MB.</Muted>
      <PhotoEditor
        noun="signature"
        hasPhoto={s.hasSignature}
        upload={async (f) => {
          await api.uploadSignature(f);
          reload();
        }}
        remove={async () => {
          await api.removeSignature();
          reload();
        }}
      />
      <Heading>Preview with sample data</Heading>
      <Panel style={{ gap: 12 }}>
        <Select label="Design" value={design} onChange={setDesign} options={designs.map((d) => ({ value: d.code, label: d.name }))} />
        {chosen ? (
          <Muted>
            {chosen.description} · {chosen.orientation}
          </Muted>
        ) : null}
        <Select label="Terms in the sample" value={terms} onChange={setTerms} options={[1, 2, 3].map((n) => ({ value: n, label: `${n} term${n === 1 ? '' : 's'}` }))} />
        <ErrorLine error={preview.error} />
        <Button title="Show preview" variant="secondary" disabled={!chosen || !coloursOk} loading={preview.isPending} onPress={() => preview.mutate(undefined)} />
        {preview.data?.pages.map((page, i) => (
          <Image
            key={i}
            source={{ uri: `data:image/png;base64,${page}` }}
            accessibilityLabel={`Page ${i + 1} of the sample report card`}
            resizeMode="contain"
            style={{ width: '100%', aspectRatio: chosen?.orientation.toLowerCase() === 'landscape' ? 1.414 : 0.707 }}
          />
        ))}
      </Panel>
    </>
  );
}

export function AdminCardSettings() {
  const q = useSeed(['card-settings'], api.getCardSettings);
  return (
    <AppScreen header={<PageHeader back title="Report card settings" />}>
      <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
        {q.data ? <Form s={q.data} saved={q.set} reload={() => void q.refetch()} /> : null}
      </QueryState>
    </AppScreen>
  );
}
