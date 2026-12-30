import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription, debounceTime } from 'rxjs';
import { FEATURES } from '../../../../core/config/features';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { FeatureService } from '../../../../core/services/feature.service';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { VoidReasonModalComponent } from '../../../company-finance/components/void-reason-modal/void-reason-modal.component';
import { FinanceCategoriesModalComponent } from '../../components/finance-categories-modal/finance-categories-modal.component';
import { FinanceEntryModalComponent } from '../../components/finance-entry-modal/finance-entry-modal.component';
import { FINANCE_MODES, FinanceAttachment, FinanceCategory, FinanceEntry, FinanceEntryPage, FinanceKind, FinanceVehicle, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** Expenses, or other income (the route says which). School Admin and Accountant; what may be voided is decided by the server (canVoid). */
@Component({
  selector: 'app-finance-book-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, PaginationComponent, SelectComponent, FinanceCategoriesModalComponent, FinanceEntryModalComponent, VoidReasonModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../payroll-page/payroll-page.component.scss',
  templateUrl: './finance-book-page.component.html',
})
export class FinanceBookPageComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly features = inject(FeatureService);
  private readonly destroyRef = inject(DestroyRef);

  readonly kind = input.required<FinanceKind>();

  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly isExpense = computed(() => this.kind() === 'EXPENSE');
  protected readonly title = computed(() => (this.isExpense() ? 'Expenses' : 'Other income'));
  protected readonly breadcrumbs = computed(() => [{ label: 'Finance' }, { label: this.title() }]);

  protected readonly filters = new FormGroup({
    from: new FormControl(localToday().slice(0, 8) + '01', { nonNullable: true }),
    to: new FormControl(localToday(), { nonNullable: true }),
    categoryId: new FormControl('', { nonNullable: true }),
    mode: new FormControl('', { nonNullable: true }),
    status: new FormControl('', { nonNullable: true }),
    search: new FormControl('', { nonNullable: true }),
  });
  protected readonly modeOptions: SelectOption[] = [{ label: 'All modes', value: '' }, ...FINANCE_MODES.map((m) => ({ label: m, value: m }))];
  protected readonly statusOptions: SelectOption[] = [{ label: 'Active and voided', value: '' }, { label: 'Active', value: 'Active' }, { label: 'Voided', value: 'Voided' }];

  protected readonly categories = signal<FinanceCategory[]>([]);
  protected readonly categoryOptions = computed<SelectOption[]>(() => [{ label: 'All categories', value: '' }, ...this.categories().map((c) => ({ label: c.categoryName, value: String(c.categoryId) }))]);
  /** Vehicle fields: expenses of a school whose Transport feature is open. */
  protected readonly transport = computed(() => this.isExpense() && !this.features.isLocked(FEATURES.TRANSPORT));
  protected readonly vehicles = signal<FinanceVehicle[]>([]);
  protected readonly data = signal<FinanceEntryPage | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  /** The add / edit dialog: `entry` null means a new one. */
  protected readonly editing = signal<{ entry: FinanceEntry | null } | null>(null);
  protected readonly managing = signal(false);
  protected readonly voiding = signal<FinanceEntry | null>(null);
  protected readonly voidBusy = signal(false);
  protected readonly busy = signal(false);
  private request?: Subscription;

  ngOnInit(): void {
    this.filters.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.search());
    this.loadCategories();
    if (this.transport()) {
      this.service
        .vehicles()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (v) => this.vehicles.set(v), error: () => undefined });
    }
    this.load();
  }

  protected loadCategories(): void {
    this.service
      .categories(this.kind())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (c) => this.categories.set(c), error: () => undefined });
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
      .entries(this.kind(), { ...this.filters.getRawValue(), page: this.page(), pageSize: this.pageSize() })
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

  protected categoriesChanged(): void {
    this.loadCategories();
    this.load();
  }

  protected confirmVoid(reason: string): void {
    const entry = this.voiding();
    if (!entry) return;
    this.voidBusy.set(true);
    this.service
      .voidEntry(this.kind(), entry.entryId, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (e) => {
          this.voidBusy.set(false);
          this.toast.success(`${e.voucherNumber} voided.`);
          this.voiding.set(null);
          this.load();
        },
        error: () => this.voidBusy.set(false),
      });
  }

  protected attach(entry: FinanceEntry, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again after a failure
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.service
      .attachBill(entry.entryId, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success('File attached.');
          this.load();
        },
        error: () => this.busy.set(false),
      });
  }

  protected download(entry: FinanceEntry, file: FinanceAttachment): void {
    this.service
      .downloadBill(entry.entryId, file.attachmentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = file.fileName;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => undefined,
      });
  }

  protected async removeBill(entry: FinanceEntry, file: FinanceAttachment): Promise<void> {
    const ok = await this.confirm.confirm({ title: 'Remove file', message: `Remove ${file.fileName} from ${entry.voucherNumber}?`, confirmText: 'Remove', variant: 'danger' });
    if (!ok) return;
    this.service
      .removeBill(entry.entryId, file.attachmentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.load(), error: () => undefined });
  }
}
