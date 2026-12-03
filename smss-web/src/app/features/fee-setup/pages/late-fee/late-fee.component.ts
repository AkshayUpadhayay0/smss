import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { finalize, firstValueFrom } from 'rxjs';
import { DatePipe } from '@angular/common';
import { HasUnsavedChanges } from '../../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { LATE_FEE_RULE_LABELS, LateFeeImpact, LateFeeRule, LateFeeRuleType, LateFeeVersion, SaveLateFeeRuleRequest } from '../../models/late-fee.model';
import { LateFeeService } from '../../services/late-fee.service';
import { lateFeeCharge } from '../../utils/late-fee-math';

/** The example on the page: an installment of this amount paid this many days after its due date. */
export const EXAMPLE_AMOUNT = 5000;
export const EXAMPLE_DAYS_LATE = 15;

const RULE_HINTS: Record<LateFeeRuleType, string> = {
  FLAT: 'The same amount is charged once for every installment that is paid late.',
  PER_DAY: 'The amount is charged for every day the installment is late, counting only the days after the grace period.',
  PERCENT: 'A percentage of the amount paid against the late installment in that payment.',
};

type FieldKey = 'ruleType' | 'amount' | 'percent' | 'graceDays' | 'capPerDue' | 'types' | 'effectiveFrom';

const num = (v: string | null | undefined): number | null => (v == null || v.trim() === '' ? null : Number(v));

const VERSION_STATES: Record<LateFeeVersion['state'], string> = { CURRENT: 'In force', FUTURE: 'Not yet in force', EARLIER: 'Earlier due dates', REPLACED: 'Replaced' };

/** yyyy-MM-dd as "01 Apr 2026" (no time zone involved). */
const day = (iso: string): string => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/** What the confirmation says before a past date is saved. */
export function impactMessage(i: LateFeeImpact): string {
  const n = (count: number) => `${count} ${count === 1 ? 'installment' : 'installments'}`;
  const parts: string[] = [];
  if (i.newlyChargeableCount > 0) {
    parts.push(`${n(i.newlyChargeableCount)} of ${i.newlyChargeableStudents} ${i.newlyChargeableStudents === 1 ? 'student' : 'students'} already overdue will become chargeable: ${formatInr(i.newlyChargeableTotal)} in late fees if paid today (before tax).`);
  } else {
    parts.push('No overdue installment without a late fee will become chargeable.');
  }
  if (i.changedCount > 0) parts.push(`${n(i.changedCount)} already chargeable will change by ${i.changedDifference < 0 ? '-' : '+'}${formatInr(Math.abs(i.changedDifference))} in all.`);
  if (i.noLongerCount > 0) parts.push(`${n(i.noLongerCount)} will no longer be charged (${formatInr(i.noLongerTotal)}).`);
  parts.push('Late fees already charged do not change.');
  return `From ${day(i.effectiveFrom)}: ${parts.join(' ')}`;
}

/**
 * Fee Setup, Late fee (School Admin; the Accountant reads it): whether the school charges a late fee at payment, how it is worked out, the grace days, a cap per installment, whether tax also applies to it, and which fee types it applies
 * to (all off until chosen). Saving adds a VERSION that applies to installments due on or after the chosen date; older versions are kept and receipts already issued never change. This screen charges nothing by itself. The example line is worked out in the
 * browser by a tested mirror of the server's arithmetic (late-fee-math.ts); the real charge is always worked out by the server.
 */
