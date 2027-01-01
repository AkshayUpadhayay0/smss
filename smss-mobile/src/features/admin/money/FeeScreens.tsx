import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import * as money from '../../../api/adminMoney';
import { getClasses, getClassSections } from '../../../api/adminPeople';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { useIsOpen } from '../../lock/queries';
import { Muted } from '../daily/parts';
import { inr } from '../derive';
import { Heading, ListItem, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { AdminScreen, PageHeader, Panel } from '../ui';
import { Line, Pager } from './parts';

export function AdminCollectSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const term = q.trim();
  const list = useLookup(['student-search', term], () => money.searchStudents(term), term.length >= 2);
  return (
    <AdminScreen header={<PageHeader back title="Collect Fee" subtitle="Find the student" />}>
      <Input label="Student" placeholder="Name, student id or admission number" value={q} onChangeText={setQ} />
      {term.length < 2 ? <Muted>Type at least 2 characters.</Muted> : null}
      {term.length >= 2 ? (
        <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No students found', icon: 'users' } : null}>
          {(list.data ?? []).map((s) => (
            <ListItem key={s.studentId} title={s.name} lines={[s.label]} onPress={() => router.push(`/(admin)/student-fees/${encodeURIComponent(s.studentId)}?name=${encodeURIComponent(s.name)}` as Href)} />
          ))}
        </QueryState>
      ) : null}
    </AdminScreen>
  );
}

/** Academic year (the current one unless picked) and class, shared by the fee reports. */
function useYearClass() {
  const [pickedYear, setYear] = useState<number | null>(null);
  const [classId, setClassId] = useState(0);
  const years = useLookup(['years'], getAcademicYears);
  const year = pickedYear ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? years.data?.[0]?.academicYearId ?? null;
  const classes = useLookup(['classes', year], () => getClasses(year!), !!year);
  return {
    year,
    classId,
    setYear: (v: number) => {
      setYear(v);
      setClassId(0);
    },
    setClassId,
    yearOptions: (years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName })),
    classOptions: (classes.data ?? []).map((c) => ({ value: c.classId, label: c.className })),
  };
}

export function AdminFeeDashboard() {
  const router = useRouter();
  const open = useIsOpen();
  const f = useYearClass();
  const [days, setDays] = useState(30);
  const data = useLookup(['fee-dashboard', f.year, f.classId, days], () => money.getFeeDashboard(f.year!, f.classId || undefined, days), !!f.year);
  const d = data.data;
  return (
    <AdminScreen header={<PageHeader back title="Fee Dashboard" subtitle={d ? `${d.academicYearName} · as of ${formatFull(d.asOf.slice(0, 10))}` : null} />} onRefresh={() => void data.refetch()}>
      <Select label="Academic year" value={f.year} onChange={f.setYear} options={f.yearOptions} />
      <Select label="Class" value={f.classId} onChange={f.setClassId} options={[{ value: 0, label: 'All classes' }, ...f.classOptions]} />
      <Select label="Upcoming within" value={days} onChange={setDays} options={[7, 15, 30, 60].map((v) => ({ value: v, label: `${v} days` }))} />
      <QueryState loading={data.isPending} error={data.error} onRetry={() => void data.refetch()}>
        {d ? (
          <>
            <Panel style={{ gap: 6 }}>
              <Line label="Total due" value={inr(d.totalDue)} />
              <Line label="Collected" value={inr(d.totalCollected)} />
              <Line label="Outstanding" value={inr(d.totalOutstanding)} strong />
              <Line label={`Overdue (${d.overdueCount})`} value={inr(d.overdueAmount)} />
              <Line label={`Upcoming (${d.upcomingCount})`} value={inr(d.upcomingAmount)} />
              {d.concessionGiven ? <Line label="Concessions given" value={inr(d.concessionGiven)} /> : null}
              {d.taxCollected ? <Line label="Tax collected" value={inr(d.taxCollected)} /> : null}
            </Panel>
            <Heading>Month by month</Heading>
            <Panel style={{ gap: 6 }}>
              {d.collectionByMonth.map((m) => (
                <Line key={m.month} label={m.label} value={inr(m.totalReceived ?? m.amount)} />
              ))}
            </Panel>
          </>
        ) : null}
      </QueryState>
      {open('FEES') ? (
        <>
          <ListItem title="Concessions given" lines={['Every concession on a payment']} onPress={() => router.push('/(admin)/concessions-given' as Href)} />
          <ListItem title="Late fee report" lines={['Charged and waived']} onPress={() => router.push('/(admin)/late-fees' as Href)} />
        </>
      ) : null}
    </AdminScreen>
  );
}

