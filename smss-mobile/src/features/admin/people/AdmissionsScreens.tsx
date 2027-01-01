import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as people from '../../../api/adminPeople';
import type { AdmissionDetail, AdmissionStatus } from '../../../api/adminPeople';
import type { PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { FileField } from '../../../components/FileField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { useIsAdmissionStaff } from '../../admission/access';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { AdmissionDocumentsSection } from './Documents';
import { FeeStep, useFeePreview } from './FeeStep';
import { Facts, Heading, ListItem, Toggle, useLookup, useSchoolId } from './parts';
import { blankToNull, feeSelections, type FeeChoice } from './rules';

export const STATUS_LABEL: Record<AdmissionStatus, string> = {
  APPLICATION_SUBMITTED: 'Application added',
  REJECTED: 'Rejected',
  ADMITTED: 'Confirmed',
  CANCELLED: 'Cancelled',
};

export function AdminAdmissions({ tab = false }: { tab?: boolean }) {
  const router = useRouter();
  const schoolId = useSchoolId();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = useLookup(['admissions', status], () => people.getAdmissions(schoolId, status));
  const term = search.trim().toLowerCase();
  const rows = (list.data ?? []).filter((a) => !term || `${a.applicantFullName} ${a.applicationNumber}`.toLowerCase().includes(term));

  return (
    <AppScreen header={<PageHeader back={!tab} title="Admissions" subtitle="Applications" />} onRefresh={() => void list.refetch()}>
      <Button title="New application" icon="plus" onPress={() => router.push('/(admin)/admission-form' as Href)} />
      <Select label="Status" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]} />
      <Input label="Search" placeholder="Name or application number" value={search} onChangeText={setSearch} />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data && rows.length === 0 ? { title: 'No applications', icon: 'file-text' } : null}>
        {rows.map((a) => (
          <ListItem
            key={a.admissionId}
            title={a.applicantFullName}
            lines={[`${a.applicationNumber} · ${a.appliedClassName ?? ''}`, formatFull(a.applicationDate.slice(0, 10))]}
            right={STATUS_LABEL[a.statusName]}
            onPress={() => router.push(`/(admin)/admission/${a.admissionId}` as Href)}
          />
        ))}
      </QueryState>
    </AppScreen>
  );
}

function ConfirmStep({ schoolId, admission, done }: { schoolId: string; admission: AdmissionDetail; done: (message?: string) => void }) {
  const open = useIsOpen();
  const staff = useIsAdmissionStaff(); // the API gives them neither the concession list nor photo upload
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [roll, setRoll] = useState('');
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [choice, setChoice] = useState<FeeChoice>({ included: {}, plans: {} });
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const sections = useLookup(['class-sections', admission.academicYearId], () => people.getClassSections(admission.academicYearId));
  const preview = useFeePreview(admission.academicYearId, admission.appliedClassId);
  const concessions = useLookup(['concessions'], people.getConcessions, open('FEES') && !staff);
  const active = (concessions.data ?? []).filter((c) => c.isActive);
  // as on the web: a sibling concession is ticked to begin with when a sibling is found
  const sibling = admission.siblings?.length ? active.find((c) => /sibling/i.test(`${c.concessionCode} ${c.concessionName}`)) : undefined;
  const chosen = picked ?? new Set(sibling ? [sibling.concessionId] : []);

  const save = useAdminAction(async () => {
    const updated = await people.confirmAdmission(schoolId, admission.admissionId, {
      classSectionId: sectionId!,
      rollNumber: blankToNull(roll),
      feeItems: feeSelections(preview.data, choice),
      concessionIds: chosen.size ? [...chosen] : null,
    });
    const notes = [...(updated.warnings ?? [])];
    if (photo && updated.studentId) {
      try {
        await people.uploadStudentPhoto(schoolId, updated.studentId, photo);
      } catch {
        notes.push('The photo was not uploaded. Add it from the student’s profile.');
      }
    }
    return notes;
  });

  return (
    <>
      <Heading>Confirm application</Heading>
      <Select
        label="Section"
        value={sectionId}
        onChange={setSectionId}
        options={(sections.data ?? []).filter((s) => s.classId === admission.appliedClassId && s.statusName !== 'Inactive').map((s) => ({ value: s.sectionId, label: `${s.className} · ${s.sectionName}` }))}
      />
      <Input label="Roll number (optional)" maxLength={20} value={roll} onChangeText={setRoll} />
      {staff ? null : <FileField label="Student photo" value={photo} onChange={setPhoto} />}
      <FeeStep preview={preview.data} error={preview.error} choice={choice} onChange={setChoice} />
      {active.length ? <Heading>Concessions</Heading> : null}
      {admission.siblings?.length ? <Muted>Sibling in this school: {admission.siblings.map((s) => s.studentName).join(', ')}</Muted> : null}
      {active.map((c) => (
        <Toggle
          key={c.concessionId}
          label={`${c.concessionName} (${c.concessionType === 'PERCENTAGE' ? `${c.value}%` : `₹${c.value}`}) · ${c.applicableFeeTypeName ?? 'all fee heads'}`}
          value={chosen.has(c.concessionId)}
          onChange={(on) => {
            const next = new Set(chosen);
            if (on) next.add(c.concessionId);
            else next.delete(c.concessionId);
            setPicked(next);
          }}
        />
      ))}
      <ErrorLine error={save.error} />
      <Button
        title="Confirm application"
        disabled={sectionId === null || preview.isLoading}
        loading={save.isPending}
        onPress={() => confirm('Confirm this application?', `${admission.applicantFullName} becomes a student.`, 'Confirm', () => save.mutate(undefined, { onSuccess: (notes) => done(['The student has been created.', ...notes].join(' ')) }))}
      />
      <Button title="Back" variant="ghost" onPress={() => done()} />
    </>
  );
}

