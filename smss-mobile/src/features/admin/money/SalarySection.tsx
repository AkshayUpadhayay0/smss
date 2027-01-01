import { useState } from 'react';
import * as money from '../../../api/adminMoney';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Heading, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { confirm, Panel } from '../../../components/look/ui';
import { Line, VoidAction } from './parts';
import { amountOf } from './rules';

/** On an employee's page: the salary, its history, and a new amount from a date. */
export function SalarySection({ employeeId }: { employeeId: string }) {
  const today = useSchoolAdminDashboard().data?.today;
  const salary = useLookup(['salary', employeeId], () => money.getSalary(employeeId));
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const save = useAdminAction(() => money.addSalary(employeeId, { monthlyAmount: amountOf(amount)!, effectiveFrom: from, note: note.trim() || null }));
  const s = salary.data;

  return (
    <>
      <Heading>Salary</Heading>
      <QueryState loading={salary.isPending} error={salary.error} onRetry={() => void salary.refetch()}>
        <Panel style={{ gap: 6 }}>
          <Line label="Monthly salary" value={s?.current ? inr(s.current.monthlyAmount) : 'Not set'} strong />
          {s?.upcoming ? <Line label={`From ${formatFull(s.upcoming.effectiveFrom.slice(0, 10))}`} value={inr(s.upcoming.monthlyAmount)} /> : null}
        </Panel>
        {open ? (
          <Panel style={{ gap: 10 }}>
            <Input label="New monthly salary (₹)" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
            {today ? <DateField label="Effective from (optional)" value={from} initial={today} onChange={setFrom} /> : null}
            <Input label="Note (optional)" maxLength={500} value={note} onChangeText={setNote} />
            <ErrorLine error={save.error} />
            <Button
              title="Save salary"
              disabled={amountOf(amount) === null}
              loading={save.isPending}
              onPress={() =>
                confirm('Change the salary?', `New monthly salary ${inr(amountOf(amount)!)}.`, 'Save', () =>
                  save.mutate(undefined, {
                    onSuccess: () => {
                      setOpen(false);
                      setAmount('');
                    },
                  }),
                )
              }
            />
            <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} />
          </Panel>
        ) : (
          <Button title={s?.current ? 'Revise salary' : 'Set salary'} variant="secondary" onPress={() => setOpen(true)} />
        )}
        {(s?.history ?? []).map((h) => (
          <Panel key={h.salaryId} style={{ gap: 4 }}>
            <Line label={`From ${formatFull(h.effectiveFrom.slice(0, 10))}`} value={inr(h.monthlyAmount)} />
            <Muted>{[h.status, h.note].filter(Boolean).join(' · ')}</Muted>
            {h.status === 'Active' ? <VoidAction what="This salary entry" run={(r) => money.voidSalaryRevision(h.salaryId, r)} /> : null}
          </Panel>
        ))}
      </QueryState>
    </>
  );
}
