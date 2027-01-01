import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import * as money from '../../../api/adminMoney';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { formatMonthYear, parts } from '../../../lib/dates';
import { Muted } from '../daily/parts';
import { inr } from '../derive';
import { Heading, ListItem, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { Line } from './parts';
import { financialYearOf } from './rules';

const show = (v: number | null) => (v === null ? '—' : inr(v));

export function AdminFinanceReports() {
  const today = useSchoolAdminDashboard().data?.today;
  const [view, setView] = useState<'financial' | 'academic'>('financial');
  const [pickedFy, setFy] = useState<number | null>(null);
  const [pickedAy, setAy] = useState<number | null>(null);
  const [register, setRegister] = useState(false);
  const years = useLookup(['years'], getAcademicYears);
  const fy = pickedFy ?? (today ? financialYearOf(today) : null);
  const ay = pickedAy ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? null;
  const ready = view === 'financial' ? !!fy : !!ay;
  const summary = useLookup(['finance-summary', view, fy, ay], () => money.getFinanceSummary(view, fy!, ay ?? undefined), ready);
  const salaries = useLookup(['salary-register', view, fy, ay], () => money.getSalaryRegister(view, fy!, ay ?? undefined), ready && register);
  const s = summary.data;

  return (
    <AppScreen header={<PageHeader back title="Finance Reports" subtitle={s?.label ?? null} />} onRefresh={() => ready && void summary.refetch()}>
      <Segmented
        options={[
          { value: 'financial', label: 'Financial year' },
          { value: 'academic', label: 'Academic year' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'financial' && fy ? (
        <Select label="Year" value={fy} onChange={setFy} options={[0, 1, 2, 3].map((n) => financialYearOf(today!) - n).map((y) => ({ value: y, label: `FY ${y}-${String((y + 1) % 100).padStart(2, '0')}` }))} />
      ) : null}
      {view === 'academic' ? <Select label="Year" value={ay} onChange={setAy} options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))} /> : null}
      <QueryState loading={summary.isPending} error={summary.error} onRetry={() => void summary.refetch()}>
        {s ? (
          <>
            {s.hasData ? null : <Muted>Nothing was recorded in this year.</Muted>}
            <Panel style={{ gap: 6 }}>
              <Line label="Fees" value={inr(s.totals.fees)} />
              <Line label="Late fees" value={inr(s.totals.lateFees)} />
              <Line label="Tax on fees" value={inr(s.totals.feeTax)} />
              <Line label="Other income" value={inr(s.totals.otherIncome)} />
              <Line label="Total income" value={inr(s.totals.totalIncome)} strong />
              <Line label="Salaries" value={show(s.totals.salaries)} />
              <Line label="Expenses" value={inr(s.totals.expenses)} />
              <Line label="Refunds" value={inr(s.totals.refunds)} />
              <Line label="Total expense" value={show(s.totals.totalExpense)} strong />
              <Line label="Net" value={show(s.totals.net)} strong />
            </Panel>
            {s.months?.length ? <Heading>Month by month</Heading> : null}
            {(s.months ?? []).map((m) => (
              <Panel key={m.month} style={{ gap: 4 }}>
                <Line label={formatMonthYear(parts(m.month.length === 7 ? `${m.month}-01` : m.month.slice(0, 10)).year, parts(m.month.length === 7 ? `${m.month}-01` : m.month.slice(0, 10)).month)} value={show(m.net)} strong />
                <Muted>
                  In {inr(m.totalIncome)} · Out {show(m.totalExpense)}
                </Muted>
              </Panel>
            ))}
            {s.categories?.length ? <Heading>By category</Heading> : null}
            {(s.categories ?? []).map((c) => (
              <Panel key={`${c.direction}-${c.categoryName}`}>
                <Line label={`${c.categoryName} (${c.direction === 'IN' ? 'in' : 'out'})`} value={inr(c.amount)} />
              </Panel>
            ))}
            <ListItem title={register ? 'Hide salary register' : 'Salary register'} lines={['Every salary paid in this year']} onPress={() => setRegister(!register)} />
            {register ? (
              <QueryState loading={salaries.isPending} error={salaries.error} onRetry={() => void salaries.refetch()} empty={salaries.data?.rows.length === 0 ? { title: 'No salaries paid', icon: 'users' } : null}>
                {salaries.data ? <Muted>Total {inr(salaries.data.totalAmount)}</Muted> : null}
                {(salaries.data?.rows ?? []).map((r) => (
                  <ListItem key={r.salaryPaymentId} title={r.employeeName} lines={[`${formatMonthYear(r.year, r.month)} · ${r.voucherNumber}`]} right={inr(r.amount)} />
                ))}
              </QueryState>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

export function AdminVehicleEarnings() {
  const today = useSchoolAdminDashboard().data?.today;
  const [view, setView] = useState<'month' | 'academic'>('month');
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const now = today ? parts(today) : null;
  const period: money.VehiclePeriod | null = view === 'academic' ? { view: 'academic' } : now ? { view: 'month', month: now.month, year: now.year } : null;
  const report = useLookup(['vehicle-earnings', view], () => money.getVehicleEarnings(period!), !!period);
  const details = useLookup(['vehicle-details', view, picked], () => money.getVehicleDetails(period!, picked!), !!period && picked !== undefined);
  const r = report.data;

  return (
    <AppScreen header={<PageHeader back title="Vehicle Earnings" subtitle={r?.label ?? null} />} onRefresh={() => period && void report.refetch()}>
      <Segmented
        options={[
          { value: 'month', label: 'This month' },
          { value: 'academic', label: 'Academic year' },
        ]}
        value={view}
        onChange={(v) => {
          setView(v);
          setPicked(undefined);
        }}
      />
      <QueryState loading={report.isPending} error={report.error} onRetry={() => void report.refetch()} empty={r?.rows.length === 0 ? { title: 'No vehicle figures', icon: 'truck' } : null}>
        {r ? (
          <>
            <Panel style={{ gap: 6 }}>
              <Line label="Collected" value={inr(r.total.collected)} />
              <Line label="Expenses" value={inr(r.total.expenses)} />
              <Line label="Driver salary" value={inr(r.total.driverSalary)} />
              <Line label="Profit" value={inr(r.total.profit)} strong />
            </Panel>
            {r.rows.map((v) => (
              <ListItem
                key={v.vehicleId ?? 'none'}
                title={v.vehicleName}
                lines={[`${v.students} students · billed ${inr(v.billed)}`, `Collected ${inr(v.collected)} · cost ${inr(v.expenses + v.driverSalary)}`]}
                right={inr(v.profit)}
                onPress={() => setPicked(picked === v.vehicleId ? undefined : v.vehicleId)}
              />
            ))}
            {picked !== undefined ? (
              <QueryState loading={details.isPending} error={details.error} onRetry={() => void details.refetch()}>
                <Heading>Students</Heading>
                {(details.data?.students ?? []).map((s) => (
                  <ListItem key={s.studentId} title={s.name} lines={[`Billed ${inr(s.billed)}`]} right={inr(s.collected)} />
                ))}
                <Heading>Expenses</Heading>
                {(details.data?.expenses ?? []).map((e) => (
                  <ListItem key={e.voucherNumber} title={e.categoryName} lines={[e.description]} right={inr(e.amount)} />
                ))}
                <Heading>Driver pay</Heading>
                {(details.data?.driverPay ?? []).map((p, n) => (
                  <ListItem key={`${p.employeeId}-${n}`} title={p.name} lines={[p.month.slice(0, 7)]} right={inr(p.amount)} />
                ))}
              </QueryState>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
