import { useState } from 'react';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, Muted, TimeField, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { Heading, Toggle } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useUnsaved } from './parts';
import { notificationError, PARENT_PUSH_SETTINGS, toNotificationForm, toNotificationRequest, type NotificationForm } from './rules';

function Editor({ settings, saved, onDirty, onSaved }: { settings: api.NotificationSettings; saved: boolean; onDirty: (d: boolean) => void; onSaved: (s: api.NotificationSettings) => void }) {
  const [form, setForm] = useState(() => toNotificationForm(settings));
  const clean = JSON.stringify(toNotificationForm(settings));
  const dirty = JSON.stringify(form) !== clean;
  const set = (p: Partial<NotificationForm>) => {
    const next = { ...form, ...p };
    setForm(next);
    onDirty(JSON.stringify(next) !== clean);
  };
  const save = useAdminAction(() => api.saveNotificationSettings(toNotificationRequest(form)));
  const preview = useAdminAction(api.previewReminders);
  const problem = notificationError(form, settings);
  const p = preview.data;
  return (
    <>
      <Heading>Fee reminders (app)</Heading>
      <Panel style={{ gap: 12 }}>
        <Muted>The primary guardian of a student with an overdue fee gets an app notification a day until the dues are paid. It never shows an amount.</Muted>
        <Toggle label="Fee reminders" value={form.feeReminderEnabled} onChange={(feeReminderEnabled) => set({ feeReminderEnabled })} />
        {form.feeReminderEnabled ? (
          <>
            <TimeField label="Send time (07:00 to 21:00)" value={form.feeReminderSendTime} onChange={(feeReminderSendTime) => set({ feeReminderSendTime })} />
            {PARENT_PUSH_SETTINGS ? (
              <>
                <TimeField label="Second overdue time" value={form.feeReminderTime2} onChange={(feeReminderTime2) => set({ feeReminderTime2 })} />
                <TimeField label="Third overdue time" value={form.feeReminderTime3} onChange={(feeReminderTime3) => set({ feeReminderTime3 })} />
                <Input label="Due soon (days before)" keyboardType="number-pad" value={form.feeDueSoonDays} onChangeText={(feeDueSoonDays) => set({ feeDueSoonDays })} />
                <Input label="Stop overdue reminders after (days)" hint="Empty for no limit" keyboardType="number-pad" value={form.feeOverdueMaxDays} onChangeText={(feeOverdueMaxDays) => set({ feeOverdueMaxDays })} />
              </>
            ) : null}
            <Input label="Grace period (days)" hint="0 to 30 days after the due date" keyboardType="number-pad" value={form.feeReminderGraceDays} onChangeText={(feeReminderGraceDays) => set({ feeReminderGraceDays })} />
          </>
        ) : null}
        {settings.lastFeeReminderRunDate ? <Muted>Last daily run: {settings.lastFeeReminderRunDate}</Muted> : null}
        <Button title="Preview today" variant="secondary" loading={preview.isPending} onPress={() => preview.mutate(undefined)} />
        {dirty ? <Muted>The preview uses the saved settings.</Muted> : null}
        <ErrorLine error={preview.error} />
        {p ? (
          <Muted>
            {p.parentsToRemind} parent(s) would be reminded ({p.studentsToRemind} students): {p.withDevice} have the app, {p.withoutDevice} do not and receive nothing. A preview sends nothing.
          </Muted>
        ) : null}
      </Panel>
      {PARENT_PUSH_SETTINGS ? (
        <Panel style={{ gap: 12 }}>
          <Toggle label="Absence notifications (app)" value={form.absentPushEnabled} onChange={(absentPushEnabled) => set({ absentPushEnabled })} />
          <Toggle label="Notice notifications (app)" value={form.noticePushEnabled} onChange={(noticePushEnabled) => set({ noticePushEnabled })} />
        </Panel>
      ) : null}
      <Heading>WhatsApp to parents</Heading>
      <Panel style={{ gap: 12 }}>
        <Toggle label="Absence messages" value={form.absentAlertEnabled} onChange={(absentAlertEnabled) => set({ absentAlertEnabled })} />
        <Muted>One message to the primary guardian when a student is marked absent today (not on approved leave, and only with consent and a number).</Muted>
        {form.absentAlertEnabled || (PARENT_PUSH_SETTINGS && form.absentPushEnabled) ? <TimeField label="Absence send time" value={form.absentAlertSendTime} onChange={(absentAlertSendTime) => set({ absentAlertSendTime })} /> : null}
        {settings.lastAbsentAlertRunDate ? <Muted>Last daily run: {settings.lastAbsentAlertRunDate}</Muted> : null}
      </Panel>
      <Panel style={{ gap: 12 }}>
        <Toggle label="Monthly fee due messages" value={form.feeDueAlertEnabled} onChange={(feeDueAlertEnabled) => set({ feeDueAlertEnabled })} />
        <Muted>Once a month, about installments due that month, with the amount still owed.</Muted>
        {form.feeDueAlertEnabled ? (
          <>
            <Input label="Day of the month" hint="1 to 28" keyboardType="number-pad" value={form.feeDueAlertDay} onChangeText={(feeDueAlertDay) => set({ feeDueAlertDay })} />
            <TimeField label="Monthly send time" value={form.feeDueAlertSendTime} onChange={(feeDueAlertSendTime) => set({ feeDueAlertSendTime })} />
          </>
        ) : null}
        {settings.lastFeeDueAlertRunMonth ? <Muted>Last monthly run: {settings.lastFeeDueAlertRunMonth}</Muted> : null}
      </Panel>
      {dirty && problem ? <ErrorLine error={problem} /> : null}
      <ErrorLine error={save.error} />
      {saved && !dirty ? <Muted>Saved.</Muted> : null}
      <Button title="Save settings" disabled={!dirty || !!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: (s) => { onDirty(false); onSaved(s); } })} />
    </>
  );
}

export function AdminNotificationSettings() {
  const seed = useSeed(['setup-notifications'], api.getNotificationSettings);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const { onBack } = useUnsaved(dirty);
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="Notifications" />}>
      <QueryState loading={seed.isPending} error={seed.error} onRetry={() => void seed.refetch()}>
        {seed.data ? (
          <Editor
            key={seed.dataUpdatedAt}
            settings={seed.data}
            saved={saved}
            onDirty={setDirty}
            onSaved={(s) => {
              setSaved(true);
              seed.set(s);
            }}
          />
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