@Component({
  selector: 'app-late-fee',
  imports: [DatePipe, ReactiveFormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './late-fee.component.scss',
  templateUrl: './late-fee.component.html',
})
export class LateFeeComponent implements OnInit, HasUnsavedChanges {
  private readonly api = inject(LateFeeService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(ConfirmDialogService);
  /** Only a School Admin changes anything; anyone else who reaches the page reads it. */
  protected readonly readOnly = !inject(AuthService).currentUserRoles().includes('School Admin');
  protected readonly stateLabels = VERSION_STATES;
  protected readonly deleting = signal(false);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ruleTypeOptions: SelectOption[] = (Object.keys(LATE_FEE_RULE_LABELS) as LateFeeRuleType[]).map((v) => ({ value: v, label: LATE_FEE_RULE_LABELS[v] }));
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly saved = signal<LateFeeRule | null>(null);
  protected readonly flagged = signal<ReadonlySet<number>>(new Set());
  /** Field-level messages; filled when Save is pressed and kept up to date while the user fixes them. */
  protected readonly fieldErrors = signal<Partial<Record<FieldKey, string>>>({});
  private readonly tried = signal(false);

  protected readonly exampleAmount = EXAMPLE_AMOUNT;
  protected readonly exampleDays = EXAMPLE_DAYS_LATE;
  protected readonly inr = formatInr;

  // The inputs hold text (the shared app-input works in strings); numbers are read from them where the rule is checked or saved.
  protected readonly form = new FormGroup({
    enabled: new FormControl(false, { nonNullable: true }),
    ruleType: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true }),
    percent: new FormControl('', { nonNullable: true }),
    graceDays: new FormControl('0', { nonNullable: true }),
    capPerDue: new FormControl('', { nonNullable: true }),
    taxApplies: new FormControl(false, { nonNullable: true }),
    effectiveFrom: new FormControl('', { nonNullable: true }),
  });
  /** Bumped on every change of the form so the computed values below follow it (a form's value is not a signal). */
  private readonly version = signal(0);
  private readonly values = computed(() => {
    this.version();
    return this.form.getRawValue();
  });

  protected readonly enabled = computed(() => this.values().enabled);
  protected readonly ruleType = computed(() => this.values().ruleType as LateFeeRuleType | '');
  protected readonly isAmount = computed(() => this.ruleType() === 'FLAT' || this.ruleType() === 'PER_DAY');
  protected readonly isPercent = computed(() => this.ruleType() === 'PERCENT');
  protected readonly ruleHint = computed(() => (this.ruleType() ? RULE_HINTS[this.ruleType() as LateFeeRuleType] : 'Choose how the late fee is worked out.'));
  protected readonly amountLabel = computed(() => (this.ruleType() === 'FLAT' ? 'Late fee per installment (₹)' : 'Late fee per day late (₹)'));
  protected readonly amountHint = computed(() =>
    this.ruleType() === 'FLAT' ? 'Charged once for each installment paid after its grace period.' : 'Multiplied by the number of days late, after the grace period.',
  );

  /** The saved state and the current one, compared to know whether anything changed. */
  private snapshot(): string {
    const v = this.form.getRawValue();
    return JSON.stringify({ e: v.enabled, t: v.ruleType, a: num(v.amount), p: num(v.percent), g: num(v.graceDays), c: num(v.capPerDue), x: v.taxApplies, d: v.effectiveFrom, f: [...this.flagged()].sort((a, b) => a - b) });
  }
  private readonly savedSnapshot = signal('');
  protected readonly changed = computed(() => {
    this.version();
    this.flagged();
    return this.savedSnapshot() !== '' && this.snapshot() !== this.savedSnapshot();
  });

  protected readonly allTypesOn = computed(() => {
    const types = this.saved()?.feeTypes ?? [];
    return types.length > 0 && types.every((t) => this.flagged().has(t.feeTypeId));
  });

  protected readonly futureVersions = computed(() => (this.saved()?.versions ?? []).filter((v) => v.state === 'FUTURE').sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)));
  protected readonly day = day;

  protected ruleWords(v: LateFeeVersion): string {
    if (!v.enabled || !v.ruleType) return 'Late fee off';
    const core = v.ruleType === 'FLAT' ? `${formatInr(v.amount ?? 0)} per late installment` : v.ruleType === 'PER_DAY' ? `${formatInr(v.amount ?? 0)} per day late` : `${v.percent}% of the amount paid`;
    return core + (v.graceDays > 0 ? `, ${v.graceDays} grace days` : '') + (v.capPerDue != null ? `, at most ${formatInr(v.capPerDue)}` : '') + (v.taxApplies ? ', tax applies' : '');
  }

  /** The example: worked out from the form as it is right now, with the same arithmetic as the server. */
  protected readonly example = computed<string>(() => {
    const v = this.values();
    const base = `Example only: an installment of ${formatInr(EXAMPLE_AMOUNT)} paid ${EXAMPLE_DAYS_LATE} days after its due date`;
    if (!v.enabled) return `${base} would be charged no late fee, because the late fee is off.`;
    const type = v.ruleType as LateFeeRuleType | '';
    const amount = num(v.amount);
    const percent = num(v.percent);
    const grace = num(v.graceDays);
    const cap = num(v.capPerDue);
    if (!type) return 'Example: choose how the late fee is worked out to see what it would be.';
    if ((type !== 'PERCENT' && !(amount != null && amount > 0)) || (type === 'PERCENT' && !(percent != null && percent > 0)) || grace == null || !Number.isInteger(grace) || grace < 0 || (cap != null && cap <= 0)) {
      return 'Example: fill in the rule above to see what it would be.';
    }
    const charge = lateFeeCharge({ type, amount, percent, graceDays: grace, capPerDue: cap }, EXAMPLE_DAYS_LATE, EXAMPLE_AMOUNT);
    if (!charge) return `${base} would be charged no late fee: it is within the grace period.`;
    const counted = grace > 0 ? `${charge.daysCharged} of the ${EXAMPLE_DAYS_LATE} days count, after ${grace} grace ${grace === 1 ? 'day' : 'days'}` : `all ${charge.daysCharged} days count`;
    return `${base} would be charged a late fee of ${formatInr(charge.amount)} (${counted}${cap != null && charge.amount === cap ? '; the maximum applies' : ''}).`;
  });

  ngOnInit(): void {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.version.update((n) => n + 1);
      if (this.tried()) this.fieldErrors.set(this.validate());
    });
    this.form.controls.enabled.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((on) => this.setOthersEnabled(on));
    this.api
      .getRule()
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (r) => this.apply(r), error: () => this.loadFailed.set(true) });
  }

  /** While "Charge a late fee" is off the other fields are disabled (and dimmed); their values are kept. */
  private setOthersEnabled(on: boolean): void {
    for (const [name, control] of Object.entries(this.form.controls)) {
      // switching the late fee off is also a version, so the date stays editable
      if (name === 'enabled' || name === 'effectiveFrom') continue;
      if (on && !this.readOnly) control.enable({ emitEvent: false });
      else control.disable({ emitEvent: false });
    }
    this.version.update((n) => n + 1);
  }

  private apply(r: LateFeeRule): void {
    this.saved.set(r);
    this.form.reset(
      {
        enabled: r.enabled, ruleType: r.ruleType ?? '', amount: r.amount == null ? '' : String(r.amount), percent: r.percent == null ? '' : String(r.percent),
        graceDays: String(r.graceDays), capPerDue: r.capPerDue == null ? '' : String(r.capPerDue), taxApplies: r.taxApplies, effectiveFrom: r.today,
      },
      { emitEvent: false },
    );
    this.setOthersEnabled(r.enabled);
    if (this.readOnly) this.form.disable({ emitEvent: false });
    this.flagged.set(new Set(r.feeTypes.filter((f) => f.appliesLateFee).map((f) => f.feeTypeId)));
    this.savedSnapshot.set(this.snapshot());
    this.tried.set(false);
    this.fieldErrors.set({});
  }

  protected toggleType(id: number, on: boolean): void {
    this.flagged.update((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
    if (this.tried()) this.fieldErrors.set(this.validate());
  }

  protected selectAllTypes(): void {
    this.flagged.set(new Set((this.saved()?.feeTypes ?? []).map((t) => t.feeTypeId)));
    if (this.tried()) this.fieldErrors.set(this.validate());
  }

  protected clearTypes(): void {
    this.flagged.set(new Set());
    if (this.tried()) this.fieldErrors.set(this.validate());
  }

  /** The same checks the server makes, so a mistake is told here, next to its field, before anything is sent. */
  private validate(): Partial<Record<FieldKey, string>> {
    const v = this.form.getRawValue();
    const e: Partial<Record<FieldKey, string>> = {};
    const grace = num(v.graceDays);
    const cap = num(v.capPerDue);
    if (grace == null || !Number.isInteger(grace) || grace < 0 || grace > 365) e.graceDays = 'Enter a whole number of days from 0 to 365.';
    if (cap != null && cap <= 0) e.capPerDue = 'The maximum must be above 0 (leave it empty for no maximum).';
    const today = this.saved()?.today ?? '';
    const earliest = this.saved()?.earliestEffectiveFrom ?? null;
    if (!v.effectiveFrom) e.effectiveFrom = 'Choose the date the rule applies from.';
    else if (v.effectiveFrom < today && (earliest == null || v.effectiveFrom < earliest)) {
      e.effectiveFrom = earliest == null ? 'A past date can’t be used: no open academic year started before today.' : `The date can’t be earlier than ${day(earliest)}, the start of the oldest open academic year.`;
    }
    if (v.enabled) {
      const amount = num(v.amount);
      const percent = num(v.percent);
      if (!v.ruleType) e.ruleType = 'Choose how the late fee is worked out.';
      if ((v.ruleType === 'FLAT' || v.ruleType === 'PER_DAY') && !(amount != null && amount > 0)) e.amount = v.ruleType === 'FLAT' ? 'Enter the late fee amount for each late installment.' : 'Enter the late fee amount for each day late.';
      if (v.ruleType === 'PERCENT' && !(percent != null && percent > 0 && percent <= 100)) e.percent = 'Enter a percentage above 0 and up to 100.';
      if (this.flagged().size === 0) e.types = 'Choose at least one fee type the late fee applies to.';
    }
    return e;
  }

  hasUnsavedChanges(): boolean {
    return !this.readOnly && !this.saving() && this.changed();
  }

  /** The browser's own "leave this page?" prompt (closing the tab, reloading) while something is unsaved. */
  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected save(): void {
    if (this.readOnly || this.saving() || !this.changed()) return;
    this.tried.set(true);
    const errors = this.validate();
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) return;
    const v = this.form.getRawValue();
    const type = (v.ruleType || null) as LateFeeRuleType | null;
    const request: SaveLateFeeRuleRequest = {
      enabled: v.enabled, ruleType: type, amount: type === 'PERCENT' ? null : num(v.amount), percent: type === 'PERCENT' ? num(v.percent) : null,
      graceDays: num(v.graceDays) ?? 0, capPerDue: num(v.capPerDue), taxApplies: v.taxApplies, feeTypeIds: [...this.flagged()], effectiveFrom: v.effectiveFrom,
    };
    this.saving.set(true);
    // a past date can reach installments that are already overdue: show what would happen and ask first
    if (request.effectiveFrom < this.saved()!.today) void this.confirmThenSave(request);
    else this.send(request);
  }

  private async confirmThenSave(request: SaveLateFeeRuleRequest): Promise<void> {
    try {
      const impact = await firstValueFrom(this.api.previewRule(request));
      const ok = await this.dialog.confirm({ title: 'Apply the rule to past due dates?', message: impactMessage(impact), confirmText: 'Save the rule', cancelText: 'Go back', variant: 'danger' });
      if (ok) this.send(request);
      else this.saving.set(false);
    } catch {
      this.saving.set(false); // the server's reason is toasted
    }
  }

  private send(request: SaveLateFeeRuleRequest): void {
    this.api
      .saveRule(request)
      .pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.apply(r);
          this.toast.success(`Late fee rule saved. It applies to installments due on or after ${day(request.effectiveFrom)}.`);
        },
        error: () => undefined, // the server's reason is toasted; the form keeps what was typed
      });
  }

  protected async remove(version: LateFeeVersion): Promise<void> {
    if (this.readOnly || this.deleting()) return;
    const ok = await this.dialog.confirm({ title: 'Delete this future rule?', message: `The rule starting ${day(version.effectiveFrom)} has not taken effect yet. It will be removed.`, confirmText: 'Delete', cancelText: 'Keep it', variant: 'danger' });
    if (!ok) return;
    this.deleting.set(true);
    this.api
      .deleteVersion(version.versionId)
      .pipe(finalize(() => this.deleting.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.saved.set(r); // the form shows today's version, which a future one never changes: whatever was typed stays
          this.toast.success('The future rule was deleted.');
        },
        error: () => undefined,
      });
  }
}
