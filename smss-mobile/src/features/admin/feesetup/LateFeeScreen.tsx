import { useState } from 'react';
import * as api from '../../../api/adminFeeSetup';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { Heading, ListItem, Toggle } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { useUnsaved } from '../setup/parts';
import { impactMessage, LATE_LABELS, lateError, lateWords, toLateForm, toLateRequest, type LateForm } from './rules';

const STATES = { CURRENT: 'In force', FUTURE: 'Not yet in force', EARLIER: 'Earlier due dates', REPLACED: 'Replaced' };

function Editor({ rule, saved, onDirty, onSaved }: { rule: api.LateRule; saved: boolean; onDirty: (d: boolean) => void; onSaved: (r: api.LateRule) => void }) {
  const [form, setForm] = useState(() => toLateForm(rule));
  const clean = JSON.stringify(toLateForm(rule));
  const dirty = JSON.stringify(form) !== clean;
  const set = (p: Partial<LateForm>) => {
    const next = { ...form, ...p };
    setForm(next);
    onDirty(JSON.stringify(next) !== clean);
  };
  const preview = useAdminAction(api.previewLateRule);
  const save = useAdminAction(api.saveLateRule);
  const remove = useAdminAction(api.deleteLateVersion);
  const problem = lateError(form, rule.today, rule.earliestEffectiveFrom);
  const send = (body: api.LateRuleRequest) =>
    save.mutate(body, {
      onSuccess: (r) => {
        onDirty(false);
        onSaved(r);
      },
    });
  const submit = () => {
    const body = toLateRequest(form);
    // a past date can charge installments already overdue: show how many first
    if (body.effectiveFrom < rule.today) preview.mutate(body, { onSuccess: (i) => confirm('Apply the rule to past due dates?', impactMessage(i), 'Save the rule', () => send(body)) });
    else send(body);
  };
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Toggle label="Charge a late fee" value={form.enabled} onChange={(enabled) => set({ enabled })} />
        {form.enabled ? (
          <>
            <Select label="How it is worked out" value={form.ruleType} onChange={(ruleType) => set({ ruleType })} options={(Object.keys(LATE_LABELS) as api.LateRuleType[]).map((k) => ({ value: k, label: LATE_LABELS[k] }))} />
            {form.ruleType === 'FLAT' || form.ruleType === 'PER_DAY' ? (
              <Input label={form.ruleType === 'FLAT' ? 'Late fee per installment (₹)' : 'Late fee per day late (₹)'} keyboardType="numeric" value={form.amount} onChangeText={(amount) => set({ amount })} />
            ) : null}
            {form.ruleType === 'PERCENT' ? <Input label="Percent of the overdue amount (%)" keyboardType="numeric" value={form.percent} onChangeText={(percent) => set({ percent })} /> : null}
            <Input label="Grace days" hint="Only the days after these are counted" keyboardType="number-pad" value={form.graceDays} onChangeText={(graceDays) => set({ graceDays })} />
            <Input label="Maximum per installment (₹, optional)" keyboardType="numeric" value={form.capPerDue} onChangeText={(capPerDue) => set({ capPerDue })} />
            <Toggle label="The tax chosen at payment also applies to the late fee" value={form.taxApplies} onChange={(taxApplies) => set({ taxApplies })} />
            <Muted>Fee types that charge a late fee</Muted>
            {rule.feeTypes.length ? null : <Muted>No fee types yet. Add them under Fee types first.</Muted>}
            {rule.feeTypes.map((t) => (
              <Toggle
                key={t.feeTypeId}
                label={`${t.name}${t.isActive ? '' : ' (inactive)'}`}
                value={form.feeTypeIds.includes(t.feeTypeId)}
                onChange={(on) => set({ feeTypeIds: on ? [...form.feeTypeIds, t.feeTypeId] : form.feeTypeIds.filter((x) => x !== t.feeTypeId) })}
              />
            ))}
          </>
        ) : (
          <Muted>The late fee is off, so nothing is charged.</Muted>
        )}
        <DateField label="Applies to installments due on or after" value={form.effectiveFrom || null} initial={rule.today} min={rule.earliestEffectiveFrom ?? rule.today} onChange={(effectiveFrom) => set({ effectiveFrom })} />
        <Muted>Saving adds a new version. Late fees already charged and receipts never change.</Muted>
        {dirty && problem ? <ErrorLine error={problem} /> : null}
        <ErrorLine error={preview.error ?? save.error} />
        {saved && !dirty ? <Muted>Saved.</Muted> : null}
        <Button title="Save as new version" disabled={!dirty || !!problem} loading={preview.isPending || save.isPending} onPress={submit} />
      </Panel>
      {rule.updatedAt ? (
        <Muted>
          Last saved {formatFull(rule.updatedAt.slice(0, 10))}
          {rule.updatedBy ? ` by ${rule.updatedBy}` : ''}
        </Muted>
      ) : null}
      <Heading>Version history</Heading>
      {rule.versions.length ? null : <Muted>No rule has been saved yet.</Muted>}
      <ErrorLine error={remove.error} />
      {rule.versions.map((v) => (
        <Panel key={v.versionId} style={{ padding: 0 }}>
          <ListItem title={v.fromBeginning ? 'From the beginning' : `Due from ${formatFull(v.effectiveFrom)}`} lines={[lateWords(v), v.enabled && (v.feeTypes.join(', ') || 'No fee types'), v.createdBy && `By ${v.createdBy}`]} right={STATES[v.state]} />
          {v.canDelete ? (
            <LinkButton
              title="Delete this future rule"
              color={palette.red}
              onPress={() => confirm('Delete this future rule?', `The rule starting ${formatFull(v.effectiveFrom)} has not taken effect yet.`, 'Delete', () => remove.mutate(v.versionId, { onSuccess: onSaved }))}
            />
          ) : null}
        </Panel>
      ))}
    </>
  );
}

export function AdminLateFee() {
  const seed = useSeed(['setup-late-fee'], api.getLateRule);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const { onBack } = useUnsaved(dirty);
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="Late fee" />}>
      <QueryState loading={seed.isPending} error={seed.error} onRetry={() => void seed.refetch()}>
        {seed.data ? (
          <Editor
            key={seed.dataUpdatedAt}
            rule={seed.data}
            saved={saved}
            onDirty={setDirty}
            onSaved={(r) => {
              setSaved(true);
              seed.set(r);
            }}
          />
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
