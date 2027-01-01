import { useState } from 'react';
import { View } from 'react-native';
import * as money from '../../../api/adminMoney';
import type { LedgerLine } from '../../../api/adminMoney';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { addDays, formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Heading, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { Line, Pager, VoidAction } from './parts';
import { amountOf, isMoney, newRequestId } from './rules';

function Ledger({ line }: { line: LedgerLine }) {
  return (
    <Panel style={{ gap: 4 }}>
      <Line label={`${line.categoryName} · ${formatFull(line.date.slice(0, 10))}`} value={`${line.direction === 'IN' ? '+' : '-'} ${inr(line.amount)}`} color={line.direction === 'IN' ? palette.green : palette.red} />
      <Muted>{[line.voucherNumber, line.paymentMode, line.party, line.status === 'Voided' ? 'Voided' : null].filter(Boolean).join(' · ')}</Muted>
    </Panel>
  );
}

export function AdminTransactions() {
  const today = useSchoolAdminDashboard().data?.today;
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [direction, setDirection] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const list = useLookup(['transactions', from, to, direction, search.trim(), page], () =>
    money.getTransactions({ from: from ?? undefined, to: to ?? undefined, direction, search: search.trim(), page, pageSize: 25 }),
  );
  const d = list.data;
  return (
    <AppScreen header={<PageHeader back title="Transactions" subtitle={d ? `In ${inr(d.moneyIn)} · Out ${inr(d.moneyOut)}` : null} />} onRefresh={() => void list.refetch()}>
      {today ? (
        <>
          <DateField
            label="From (optional)"
            value={from}
            initial={today}
            max={today}
            onChange={(v) => {
              setFrom(v);
              setPage(1);
            }}
          />
          <DateField
            label="To (optional)"
            value={to}
            initial={from ?? today}
            min={from ?? undefined}
            onChange={(v) => {
              setTo(v);
              setPage(1);
            }}
          />
        </>
      ) : null}
      <Select
        label="Direction"
        value={direction}
        onChange={(v) => {
          setDirection(v);
          setPage(1);
        }}
        options={[
          { value: '', label: 'In and out' },
          { value: 'IN', label: 'Money in' },
          { value: 'OUT', label: 'Money out' },
        ]}
      />
      <Input
        label="Search"
        value={search}
        onChangeText={(v) => {
          setSearch(v);
          setPage(1);
        }}
      />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={d?.items.length === 0 ? { title: 'No transactions', icon: 'list' } : null}>
        {d ? <Muted>Net {inr(d.net)}</Muted> : null}
        {(d?.items ?? []).map((l) => (
          <Ledger key={`${l.sourceType}-${l.sourceId}`} line={l} />
        ))}
        {d ? <Pager page={page} size={25} total={d.totalCount} onPage={setPage} /> : null}
      </QueryState>
    </AppScreen>
  );
}

function Transfer({ date, done }: { date: string; done: () => void }) {
  const [requestId] = useState(newRequestId);
  const [direction, setDirection] = useState('CASH_TO_BANK');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const save = useAdminAction(() => money.addTransfer({ date, direction, amount: amountOf(amount)!, reference: reference.trim() || null, note: null, requestId }));
  return (
    <Panel style={{ gap: 10 }}>
      <Select
        label="Transfer"
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'CASH_TO_BANK', label: 'Cash deposited in bank' },
          { value: 'BANK_TO_CASH', label: 'Cash withdrawn from bank' },
        ]}
      />
      <Input label="Amount (₹)" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
      <Input label="Reference (optional)" maxLength={100} value={reference} onChangeText={setReference} />
      <ErrorLine error={save.error} />
      <Button title="Record transfer" disabled={amountOf(amount) === null} loading={save.isPending} onPress={() => confirm('Record this transfer?', `${inr(amountOf(amount)!)} on ${formatFull(date)}.`, 'Record', () => save.mutate(undefined, { onSuccess: done }))} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function Opening({ date, done }: { date: string; done: () => void }) {
  const [cash, setCash] = useState('');
  const [from, setFrom] = useState(date);
  const save = useAdminAction(() => money.saveFinanceSettings(Number(cash), from));
  return (
    <Panel style={{ gap: 10 }}>
      <Input label="Cash in hand at the start (₹)" keyboardType="decimal-pad" value={cash} onChangeText={setCash} />
      <DateField label="Opening date" value={from} initial={date} max={date} onChange={setFrom} />
      <ErrorLine error={save.error} />
      <Button title="Save opening balance" disabled={!isMoney(cash)} loading={save.isPending} onPress={() => confirm('Save the opening balance?', `${inr(Number(cash))} from ${formatFull(from)}.`, 'Save', () => save.mutate(undefined, { onSuccess: done }))} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminCashBook() {
  const today = useSchoolAdminDashboard().data?.today;
  const [picked, setPicked] = useState<string | null>(null);
  const [form, setForm] = useState<'transfer' | 'opening' | null>(null);
  const date = picked ?? today ?? null;
  const book = useLookup(['cashbook', date], () => money.getCashBook(date!), !!date);
  const settings = useLookup(['finance-settings'], money.getFinanceSettings);
  const d = book.data;

  return (
    <AppScreen header={<PageHeader back title="Cash Book" subtitle={date ? formatFull(date) : null} />} onRefresh={() => date && void book.refetch()}>
      {date && today ? (
        <>
          <DateField label="Date" value={date} initial={today} max={today} onChange={setPicked} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <LinkButton title="‹ Previous day" onPress={() => setPicked(addDays(date, -1))} />
            <LinkButton title="Next day ›" disabled={date >= today} onPress={() => setPicked(addDays(date, 1))} />
          </View>
          {form === 'transfer' ? <Transfer date={date} done={() => setForm(null)} /> : null}
          {form === 'opening' ? <Opening date={date} done={() => setForm(null)} /> : null}
          <QueryState loading={book.isPending} error={book.error} onRetry={() => void book.refetch()}>
            {d ? (
              <>
                <Panel style={{ gap: 6 }}>
                  <Line label="Opening balance" value={d.openingBalance === null || d.openingBalance === undefined ? 'Not set' : inr(d.openingBalance)} />
                  <Line label="Cash received" value={inr(d.cashReceived)} />
                  <Line label="Cash paid" value={inr(d.cashPaid)} />
                  <Line label="Deposited in bank" value={inr(d.deposited)} />
                  <Line label="Withdrawn from bank" value={inr(d.withdrawn)} />
                  <Line label="Closing balance" value={d.closingBalance === null || d.closingBalance === undefined ? 'Not set' : inr(d.closingBalance)} strong />
                </Panel>
                {form === null ? <Button title="Bank transfer" variant="secondary" onPress={() => setForm('transfer')} /> : null}
                {form === null && settings.data?.canEdit ? <Button title="Set opening balance" variant="ghost" onPress={() => setForm('opening')} /> : null}
                {d.transfers.map((t) => (
                  <Panel key={t.transferId} style={{ gap: 4 }}>
                    <Line label={t.direction === 'CASH_TO_BANK' ? 'Cash to bank' : 'Bank to cash'} value={inr(t.amount)} />
                    <Muted>
                      {t.voucherNumber} · {t.status}
                    </Muted>
                    {t.canVoid && t.status === 'Active' ? <VoidAction what={`Transfer ${t.voucherNumber}`} run={(r) => money.voidTransfer(t.transferId, r)} /> : null}
                  </Panel>
                ))}
                <Heading>Cash entries</Heading>
                {d.entries.length === 0 ? <Muted>No cash entries on this day.</Muted> : null}
                {d.entries.map((l) => (
                  <Ledger key={`${l.sourceType}-${l.sourceId}`} line={l} />
                ))}
                {d.otherModes.length ? <Heading>Other modes</Heading> : null}
                {d.otherModes.map((m) => (
                  <Panel key={m.paymentMode} style={{ gap: 4 }}>
                    <Line label={`${m.paymentMode} received`} value={inr(m.received)} />
                    <Line label={`${m.paymentMode} paid`} value={inr(m.paid)} />
                  </Panel>
                ))}
              </>
            ) : null}
          </QueryState>
        </>
      ) : null}
    </AppScreen>
  );
}
