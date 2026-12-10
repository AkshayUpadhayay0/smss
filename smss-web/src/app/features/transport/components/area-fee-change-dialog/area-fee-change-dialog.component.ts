import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, ModalComponent } from '../../../../shared/components';
import { AreaFeeChangePreview, AreaFeeChangeResult, TransportArea, formatMoney } from '../../models/transport.model';
import { TransportService } from '../../services/transport.service';

const STATUS_TEXT: Record<string, string> = {
  WILL_CHANGE: 'Will change',
  OVERRIDE_KEPT: 'Keeps its override',
  NOT_BILLED_YET: 'Not billed yet',
  NO_CHANGE: 'No change',
};

/**
 * Applies a new fee to a transport area. By default only NEW assignments get it; ticking the box also re-prices the unpaid,
 * not-yet-due installments of students already assigned (paid and already-due ones are never touched). The list of students and
 * installments is a preview: nothing changes until "Apply" is pressed. School Admin only (the API re-checks).
 */
@Component({
  selector: 'app-area-fee-change-dialog',
  imports: [ModalComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .meta { margin: 0 0 var(--space-3); color: var(--color-text-muted); font-size: var(--text-sm); }
    .summary { margin: 0 0 var(--space-3); font-weight: var(--weight-medium); }
    .check { display: flex; gap: var(--space-2); align-items: flex-start; margin: var(--space-3) 0; }
    .check input { margin-top: 3px; }
    .scroll { overflow-x: auto; max-height: 40vh; }
    table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
    th, td { padding: var(--space-2) var(--space-3); text-align: left; border-bottom: 1px solid var(--color-border); white-space: nowrap; }
    th.num, td.num { text-align: right; }
    .error { color: var(--color-danger, #b91c1c); margin: 0 0 var(--space-3); }
  `,
  template: `
    <app-modal title="Change area fee" [dismissible]="!applying()" (closed)="closed.emit()">
      <p class="meta" data-fee="line">{{ area().areaName }}: {{ money(area().transportFee) }} → {{ money(newFee()) }}</p>

      <label class="check">
        <input type="checkbox" data-fee="apply-existing" [checked]="applyToExisting()" [disabled]="applying()" (change)="toggle($any($event.target).checked)" />
        <span>Also apply to students already assigned to this area (unpaid, not-yet-due installments only)</span>
      </label>

      @if (loading()) {
        <p class="meta" role="status" data-fee="loading">Checking what would change…</p>
      } @else if (failed()) {
        <p class="error" role="alert" data-fee="failed">{{ failed() }}</p>
      } @else if (preview(); as p) {
        <p class="summary" data-fee="summary">{{ summary() }}</p>
        @if (p.applyToExisting && p.students.length) {
          <div class="scroll">
            <table data-fee="students">
              <thead><tr><th>Student</th><th>Year</th><th class="num">Old fee</th><th class="num">New fee</th><th>What happens</th><th class="num">Installments</th></tr></thead>
              <tbody>
                @for (s of p.students; track s.studentId + s.academicYearName) {
                  <tr>
                    <td>{{ s.studentName }}</td><td>{{ s.academicYearName }}</td>
                    <td class="num">{{ money(s.oldFee) }}</td><td class="num">{{ money(s.newFee) }}</td>
                    <td>{{ statusText(s.status) }}</td>
                    <td class="num">{{ s.duesRemoved + s.duesCreated > 0 ? s.duesCreated + ' re-priced' : '' }}{{ s.duesKept ? (s.duesCreated ? ', ' : '') + s.duesKept + ' kept' : '' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }

      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="applying()" (click)="closed.emit()">Cancel</app-button>
        <app-button [disabled]="loading() || applying() || !preview()" (click)="apply()">{{ applying() ? 'Applying…' : 'Apply fee' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class AreaFeeChangeDialogComponent implements OnInit {
  private readonly service = inject(TransportService);
  private readonly toast = inject(ToastService);

  /** The area as it is now (its CURRENT fee is the stale-preview guard the server checks). */
  readonly area = input.required<TransportArea>();
  readonly newFee = input.required<number>();
  readonly applied = output<AreaFeeChangeResult>();
  readonly closed = output<void>();

  protected readonly applyToExisting = signal(false);
  protected readonly loading = signal(true);
  protected readonly applying = signal(false);
  protected readonly failed = signal<string | null>(null);
  protected readonly preview = signal<AreaFeeChangePreview | null>(null);
  private token = 0;

  protected readonly summary = computed(() => {
    const p = this.preview();
    if (!p) return '';
    if (!p.applyToExisting) return `The new fee applies to new assignments only. Students already assigned keep their current fee.`;
    if (!p.studentsAffected) return 'No assigned student has unpaid, not-yet-due installments to change. The new fee applies to new assignments.';
    return `${p.studentsAffected} ${p.studentsAffected === 1 ? 'student' : 'students'}, ${p.duesAffected} ${p.duesAffected === 1 ? 'installment' : 'installments'} will be re-priced. Paid and already-due installments are kept.`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected money(v: number): string {
    return formatMoney(v);
  }

  protected statusText(s: string): string {
    return STATUS_TEXT[s] ?? s;
  }

  protected toggle(checked: boolean): void {
    this.applyToExisting.set(checked);
    this.load();
  }

  private request() {
    return { newFee: this.newFee(), expectedCurrentFee: this.area().transportFee, applyToExisting: this.applyToExisting() };
  }

  private load(): void {
    const mine = ++this.token;
    this.loading.set(true);
    this.failed.set(null);
    this.service.previewAreaFeeChange(this.area().areaId, this.request()).pipe(finalize(() => mine === this.token && this.loading.set(false))).subscribe({
      next: (p) => mine === this.token && this.preview.set(p),
      error: () => {
        if (mine !== this.token) return;
        this.preview.set(null);
        this.failed.set('Could not check this change. The area may have changed; close this and try again.');
      },
    });
  }

  protected apply(): void {
    if (this.applying() || !this.preview()) return;
    this.applying.set(true);
    this.service.applyAreaFeeChange(this.area().areaId, this.request()).pipe(finalize(() => this.applying.set(false))).subscribe({
      next: (r) => {
        this.toast.success(r.mode === 'NEW_ONLY' ? 'Fee changed for new assignments.' : `Fee changed. ${r.duesAffected} installments re-priced for ${r.studentsAffected} students.`);
        this.applied.emit(r);
      },
      error: () => undefined, // already toasted by the interceptor (e.g. 409 when the fee changed meanwhile)
    });
  }
}
