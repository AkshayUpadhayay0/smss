import { View } from 'react-native';
import { previewFees, type FeePreview } from '../../../api/adminPeople';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { inr } from '../derive';
import { ErrorLine, Muted } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { Panel } from '../../../components/look/ui';
import { Heading, Toggle, useLookup } from './parts';
import { feeRows, type FeeChoice } from './rules';

export function useFeePreview(yearId: number | null, classId: number | null, startDate?: string | null) {
  return useLookup(['fee-preview', yearId, classId, startDate], () => previewFees(yearId!, classId!, startDate), !!yearId && !!classId);
}

/** Which optional heads apply, and how each is paid. */
export function FeeStep({ preview, error, choice, onChange }: { preview: FeePreview | undefined; error: unknown; choice: FeeChoice; onChange: (c: FeeChoice) => void }) {
  if (error) return <Muted>The fee structure could not be loaded. The student can still be saved; fees can be set up later.</Muted>;
  if (!preview) return null;
  if (!preview.hasFeeStructure) return <Muted>No fee structure exists for this class and year. The student will be saved without fees.</Muted>;
  const rows = feeRows(preview, choice);
  const applied = rows.filter((r) => r.applies);
  return (
    <>
      <Heading>Fees</Heading>
      <Muted>
        {preview.structureName} · charged from {formatFull(preview.chargeFrom.slice(0, 10))}
      </Muted>
      {rows.map((r) => (
        <Panel key={r.line.feeTypeId} style={{ gap: 6 }}>
          <Text variant="body" weight="semibold" color={palette.ink}>
            {r.line.feeTypeName}
          </Text>
          <Muted>
            {inr(r.line.amount)} {r.line.structureFrequencyName}
            {r.applies ? ` · payable ${inr(r.payable)}` : ' · not included'}
          </Muted>
          {r.line.isOptional ? <Toggle label="Include this fee" value={r.applies} onChange={(v) => onChange({ ...choice, included: { ...choice.included, [r.line.feeTypeId]: v } })} /> : null}
          {r.applies && r.line.allowedPlans.length > 1 ? (
            <Select label="Installment plan" value={r.plan} onChange={(v) => onChange({ ...choice, plans: { ...choice.plans, [r.line.feeTypeId]: v } })} options={r.line.allowedPlans.map((o) => ({ value: o.code, label: o.name }))} />
          ) : null}
        </Panel>
      ))}
      <View>
        <Text variant="body" weight="bold" color={palette.ink}>
          Total payable: {inr(applied.reduce((sum, r) => sum + r.payable, 0))}
        </Text>
      </View>
      {preview.isBackdated && !preview.backdatingAllowed ? <ErrorLine error={preview.backdatingMessage ?? 'This start date is not allowed.'} /> : null}
      {preview.isBackdated && preview.backdatingAllowed ? (
        <Muted>
          Charging from an earlier date creates {applied.reduce((s, r) => s + r.backdated, 0)} dues worth {inr(applied.reduce((s, r) => s + r.backdatedAmount, 0))} that are already past.
        </Muted>
      ) : null}
    </>
  );
}
