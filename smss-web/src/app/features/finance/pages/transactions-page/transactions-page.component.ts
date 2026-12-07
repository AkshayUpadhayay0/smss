import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription, debounceTime } from 'rxjs';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { FINANCE_MODES, LEDGER_TYPE_LABEL, LedgerPage, localToday, periodOf } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** Every rupee in and out of the school (School Admin and Accountant). Read only: a line is corrected where it was made. */
@Component({
  selector: 'app-transactions-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../payroll-page/payroll-page.component.scss',
  templateUrl: './transactions-page.component.html',
})
export class TransactionsPageComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly breadcrumbs = [{ label: 'Finance' }, { label: 'Transactions' }];
  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly typeLabel = LEDGER_TYPE_LABEL;
  protected readonly presets = [
    { key: 'today', label: 'Today' },
    { key: 'month', label: 'This month' },
    { key: 'last-month', label: 'Last month' },
    { key: 'financial-year', label: 'Financial year' },
  ] as const;
  protected readonly typeOptions: SelectOption[] = [{ label: 'All types', value: '' }, ...Object.entries(LEDGER_TYPE_LABEL).map(([value, label]) => ({ label, value }))];
  protected readonly directionOptions: SelectOption[] = [{ label: 'In and out', value: '' }, { label: 'Money in', value: 'IN' }, { label: 'Money out', value: 'OUT' }];
  protected readonly modeOptions: SelectOption[] = [{ label: 'All modes', value: '' }, ...FINANCE_MODES.map((m) => ({ label: m, value: m }))];

  protected readonly filters = new FormGroup({
    from: new FormControl(periodOf('month', localToday()).from, { nonNullable: true }),
    to: new FormControl(localToday(), { nonNullable: true }),
    type: new FormControl('', { nonNullable: true }),
    direction: new FormControl('', { nonNullable: true }),
    mode: new FormControl('', { nonNullable: true }),
    search: new FormControl('', { nonNullable: true }),
    includeVoided: new FormControl(false, { nonNullable: true }),
  });
  protected readonly data = signal<LedgerPage | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  private request?: Subscription;

  ngOnInit(): void {
    this.filters.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.search());
    this.load();
  }

  protected preset(key: (typeof this.presets)[number]['key']): void {
    this.filters.patchValue(periodOf(key, localToday()), { emitEvent: false });
    this.search();
  }

  protected search(): void {
    this.page.set(1);
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe(); // a slow answer for the previous filter must not replace this one
    this.failed.set(false);
    this.loading.set(true);
    this.request = this.service
      .transactions({ ...this.filters.getRawValue(), page: this.page(), pageSize: this.pageSize() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.loading.set(false);
        },
        error: () => {
          this.data.set(null);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected goTo(page: number): void {
    this.page.set(page);
    this.load();
  }

  protected resize(size: number): void {
    this.pageSize.set(size);
    this.search();
  }
}
