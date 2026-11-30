import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { HasUnsavedChanges } from '../../../../core/guards/unsaved-changes.guard';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { LATE_FEE_RULE_LABELS, LateFeeRule, LateFeeRuleType } from '../../models/late-fee.model';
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

type FieldKey = 'ruleType' | 'amount' | 'percent' | 'graceDays' | 'capPerDue' | 'types';

const num = (v: string | null | undefined): number | null => (v == null || v.trim() === '' ? null : Number(v));

/**
 * Fee Setup, Late fee (School Admin): whether the school charges a late fee at payment, how it is worked out, the grace days, a cap per installment, whether tax also applies to it, and which fee types it applies
 * to (all off until chosen). A new rule applies from the next payment; receipts already issued never change. This screen only saves settings: it charges nothing by itself. The example line is worked out in the
 * browser by a tested mirror of the server's arithmetic (late-fee-math.ts); the real charge is always worked out by the server.
 */
@Component({
  selector: 'app-late-fee',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './late-fee.component.scss',
  templateUrl: './late-fee.component.html',
})
export class LateFeeComponent implements OnInit, HasUnsavedChanges {
  private readonly api = inject(LateFeeService);
  private readonly toast = inject(ToastService);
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
    return JSON.stringify({ e: v.enabled, t: v.ruleType, a: num(v.amount), p: num(v.percent), g: num(v.graceDays), c: num(v.capPerDue), x: v.taxApplies, f: [...this.flagged()].sort((a, b) => a - b) });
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
      if (name === 'enabled') continue;
      if (on) control.enable({ emitEvent: false });
      else control.disable({ emitEvent: false });
    }
    this.version.update((n) => n + 1);
  }

  private apply(r: LateFeeRule): void {
    this.saved.set(r);
    this.form.reset(
      {
        enabled: r.enabled, ruleType: r.ruleType ?? '', amount: r.amount == null ? '' : String(r.amount), percent: r.percent == null ? '' : String(r.percent),
        graceDays: String(r.graceDays), capPerDue: r.capPerDue == null ? '' : String(r.capPerDue), taxApplies: r.taxApplies,
      },
      { emitEvent: false },
    );
    this.setOthersEnabled(r.enabled);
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
    return !this.saving() && this.changed();
  }

  /** The browser's own "leave this page?" prompt (closing the tab, reloading) while something is unsaved. */
  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected save(): void {
    if (this.saving() || !this.changed()) return;
    this.tried.set(true);
    const errors = this.validate();
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) return;
    const v = this.form.getRawValue();
    const type = (v.ruleType || null) as LateFeeRuleType | null;
    this.saving.set(true);
    this.api
      .saveRule({
        enabled: v.enabled, ruleType: type, amount: type === 'PERCENT' ? null : num(v.amount), percent: type === 'PERCENT' ? num(v.percent) : null,
        graceDays: num(v.graceDays) ?? 0, capPerDue: num(v.capPerDue), taxApplies: v.taxApplies, feeTypeIds: [...this.flagged()],
      })
      .pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.apply(r);
          this.toast.success('Late fee settings saved. They apply from the next payment.');
        },
        error: () => undefined, // the server's reason is toasted; the form keeps what was typed
      });
  }
}