export function AdminClassFeeReport() {
  const router = useRouter();
  const f = useYearClass();
  const [sectionId, setSectionId] = useState(0);
  const sections = useLookup(['class-sections', f.year], () => getClassSections(f.year!), !!f.year);
  const report = useLookup(['class-fees', f.classId, f.year, sectionId], () => money.getClassReport(f.classId, f.year!, sectionId || undefined), !!f.classId && !!f.year);
  const r = report.data;
  return (
    <AdminScreen header={<PageHeader back title="Class-wise Report" subtitle={r ? r.className : 'Status of each class'} />} onRefresh={() => f.classId && void report.refetch()}>
      <Select label="Academic year" value={f.year} onChange={f.setYear} options={f.yearOptions} />
      <Select
        label="Class"
        value={f.classId || null}
        onChange={(v) => {
          f.setClassId(v);
          setSectionId(0);
        }}
        options={f.classOptions}
      />
      {f.classId ? (
        <>
          <Select label="Section" value={sectionId} onChange={setSectionId} options={[{ value: 0, label: 'All sections' }, ...(sections.data ?? []).filter((s) => s.classId === f.classId).map((s) => ({ value: s.sectionId, label: s.sectionName }))]} />
          <QueryState loading={report.isPending} error={report.error} onRetry={() => void report.refetch()} empty={r?.students.length === 0 ? { title: 'No students', icon: 'users' } : null}>
            {r ? (
              <>
                <Panel style={{ gap: 6 }}>
                  <Line label="Total due" value={inr(r.totalDue)} />
                  <Line label="Collected" value={inr(r.totalCollected)} />
                  <Line label="Outstanding" value={inr(r.totalOutstanding)} strong />
                </Panel>
                {r.students.map((s) => (
                  <ListItem
                    key={s.studentId}
                    title={s.fullName}
                    lines={[`${s.sectionName}${s.rollNumber ? ` · Roll ${s.rollNumber}` : ''} · ${s.status}`, `${inr(s.totalCollected)} of ${inr(s.totalDue)}`]}
                    right={s.outstanding > 0 ? inr(s.outstanding) : null}
                    onPress={() => router.push(`/(admin)/student-fees/${encodeURIComponent(s.studentId)}?name=${encodeURIComponent(s.fullName)}` as Href)}
                  />
                ))}
              </>
            ) : null}
          </QueryState>
        </>
      ) : (
        <Muted>Choose a class.</Muted>
      )}
    </AdminScreen>
  );
}

export function AdminConcessionsGiven() {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const list = useLookup(['concessions-given', from, to, page], () => money.getConcessionsGiven(from, to, page));
  const d = list.data;
  const today = useSchoolAdminDashboard().data?.today;
  return (
    <AdminScreen header={<PageHeader back title="Concessions Given" subtitle={d ? `${d.totalItems} payments · ${inr(d.totalAmount)}` : null} />} onRefresh={() => void list.refetch()}>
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
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={d?.items.length === 0 ? { title: 'No concessions in this period', icon: 'percent' } : null}>
        {(d?.items ?? []).map((i) => (
          <ListItem key={i.paymentId} title={i.studentName} lines={[`${i.concessionName} · ${i.receiptNumber}`, `${formatFull(i.paymentDate.slice(0, 10))}${i.status === 'Voided' ? ' · Voided' : ''}`]} right={inr(i.concessionAmount)} />
        ))}
        {d ? <Pager page={page} size={25} total={d.totalItems} onPage={setPage} /> : null}
      </QueryState>
    </AdminScreen>
  );
}

export function AdminLateFees() {
  const [view, setView] = useState<'charged' | 'waived'>('charged');
  const [page, setPage] = useState(1);
  const list = useLookup(['late-report', view, page], () => money.getLateFeeReport(null, null, view, page));
  const d = list.data;
  return (
    <AdminScreen header={<PageHeader back title="Late Fee Report" subtitle={d ? `Charged ${inr(d.chargedAmount)} · waived ${inr(d.waivedAmount)}` : null} />} onRefresh={() => void list.refetch()}>
      <Segmented
        options={[
          { value: 'charged', label: 'Charged' },
          { value: 'waived', label: 'Waived' },
        ]}
        value={view}
        onChange={(v) => {
          setView(v);
          setPage(1);
        }}
      />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={d && d.totalItems === 0 ? { title: 'Nothing here', icon: 'clock' } : null}>
        {view === 'charged'
          ? (d?.charged ?? []).map((i, n) => <ListItem key={`${i.paymentId}-${n}`} title={i.studentName} lines={[`${i.feeType} · ${i.daysLate} days late`, `${i.receiptNumber} · ${formatFull(i.paymentDate.slice(0, 10))}`]} right={inr(i.amount)} />)
          : (d?.waived ?? []).map((i) => <ListItem key={i.paymentId} title={i.studentName} lines={[i.note, `${i.receiptNumber} · ${formatFull(i.paymentDate.slice(0, 10))}`]} right={inr(i.wouldHaveBeen)} />)}
        {d ? <Pager page={page} size={25} total={d.totalItems} onPage={setPage} /> : null}
      </QueryState>
    </AdminScreen>
  );
}
