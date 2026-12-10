import { injectOpen } from '../../../../core/services/feature.service';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, InputComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { TransportPreviewComponent } from '../../../transport/components/transport-preview/transport-preview.component';
import { StudentTransport, StudentTransportRequest, TRANSPORT_MANAGER_ROLES, TransportChangePreview } from '../../../transport/models/transport.model';
import { TransportService } from '../../../transport/services/transport.service';

const VIEWER_ROLES: readonly string[] = [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL];
const MIN_REASON = 10;

type Pending = { kind: 'assign'; request: StudentTransportRequest } | { kind: 'stop' };

/** Today as yyyy-MM-dd in the browser's calendar (the school's day). */
export function todayIso(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** A start date defaults to today, clamped into the academic year (ISO dates compare as text). */
export function clampToYear(day: string, start?: string, end?: string): string {
  if (start && day < start) return start;
  if (end && day > end) return end;
  return day;
}

/**
 * The student's school-bus area for an academic year, and what it costs. The School Admin assigns, changes the area, sets the amount override or stops transport, ALWAYS through a preview
 * (the fee and the installments that would be created, removed or kept) and then an explicit confirm; the Principal sees the area and the amount read-only; every other role sees nothing (the API refuses them too).
 */
@Component({
  selector: 'app-student-transport-card',
  imports: [ReactiveFormsModule, CurrencyPipe, DatePipe, ButtonComponent, CardComponent, IconComponent, InputComponent, SelectComponent, TransportPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './student-transport-card.component.scss',
  template: `
    @if (visible() && (open('TRANSPORT') || data()?.assignment)) {
      <app-card title="Transport">
        @if (loading()) {
          <p class="muted" data-state="loading">Loading…</p>
        } @else if (loadFailed()) {
          <p class="muted">Could not load the transport details.</p>
          <app-button variant="secondary" size="sm" (click)="load()">Try again</app-button>
        } @else if (data(); as d) {
          <dl class="grid">
            <div><dt>Academic year</dt><dd>{{ d.academicYearName }}</dd></div>
            <div>
              <dt>School bus area</dt>
              <dd>
                @if (d.assignment; as a) {
                  {{ a.areaName }}
                  @if (!a.areaIsActive) {
                    <span class="badge-warn">Area inactive</span>
                  }
                } @else {
                  Not using school transport
                }
              </dd>
            </div>
            @if (d.assignment; as a) {
              @if (a.startDate) {
                <div><dt>Transport starts</dt><dd data-field="start">{{ a.startDate | date: 'd MMM yyyy' }}</dd></div>
              }
              @if (a.effectiveFee != null) {
                <div>
                  <dt>Amount charged</dt>
                  <dd data-field="amount">{{ a.effectiveFee | currency: 'INR' : 'symbol' : '1.0-2' }}</dd>
                </div>
              }
              @if (canManage() && a.overrideAmount != null) {
                <div data-field="override">
                  <dt>Amount override</dt>
                  <dd>{{ a.overrideAmount | currency: 'INR' : 'symbol' : '1.0-2' }} <span class="reason">— {{ a.overrideReason }}</span></dd>
                </div>
              }
            }
          </dl>
          @if (d.assignment && !d.assignment.areaIsActive) {
            <p class="warn" role="alert">This area is inactive, so no bus is shown to the student. Choose another area.</p>
          }

          @if (d.isClosedYear) {
            <p class="warn" role="alert" data-state="closed">This academic year is closed, so transport can no longer be changed for it.</p>
          } @else if (canManage()) {
            @if (preview(); as p) {
              <div class="review" data-state="preview">
                <h3 class="review-title">Review before you confirm</h3>
                <app-transport-preview [preview]="p" />
                <div class="actions">
                  <app-button [disabled]="busy()" (click)="confirm()">
                    <app-icon name="check" [size]="16" />{{ busy() ? 'Saving…' : 'Confirm' }}
                  </app-button>
                  <app-button variant="secondary" [disabled]="busy()" (click)="back()">Back</app-button>
                </div>
              </div>
            } @else {
              <div class="edit">
                @if (open('TRANSPORT')) {
                <app-select
                  [label]="d.assignment ? 'Change area' : 'Assign an area'"
                  placeholder="Choose an active area"
                  [options]="areaOptions()"
                  [formControl]="areaControl"
                  [errorText]="submitted() && !areaControl.value ? 'Choose an area' : undefined"
                />
                @if (!d.assignment) {
                  <app-input
                    label="Start date"
                    type="date"
                    [formControl]="startControl"
                    helpText="Billing starts from the first due date on or after this day."
                    [errorText]="startError()"
                  />
                }
                <label class="check">
                  <input type="checkbox" [formControl]="overrideControl" />
                  Charge this student a different amount
                </label>
                @if (overrideControl.value) {
                  <app-input label="Amount" type="number" placeholder="e.g. 500" [formControl]="overrideAmountControl" [errorText]="overrideAmountError()" />
                  <app-input
                    label="Reason"
                    placeholder="At least 10 characters"
                    [formControl]="overrideReasonControl"
                    helpText="Kept with the change, for the audit."
                    [errorText]="overrideReasonError()"
                  />
                }
                }
                <div class="actions">
                  @if (open('TRANSPORT')) {
                    <app-button [disabled]="busy()" (click)="review()">
                      <app-icon name="search" [size]="16" />{{ busy() ? 'Checking…' : 'Review change' }}
                    </app-button>
                  }
                  @if (d.assignment) {
                    <app-button variant="danger-ghost" [disabled]="busy()" (click)="reviewStop()"><app-icon name="trash-2" [size]="16" />Stop transport</app-button>
                  }
                </div>
              </div>
            }
          } @else {
            <p class="muted">Only a School Admin can change this.</p>
          }
        }
      </app-card>
    }
  `,
})
export class StudentTransportCardComponent implements OnInit {
  private readonly transport = inject(TransportService);
  protected readonly open = injectOpen();
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly studentId = input.required<string>();

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly data = signal<StudentTransport | null>(null);
  protected readonly areas = signal<{ id: number; name: string }[]>([]);
  protected readonly preview = signal<TransportChangePreview | null>(null);
  private pending: Pending | null = null;

  protected readonly areaControl = new FormControl('', { nonNullable: true });
  protected readonly startControl = new FormControl('', { nonNullable: true });
  protected readonly overrideControl = new FormControl(false, { nonNullable: true });
  protected readonly overrideAmountControl = new FormControl('', { nonNullable: true });
  protected readonly overrideReasonControl = new FormControl('', { nonNullable: true });

  private readonly roles = computed(() => this.auth.currentUserRoles().map((r) => r.trim().toLowerCase()));
  /** Only the roles the API lets read it; for anyone else (an Accountant) the card is not rendered and nothing is requested. */
  protected readonly visible = computed(() => this.roles().some((r) => VIEWER_ROLES.some((v) => v.toLowerCase() === r)));
  protected readonly canManage = computed(() => this.roles().some((r) => TRANSPORT_MANAGER_ROLES.some((v) => v.toLowerCase() === r)));
  protected readonly areaOptions = computed<SelectOption[]>(() => this.areas().map((a) => ({ label: a.name, value: String(a.id) })));

  ngOnInit(): void {
    if (this.visible()) this.load();
    else this.loading.set(false);
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.transport
      .getStudentTransport(this.studentId())
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.show(d ?? null);
          if (this.canManage() && this.open('TRANSPORT')) this.loadAreas();
        },
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  /** Puts a fresh answer on screen and resets the form to it. */
  private show(d: StudentTransport | null): void {
    this.data.set(d);
    this.preview.set(null);
    this.pending = null;
    this.submitted.set(false);
    const a = d?.assignment;
    this.areaControl.setValue(a?.areaIsActive ? String(a.areaId) : '');
    this.startControl.setValue(clampToYear(todayIso(), d?.academicYearStart, d?.academicYearEnd));
    this.overrideControl.setValue(a?.overrideAmount != null);
    this.overrideAmountControl.setValue(a?.overrideAmount != null ? String(a.overrideAmount) : '');
    this.overrideReasonControl.setValue(a?.overrideReason ?? '');
  }

  /** Active areas only (the server refuses an inactive one too). */
  private loadAreas(): void {
    this.transport
      .listAreas({ status: 'Active', page: 1, pageSize: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (p) => this.areas.set((p?.items ?? []).map((a) => ({ id: a.areaId, name: a.areaName }))), error: () => undefined });
  }

  // ---------------------------------------------------------------- validation (the server checks again)
  protected startError(): string | undefined {
    if (!this.submitted()) return undefined;
    const d = this.data();
    const v = this.startControl.value;
    if (!v) return 'Choose a start date';
    if ((d?.academicYearStart && v < d.academicYearStart) || (d?.academicYearEnd && v > d.academicYearEnd)) return 'The start date must be inside the academic year';
    return undefined;
  }

  protected overrideAmountError(): string | undefined {
    if (!this.submitted()) return undefined;
    const raw = this.overrideAmountControl.value.trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < 0 || n > 99999999.99 || Math.round(n * 100) / 100 !== n) return 'Enter an amount of 0 or more with at most 2 decimals';
    return undefined;
  }

  protected overrideReasonError(): string | undefined {
    if (!this.submitted()) return undefined;
    return this.overrideReasonControl.value.trim().length < MIN_REASON ? `Give a reason of at least ${MIN_REASON} characters` : undefined;
  }

  private hasProblem(assigning: boolean): boolean {
    if (!this.areaControl.value) return true;
    if (assigning && this.startError()) return true;
    if (this.overrideControl.value && (this.overrideAmountError() || this.overrideReasonError())) return true;
    return false;
  }

  /** What the form asks for, or null when it asks for nothing new. */
  protected buildRequest(): StudentTransportRequest | null {
    const d = this.data();
    const a = d?.assignment;
    const request: StudentTransportRequest = { areaId: Number(this.areaControl.value) };
    if (!a) request.startDate = this.startControl.value;
    let changed = !a || a.areaId !== request.areaId;
    if (this.overrideControl.value) {
      const amount = Number(this.overrideAmountControl.value.trim());
      const reason = this.overrideReasonControl.value.trim();
      request.overrideAmount = amount;
      request.overrideReason = reason;
      if (a?.overrideAmount !== amount || (a?.overrideReason ?? '') !== reason) changed = true;
    } else if (a?.overrideAmount != null && a.areaId === request.areaId) {
      request.clearOverride = true; // the same area: switching the override off is a change; a new area clears it anyway
      changed = true;
    }
    return changed ? request : null;
  }

  // ---------------------------------------------------------------- the two flows: review, then confirm
  protected review(): void {
    if (this.busy()) return;
    this.submitted.set(true);
    const assigning = !this.data()?.assignment;
    if (this.hasProblem(assigning)) return;
    const request = this.buildRequest();
    if (!request) {
      this.toast.info('Nothing to change.');
      return;
    }
    this.busy.set(true);
    this.transport
      .previewAssignStudentTransport(this.studentId(), request)
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.pending = { kind: 'assign', request };
          this.preview.set(p);
        },
        error: () => undefined, // the server's reason (closed year, inactive area, override rule) is toasted by the interceptor
      });
  }

  protected reviewStop(): void {
    if (this.busy() || !this.data()?.assignment) return;
    this.busy.set(true);
    this.transport
      .previewRemoveStudentTransport(this.studentId())
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.pending = { kind: 'stop' };
          this.preview.set(p);
        },
        error: () => undefined,
      });
  }

  protected back(): void {
    this.preview.set(null);
    this.pending = null;
  }

  protected confirm(): void {
    const pending = this.pending;
    if (!pending || this.busy()) return;
    this.busy.set(true);
    const call = pending.kind === 'assign' ? this.transport.assignStudentTransport(this.studentId(), pending.request) : this.transport.removeStudentTransport(this.studentId());
    call.pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.show(d);
        this.toast.success(pending.kind === 'assign' ? 'Transport saved.' : 'Transport stopped.');
      },
      error: () => undefined,
    });
  }
}
