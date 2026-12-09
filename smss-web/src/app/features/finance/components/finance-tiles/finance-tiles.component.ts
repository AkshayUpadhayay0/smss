import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent } from '../../../../shared/components';
import { FinanceDashboard } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

interface Tile {
  id: string;
  label: string;
  value: string;
  note: string;
  link: string;
  unavailable: boolean;
}

/** The school's money at a glance, on the Accountant's dashboard. A figure that could not be read says "Unavailable", never 0. */
@Component({
  selector: 'app-finance-tiles',
  imports: [RouterLink, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../../dashboard/pages/role-dashboard.scss',
  template: `
    <section aria-label="School finance">
      <h2 class="muted">School money (all income and expense, by date)</h2>
      @if (failed()) {
        <p class="muted" role="alert">Finance figures could not be loaded. <app-button variant="secondary" size="sm" (click)="load()">Try again</app-button></p>
      } @else if (!data()) {
        <p class="muted" role="status">Loading finance figures…</p>
      } @else {
        <div class="cards">
          @for (t of tiles(); track t.id) {
            <a class="stat" [class.unavailable]="t.unavailable" [routerLink]="t.link" [attr.data-tile]="t.id">
              <span class="label">{{ t.label }}</span>
              <strong>{{ t.value }}</strong>
              <span class="foot"><small>{{ t.note }}</small></span>
            </a>
          }
        </div>
      }
    </section>
  `,
})
export class FinanceTilesComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = signal<FinanceDashboard | null>(null);
  protected readonly failed = signal(false);

  protected readonly tiles = computed<Tile[]>(() => {
    const d = this.data();
    if (!d) return [];
    const down = (part: 'money' | 'cash' | 'salaries') => d.partsUnavailable.includes(part);
    const tile = (id: string, label: string, failed: boolean, value: string, note: string, link: string): Tile => ({ id, label, value: failed ? 'Unavailable' : value, note: failed ? 'Could not be read' : note, link, unavailable: failed });
    const inr = (v: number | null | undefined) => formatInr(v ?? 0);
    const noCash = d.cashInHand === null || d.cashInHand === undefined;
    return [
      tile('today-in', 'Money in today', down('money'), inr(d.todayIn), 'Fees with late fee and tax, and other income', '/finance/transactions'),
      tile('today-out', 'Money out today', down('money'), inr(d.todayOut), 'Salaries, expenses and fee refunds', '/finance/transactions'),
      tile('month-net', 'Net cash movement this month', down('money'), inr(d.monthNet), `In ${inr(d.monthIn)} · out ${inr(d.monthOut)}`, '/finance/reports'),
      tile('cash', 'Cash in hand', down('cash'), noCash ? 'Not set' : inr(d.cashInHand), noCash ? 'No opening balance yet' : 'From the cash book, today', '/finance/cash-book'),
      tile('unpaid', 'Salaries unpaid this month', down('salaries'), String(d.unpaidSalaryCount ?? 0), inr(d.unpaidSalaryAmount), '/finance/payroll'),
      tile('not-set', 'Salary not set', down('salaries'), String(d.salaryNotSetCount ?? 0), 'Employees without a salary', '/finance/payroll'),
    ];
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.service
      .dashboard()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (d) => this.data.set(d), error: () => this.failed.set(true) });
  }
}
