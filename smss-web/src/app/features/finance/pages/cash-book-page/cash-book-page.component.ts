import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, InputComponent, PageHeaderComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { VoidReasonModalComponent } from '../../../company-finance/components/void-reason-modal/void-reason-modal.component';
import { CashTransferModalComponent } from '../../components/cash-transfer-modal/cash-transfer-modal.component';
import { OpeningBalanceModalComponent } from '../../components/opening-balance-modal/opening-balance-modal.component';
import { CashBook, CashTransfer, FinanceSettings, LEDGER_TYPE_LABEL, TransferDirection, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { cashBookCsv } from '../../utils/finance-ledger-csv';
import { downloadCsv } from '../../utils/finance-report-csv';

/** One day's cash: opening, in, out, to and from the bank, closing. School Admin and Accountant; only the School Admin sets the opening balance. */
@Component({
  selector: 'app-cash-book-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent, CashTransferModalComponent, OpeningBalanceModalComponent, VoidReasonModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../payroll-page/payroll-page.component.scss',
  templateUrl: './cash-book-page.component.html',
})
export class CashBookPageComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly breadcrumbs = [{ label: 'Finance' }, { label: 'Cash book' }];
  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly typeLabel = LEDGER_TYPE_LABEL;
  protected readonly transferLabel: Record<TransferDirection, string> = { CASH_TO_BANK: 'Deposited to bank', BANK_TO_CASH: 'Withdrawn from bank' };

  protected readonly date = new FormControl(localToday(), { nonNullable: true });
  protected readonly data = signal<CashBook | null>(null);
  protected readonly settings = signal<FinanceSettings | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly transferring = signal(false);
  protected readonly settingOpening = signal(false);
  protected readonly voiding = signal<CashTransfer | null>(null);
  protected readonly voidBusy = signal(false);
  private request?: Subscription;

  ngOnInit(): void {
    this.date.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.loadSettings();
    this.load();
  }

  protected loadSettings(): void {
    this.service
      .settings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.settings.set(s), error: () => undefined });
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.data.set(null);
    this.failed.set(false);
    if (!this.date.value) return; // a half-typed date
    this.loading.set(true);
    this.request = this.service
      .cashBook(this.date.value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected exportCsv(book: CashBook): void {
    downloadCsv(cashBookCsv(book), `cash-book-${book.date}`);
  }

  protected openingSaved(): void {
    this.loadSettings();
    this.load();
  }

  protected confirmVoid(reason: string): void {
    const transfer = this.voiding();
    if (!transfer) return;
    this.voidBusy.set(true);
    this.service
      .voidTransfer(transfer.transferId, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (t) => {
          this.voidBusy.set(false);
          this.toast.success(`${t.voucherNumber} voided.`);
          this.voiding.set(null);
          this.load();
        },
        error: () => this.voidBusy.set(false),
      });
  }
}
