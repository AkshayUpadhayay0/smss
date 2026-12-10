import { ChangeDetectionStrategy, Component, OnInit, inject, output, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, ModalComponent } from '../../../../shared/components';
import { BillExistingPreview, BillExistingResult, formatMoney, ordinalDay } from '../../models/transport.model';
import { TransportService } from '../../services/transport.service';

/**
 * Creates the Transport fee and installments for assignments made before transport billing existed. Previewed first; students that
 * already have a Transport fee are never touched, so running it twice creates nothing the second time. School Admin only.
 */
@Component({
  selector: 'app-bill-existing-dialog',
  imports: [ModalComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .meta { margin: 0 0 var(--space-3); color: var(--color-text-muted); font-size: var(--text-sm); }
    .summary { margin: 0 0 var(--space-3); font-weight: var(--weight-medium); }
    .scroll { overflow-x: auto; max-height: 40vh; }
    table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
    th, td { padding: var(--space-2) var(--space-3); text-align: left; border-bottom: 1px solid var(--color-border); white-space: nowrap; }
    th.num, td.num { text-align: right; }
    .error { color: var(--color-danger, #b91c1c); margin: 0 0 var(--space-3); }
  `,
  template: `
    <app-modal title="Bill existing assignments" [dismissible]="!applying()" (closed)="closed.emit()">
      @if (loading()) {
        <p class="meta" role="status" data-bill="loading">Checking assignments…</p>
      } @else if (failed()) {
        <p class="error" role="alert" data-bill="failed">Could not check the assignments. Close this and try again.</p>
      } @else if (preview(); as p) {
        @if (p.studentsToBill === 0) {
          <p class="summary" data-bill="summary">Nothing to bill. Every assigned student already has a Transport fee{{ p.skipped ? ', or cannot be billed (see below)' : '' }}.</p>
        } @else {
          <p class="summary" data-bill="summary">
            {{ p.studentsToBill }} {{ p.studentsToBill === 1 ? 'student' : 'students' }} will get a Transport fee: {{ p.duesToCreate }} installments, {{ money(p.amountToCreate) }} in total.
          </p>
          <p class="meta">Billed {{ p.frequency.toLowerCase() }}, due on the {{ day(p.dueDay) }}. Students who already have a Transport fee are not touched.</p>
        }
        @if (p.students.length) {
          <div class="scroll">
            <table data-bill="students">
              <thead><tr><th>Student</th><th>Year</th><th>Area</th><th class="num">Fee</th><th class="num">Installments</th><th>Note</th></tr></thead>
              <tbody>
                @for (s of p.students; track s.studentId + s.academicYearName) {
                  <tr>
                    <td>{{ s.studentName }}</td><td>{{ s.academicYearName }}</td><td>{{ s.areaName }}</td>
                    <td class="num">{{ money(s.effectiveFee) }}</td><td class="num">{{ s.skipReason ? '' : s.duesToCreate }}</td>
                    <td>{{ s.skipReason ?? '' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }

      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="applying()" (click)="closed.emit()">{{ preview()?.studentsToBill ? 'Cancel' : 'Close' }}</app-button>
        @if (preview()?.studentsToBill) {
          <app-button [disabled]="applying()" (click)="apply()">{{ applying() ? 'Billing…' : 'Create fees' }}</app-button>
        }
      </ng-container>
    </app-modal>
  `,
})
export class BillExistingDialogComponent implements OnInit {
  private readonly service = inject(TransportService);
  private readonly toast = inject(ToastService);

  readonly applied = output<BillExistingResult>();
  readonly closed = output<void>();

  protected readonly loading = signal(true);
  protected readonly applying = signal(false);
  protected readonly failed = signal(false);
  protected readonly preview = signal<BillExistingPreview | null>(null);

  ngOnInit(): void {
    this.service.previewBillExisting().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (p) => this.preview.set(p),
      error: () => this.failed.set(true),
    });
  }

  protected money(v: number): string {
    return formatMoney(v);
  }

  protected day(n: number): string {
    return ordinalDay(n);
  }

  protected apply(): void {
    if (this.applying()) return;
    this.applying.set(true);
    this.service.applyBillExisting().pipe(finalize(() => this.applying.set(false))).subscribe({
      next: (r) => {
        this.toast.success(r.studentsBilled ? `${r.studentsBilled} students billed, ${r.duesCreated} installments created.` : 'Nothing needed billing.');
        this.applied.emit(r);
      },
      error: () => undefined,
    });
  }
}