export function AdminAdmissionDetail({ admissionId }: { admissionId: number }) {
  const router = useRouter();
  const schoolId = useSchoolId();
  const detail = useLookup(['admission', admissionId], () => people.getAdmission(schoolId, admissionId));
  const [step, setStep] = useState<'confirm' | 'reject' | 'withdraw' | null>(null);
  const [remarks, setRemarks] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const decide = useAdminAction(() => (step === 'reject' ? people.rejectAdmission(schoolId, admissionId, remarks.trim()) : people.cancelAdmission(schoolId, admissionId, blankToNull(remarks))));
  const a = detail.data;
  const open = a?.statusName === 'APPLICATION_SUBMITTED';

  return (
    <AppScreen header={<PageHeader back title={a?.applicantFullName ?? 'Application'} subtitle={a ? `${a.applicationNumber} · ${STATUS_LABEL[a.statusName]}` : null} />} onRefresh={() => void detail.refetch()}>
      <QueryState loading={detail.isPending} error={a ? null : detail.error} onRetry={() => void detail.refetch()}>
        {a ? (
          step === 'confirm' ? (
            <ConfirmStep
              schoolId={schoolId}
              admission={a}
              done={(message) => {
                setNote(message ?? null);
                setStep(null);
              }}
            />
          ) : (
            <>
              {note ? <Muted>{note}</Muted> : null}
              <Facts
                items={[
                  ['Academic year', a.academicYearName],
                  ['Class applied for', a.appliedClassName],
                  ['Admission type', a.admissionTypeName],
                  ['Date of birth', formatFull(a.dateOfBirth.slice(0, 10))],
                  ['Gender', a.genderName],
                  ['Guardian', `${a.guardianName} (${a.guardianRelationship})`],
                  ['Guardian mobile', a.guardianMobileNumber],
                  ['Guardian email', a.guardianEmail],
                  ['Previous school', a.previousSchool],
                  ['Address', [a.addressLine1, a.addressLine2, a.pincode].filter(Boolean).join(', ')],
                  ['Reason', a.rejectionReason ?? a.decisionRemarks],
                  ['Student id', a.studentId],
                ]}
              />
              {a.studentId ? <Button title="Open student profile" variant="secondary" onPress={() => router.push(`/(admin)/student/${encodeURIComponent(a.studentId!)}` as Href)} /> : null}
              {open && step === null ? (
                <View style={{ gap: 10 }}>
                  <Button title="Confirm application" icon="check-circle" onPress={() => setStep('confirm')} />
                  <Button title="Edit" variant="secondary" onPress={() => router.push(`/(admin)/admission-form?id=${admissionId}` as Href)} />
                  <Button title="Reject" variant="secondary" onPress={() => setStep('reject')} />
                  <Button title="Withdraw" variant="ghost" onPress={() => setStep('withdraw')} />
                </View>
              ) : null}
              {open && (step === 'reject' || step === 'withdraw') ? (
                <Panel style={{ gap: 10 }}>
                  <Input label={step === 'reject' ? 'Reason for rejecting' : 'Note (optional)'} multiline maxLength={500} value={remarks} onChangeText={setRemarks} />
                  <ErrorLine error={decide.error} />
                  <Button
                    title={step === 'reject' ? 'Reject application' : 'Withdraw application'}
                    variant="danger"
                    disabled={step === 'reject' && !remarks.trim()}
                    loading={decide.isPending}
                    onPress={() => decide.mutate(undefined, { onSuccess: () => setStep(null) })}
                  />
                  <Button title="Back" variant="ghost" onPress={() => setStep(null)} />
                </Panel>
              ) : null}
              <AdmissionDocumentsSection schoolId={schoolId} admissionId={admissionId} locked={!open} />
            </>
          )
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
