import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { academicYearName, defaultYearDates } from '../../../../core/utils/academic-year';
import { ButtonComponent, IconComponent, ModalComponent, TextareaComponent } from '../../../../shared/components';
import { SchoolRegistrationResponse } from '../../../schools/models/school.model';
import { MAX_REJECT_REASON, RegistrationDetail, STATUS_LABEL } from '../../models/registration-request.model';
import { SchoolRegistrationRequestService } from '../../services/school-registration-request.service';

/** One request: what was asked, what to check, and Approve or Reject. Rejecting is a second view of the same dialog. */
@Component({
  selector: 'app-registration-detail-dialog',
  imports: [DatePipe, ReactiveFormsModule, ModalComponent, ButtonComponent, IconComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './registration-detail-dialog.component.scss',
  template: `
    <app-modal [title]="title()" [dismissible]="!saving()" (closed)="closed.emit()">
      @if (loading()) {
        <p class="state">Loading…</p>
      } @else if (failed()) {
        <p class="state" role="alert">This request could not be loaded.</p>
      } @else if (request(); as r) {
        @if (rejecting()) {
          <p class="mail-note" data-note="reject">
            <app-icon name="mail" [size]="18" />
            <span><strong>The reason is emailed to the applicant</strong> at {{ r.contactEmail }}, exactly as you write it. They are told about the rejection even if you leave it empty.</span>
          </p>
          <app-textarea label="Reason (optional)" [rows]="4" [maxLength]="maxReason" [formControl]="reason" />
        } @else {
          @for (w of r.warnings; track w) {
            <p class="warning" role="note"><app-icon name="triangle-alert" [size]="18" /><span>{{ w }}</span></p>
          }
          <dl class="facts">
            <div class="wide"><dt>School</dt><dd>{{ r.schoolName }}</dd></div>
            <div><dt>UDISE code</dt><dd>{{ r.schoolCode }}</dd></div>
            <div><dt>Academic year</dt><dd>{{ yearName() }}</dd></div>
            <div><dt>School mobile</dt><dd>{{ r.schoolMobile || '–' }}</dd></div>
            <div><dt>School WhatsApp</dt><dd>{{ r.whatsAppNumber }}</dd></div>
            <div><dt>Contact</dt><dd>{{ r.contactName }}</dd></div>
            <div><dt>Role</dt><dd>{{ r.contactType }}</dd></div>
            <div><dt>Email (confirmed)</dt><dd><a [href]="'mailto:' + r.contactEmail">{{ r.contactEmail }}</a></dd></div>
            <div><dt>Mobile</dt><dd><a [href]="'tel:' + r.contactMobile">{{ r.contactMobile }}</a></dd></div>
            <div><dt>Received</dt><dd>{{ r.createdAt | date: 'dd MMM yyyy, h:mm a' }}</dd></div>
            <div><dt>From address</dt><dd>{{ r.ipAddress || '–' }}</dd></div>
            <div><dt>Status</dt><dd>{{ statusLabel[r.status] }}</dd></div>
            @if (r.decidedAt) {
              <div><dt>Decided</dt><dd>{{ r.decidedAt | date: 'dd MMM yyyy, h:mm a' }}{{ r.decidedBy ? ' by ' + r.decidedBy : '' }}</dd></div>
            }
            @if (r.createdSchoolId) {
              <div><dt>School ID</dt><dd>{{ r.createdSchoolId }}</dd></div>
            }
            @if (r.rejectReason) {
              <div class="wide"><dt>Reason emailed to the applicant</dt><dd>{{ r.rejectReason }}</dd></div>
            }
          </dl>
        }
      }

      <ng-container modal-footer>
        @if (rejecting()) {
          <app-button variant="secondary" [disabled]="saving()" (click)="rejecting.set(false)">Back</app-button>
          <app-button variant="danger" data-action="confirm-reject" [disabled]="saving()" (click)="reject()">{{ saving() ? 'Rejecting…' : 'Reject and email' }}</app-button>
        } @else {
          <app-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">Close</app-button>
          @if (open()) {
            <app-button variant="danger-ghost" data-action="reject" [disabled]="saving()" (click)="rejecting.set(true)">Reject…</app-button>
            <app-button data-action="approve" [disabled]="saving()" (click)="approve()">{{ saving() ? 'Creating the school…' : 'Approve' }}</app-button>
          }
        }
      </ng-container>
    </app-modal>
  `,
})
export class RegistrationDetailDialogComponent implements OnInit {
  private readonly service = inject(SchoolRegistrationRequestService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly requestId = input.required<number>();
  readonly closed = output<void>();
  /** The request was decided (or turned out to be decided already): the list should reload. */
  readonly changed = output<void>();
  /** The school was created now: the page shows its one-time password. */
  readonly approved = output<SchoolRegistrationResponse>();

  protected readonly statusLabel = STATUS_LABEL;
  protected readonly maxReason = MAX_REJECT_REASON;
  protected readonly request = signal<RegistrationDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  protected readonly rejecting = signal(false);
  protected readonly reason = new FormControl('', { nonNullable: true });

  protected readonly open = computed(() => this.request()?.status === 'PENDING' || this.request()?.status === 'APPROVING');
  protected readonly title = computed(() => {
    const r = this.request();
    if (!r) return 'Registration request';
    return this.rejecting() ? `Reject ${r.schoolName}?` : r.schoolName;
  });
  protected readonly yearName = computed(() => {
    const year = this.request()?.academicStartYear;
    if (!year) return '';
    const { startDate, endDate } = defaultYearDates(year);
    return academicYearName(startDate, endDate);
  });

  ngOnInit(): void {
    this.load();
  }

  protected async approve(): Promise<void> {
    const r = this.request();
    if (!r || this.saving()) return;
    const ok = await this.confirm.confirm({
      title: 'Create this school?',
      message: `${r.schoolName} will be registered now, and its sign-in details emailed to ${r.contactEmail}.` + (r.warnings.length ? ` Please note: ${r.warnings.join(' ')}` : ''),
      confirmText: 'Create school',
    });
    if (!ok || this.saving()) return;

    this.saving.set(true);
    this.service.approve(r.requestId).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.changed.emit();
        if (result) {
          this.approved.emit(result);
        } else {
          this.toast.warning('The school had already been created. Reset its password if the login email did not arrive.');
          this.load();
        }
      },
      // The global error toast has explained. The request may have changed meanwhile, so show it as it is now.
      error: () => this.afterFailure(),
    });
  }

  protected reject(): void {
    const r = this.request();
    if (!r || this.saving()) return;
    this.saving.set(true);
    this.service.reject(r.requestId, this.reason.value.trim() || null).subscribe({
      next: ({ emailSent }) => {
        this.saving.set(false);
        if (emailSent) this.toast.success('Request rejected and the applicant has been emailed.');
        else this.toast.warning('Request rejected, but the email to the applicant could not be sent.');
        this.changed.emit();
        this.closed.emit();
      },
      error: () => this.afterFailure(),
    });
  }

  private afterFailure(): void {
    this.saving.set(false);
    this.rejecting.set(false);
    this.changed.emit();
    this.load();
  }

  private load(): void {
    this.service.get(this.requestId()).subscribe({
      next: (r) => {
        this.request.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}
